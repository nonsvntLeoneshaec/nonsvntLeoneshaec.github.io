/** Ties the model, the drawing and the sound to the page: input, the 30-second run, the result. */
import { Predictor, TICK, type Point } from './predict-model';
import { PredictSound } from './predict-sound';
import { PredictView, drawPortrait } from './predict-view';

const RUN_SECONDS = 30;
const MISS_GAP = 0.4;
const LEARN_SECONDS = 4; // the circle gets at least this long
const GIVE_UP_SECONDS = 12;
const KEY_SPEED = 0.9; // stage units per second
const PORTRAIT_URL = 'nonsvntleoneshaec.github.io/predict';

const RESULTS = [
  { below: 0.2, name: 'Clockwork', text: 'You found a rhythm and kept to it. After a few seconds the page mostly knew where you were going.' },
  { below: 0.4, name: 'Familiar tune', text: 'Mostly pattern, with a few turns of your own. The page kept up, then stumbled, then caught up again.' },
  { below: 0.6, name: 'Improviser', text: 'Just as the page learned a habit of yours, you dropped it.' },
  { below: 0.75, name: 'Weather', text: 'There were trends, but no page would plan a picnic around them.' },
  { below: Infinity, name: 'Pure noise', text: 'The page tried everything it knew. None of it helped much.' },
];

export function setupPredict(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const canvas = $<HTMLCanvasElement>('field');
  const hint = $('hint');
  const guide = $('guide');
  const status = $('status');
  const meter = $('meter');
  const progress = $('progress');
  const trust = $<HTMLInputElement>('trust');
  const soundButton = $<HTMLButtonElement>('sound');
  const dialog = $<HTMLDialogElement>('result');
  const portrait = $<HTMLCanvasElement>('portrait');

  const view = new PredictView(canvas);
  const sound = new PredictSound();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const dark = window.matchMedia('(prefers-color-scheme: dark)');

  let model = new Predictor();
  let demo = true;
  let pointer: Point | null = null;
  let before: Point | null = null; // pointer at the previous frame
  const keys = new Set<string>();
  let elapsed = 0;
  let surprise = 0;
  let missAt = -1;
  let clock = 0;
  let owed = 0;
  let last = 0;
  let raf = 0;
  let onScreen = true;
  let statusAt = 0;
  let resumeSound = false;
  // first-run guide: draw a circle → break the pattern → wrong guess! → done
  let lesson: 'circle' | 'break' | 'caught' | 'done' = 'circle';
  let lessonAt = 0; // run time at which the current step began
  let calmFor = 0;
  let labels = 0;

  function begin() {
    model = new Predictor();
    model.trust = Number(trust.value) / 100;
    view.clear();
    elapsed = 0;
    surprise = 0;
    progress.style.transform = 'scaleX(0)';
    lesson = lesson === 'circle' || lesson === 'break' ? 'circle' : 'done';
    lessonAt = 0;
    calmFor = 0;
    showGuide();
  }

  function takeOver() {
    if (!demo) return;
    demo = false;
    before = null;
    begin();
    hint.hidden = true;
  }

  function showGuide() {
    const text = {
      circle: 'Draw a circle, over and over.',
      break: 'It knows your circle. Now break the pattern!',
      caught: 'Wrong guess! Keep surprising it.',
      done: '',
    }[lesson];
    guide.hidden = demo || text === '';
    if (guide.textContent !== text) guide.textContent = text;
  }

  function teach(missed: boolean) {
    if (lesson === 'done') return;
    const before = lesson;
    calmFor = surprise < 0.35 ? calmFor + TICK : 0;
    if (lesson === 'circle') {
      if (elapsed > LEARN_SECONDS && calmFor > 1) lesson = 'break';
      else if (elapsed > GIVE_UP_SECONDS) lesson = 'done'; // they are doing their own thing
    } else if (lesson === 'break' && missed && elapsed - lessonAt > 0.3) lesson = 'caught';
    else if (lesson === 'caught' && elapsed - lessonAt > 3) lesson = 'done';
    if (lesson !== before) {
      lessonAt = elapsed;
      showGuide();
    }
  }

  function demoPoint(): Point {
    const t = clock;
    const cx = view.width / view.unit / 2;
    const cy = view.height / view.unit / 2;
    const reach = Math.min(cx * 0.7, 0.75);
    // a figure eight the page learns, with a detour now and then
    const detour = Math.max(0, Math.sin(t * 0.55)) ** 12;
    return {
      x: cx + reach * Math.sin(t * 1.5) + 0.16 * detour * Math.sin(t * 9),
      y: cy + cy * 0.55 * Math.sin(t * 3) + 0.16 * detour * Math.cos(t * 7),
    };
  }

  function say() {
    let text = 'Waiting for you to move.';
    if (demo) text = 'The page is practising on its own.';
    else if (pointer && model.samples.length > 20) {
      if (surprise > 0.65) text = "Didn't see that coming.";
      else if (surprise > 0.35) text = 'Not quite what I expected.';
      else if (model.habitShare > 0.6) text = "You've done this before.";
      else text = 'Following you so far.';
    }
    if (status.textContent !== text) status.textContent = text;
  }

  function tick(p: Point) {
    const sample = model.step(p);
    surprise += 0.12 * (Math.min(1, sample.surprise) - surprise);
    const missed = sample.surprise > 0.7 && sample.moving && clock - missAt > MISS_GAP;
    if (missed) {
      missAt = clock;
      view.miss(sample, clock);
      if (!demo) sound.miss((p.x * view.unit) / view.width, sample.surprise);
    }
    if (demo) return;
    sound.update((p.x * view.unit) / view.width, (p.y * view.unit) / view.height, surprise, sample.moving);
    if (sample.moving) elapsed += TICK;
    teach(missed);
    if (elapsed >= RUN_SECONDS) finish();
  }

  function frame(ms: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (ms - (last || ms)) / 1000);
    last = ms;
    clock += dt;

    if (demo) pointer = reduceMotion.matches ? null : demoPoint();
    else if (keys.size) moveByKeys(dt);

    if (pointer) {
      const from = before ?? pointer;
      owed += dt;
      while (owed >= TICK) {
        owed -= TICK;
        const k = dt > 0 ? Math.min(1, Math.max(0, 1 - owed / dt)) : 1;
        tick({ x: from.x + (pointer.x - from.x) * k, y: from.y + (pointer.y - from.y) * k });
        if (!pointer) break; // the run just ended
      }
    }
    before = pointer;

    const wantLabels = !demo && lesson !== 'done' ? 1 : 0;
    labels = Math.min(1, Math.max(0, labels + Math.sign(wantLabels - labels) * dt * 3));

    view.draw({
      now: clock, pointer, trail: model.samples, path: model.path, spread: model.spread, surprise, demo, labels,
    });
    meter.style.transform = `scaleX(${surprise.toFixed(3)})`;
    progress.style.transform = `scaleX(${Math.min(1, elapsed / RUN_SECONDS).toFixed(4)})`;
    if (clock - statusAt > 0.7) {
      statusAt = clock;
      say();
    }
  }

  function finish() {
    const score = model.score;
    const result = RESULTS.find((r) => score < r.below)!;
    drawPortrait(portrait, model.samples, score, result.name, PORTRAIT_URL);
    $('score').textContent = `${Math.round(score * 100)}%`;
    $('name').textContent = result.name;
    $('text').textContent = result.text;
    leave();
    keys.clear();
    resumeSound = sound.on; // paused only while the result is open
    if (sound.on) sound.stop();
    renderSound();
    dialog.showModal();
  }

  function leave() {
    pointer = null;
    before = null;
    owed = 0;
    model.interrupt();
  }

  function place(event: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    pointer = {
      x: Math.min(box.width, Math.max(0, event.clientX - box.left)) / view.unit,
      y: Math.min(box.height, Math.max(0, event.clientY - box.top)) / view.unit,
    };
  }

  function moveByKeys(dt: number) {
    pointer ??= { x: view.width / view.unit / 2, y: view.height / view.unit / 2 };
    const dx = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
    const dy = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'));
    pointer = {
      x: Math.min(view.width / view.unit, Math.max(0, pointer.x + dx * KEY_SPEED * dt)),
      y: Math.min(view.height / view.unit, Math.max(0, pointer.y + dy * KEY_SPEED * dt)),
    };
  }

  function renderSound() {
    soundButton.setAttribute('aria-pressed', String(sound.on));
    soundButton.querySelector('[data-label]')!.textContent = sound.on ? 'Sound on' : 'Play sound';
  }

  canvas.addEventListener('pointerdown', (e) => {
    takeOver();
    if (e.pointerType !== 'mouse') {
      canvas.setPointerCapture(e.pointerId);
      leave();
    }
    place(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dialog.open || (e.pointerType !== 'mouse' && e.buttons === 0)) return;
    takeOver();
    place(e);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
    canvas.addEventListener(type, (e) => {
      if (demo || (type === 'pointerup' && e.pointerType === 'mouse')) return;
      leave();
    });
  }
  canvas.addEventListener('keydown', (e) => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    takeOver();
    keys.add(e.key);
  });
  canvas.addEventListener('keyup', (e) => keys.delete(e.key));
  canvas.addEventListener('blur', () => keys.clear());

  trust.addEventListener('input', () => {
    model.trust = Number(trust.value) / 100;
  });
  soundButton.addEventListener('click', () => {
    if (sound.on) sound.stop();
    else void sound.start();
    renderSound();
  });
  $('restart').addEventListener('click', () => {
    if (demo) return;
    leave();
    begin();
  });
  $('again').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    begin();
    if (resumeSound) void sound.start();
    renderSound();
    canvas.focus({ preventScroll: true });
  });
  $('save').addEventListener('click', () => {
    portrait.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'unpredictable-me.png';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    }, 'image/png');
  });

  function schedule() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (onScreen && document.visibilityState === 'visible') {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  }
  new ResizeObserver(() => {
    view.resize();
    // positions are stored in stage units, so a new size means a new run
    if (demo) model = new Predictor();
    else {
      leave();
      begin();
    }
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    schedule();
  }).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (sound.on) sound.stop();
      renderSound();
      if (!demo) leave();
    }
    schedule();
  });
  dark.addEventListener('change', () => view.readColors());
  const applyMotion = () => {
    view.still = reduceMotion.matches;
    if (demo) {
      pointer = null;
      model = new Predictor();
    }
  };
  reduceMotion.addEventListener('change', applyMotion);
  applyMotion();
  model.trust = Number(trust.value) / 100;
  renderSound();
}
