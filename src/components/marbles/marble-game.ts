/** Runs /marbles/: draw bars, let marbles fall, listen. Nothing is sent or stored; see tune-link.ts for the link. */
import { BEAT, HALF_WIDTH, FLOOR, MAX_LENGTH, MIN_LENGTH, TOP, Marble, follow, lengthOf, noteOf, type Bar, type Hopper, type Path } from './marble-physics';
import { MOODS, MarbleSound, midiOf } from './marble-sound';
import { MarbleView, readPalette } from './marble-view';
import { SONGS, midi, type Song } from './songs';
import { start, surprise } from './surprise';
import { build, on, type Tower } from './tower';
import { MAX_BARS, MAX_HOPPERS, pack, unpack, type Tune } from './tune-link';

type Mode = 'title' | 'board' | 'song';
type Grab =
  | { kind: 'new' | 'end' | 'move'; bar: Bar; end: 1 | 2; from: { x: number; y: number }; was: Bar; moved: boolean }
  | { kind: 'hopper'; hopper: Hopper; from: { x: number; y: number }; was: number; moved: boolean };

const AHEAD = 0.12; // seconds of sound handed over in advance
const PHRASE = 8; // beats per chord
const LEAD = 0.62; // from letting go to the first note of a song
const PITCH_COLOR = [0, 1, 1, 2, 2, 3, 3, 4, 4, 0, 2, 2];
const DEMO = 'v1.AAEBATsDAwEoAM0BcgDCAK0AuQDaALP_9AEUAB4BKABXASYAkQE_AKgA8ADYAQgBMQG6AVwBqQAYAeEAPQH8ALEBvAD8Abg';
const blank = (): Tune => ({ mood: 0, strict: true, hoppers: [{ x: 0, every: 4, voice: 0 }], bars: [] });

export function setupMarbles(root: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)];
  const canvas = $<HTMLCanvasElement>('view');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const view = new MarbleView(canvas, canvas.getContext('2d')!);
  const sound = new MarbleSound();

  let mode: Mode = 'title';
  let tune = blank();
  let found: Tune | null = null; // the tune in the address bar
  let time = 0;
  let heard = 0; // sound has been handed over up to here
  let paths: Path[] = [];
  let marbles: Marble[] = [];
  let colorsOf = new Map<Marble, number>();
  let dirty = true;
  let grab: Grab | null = null;
  let picked: { bar?: Bar; hopper?: Hopper } | null = null;
  let undo: string[] = [];
  let preview = -1; // the note last heard while drawing
  let lesson = 0;
  let until = 0; // when the caption goes away

  let song: Song | null = null;
  let tower: Tower | null = null;
  let smooth: number[] = []; // the tower's marble, ten times a second, without the bounces
  let runs: number[] = []; // when each marble of the song was let go
  let waiting: number | null = null; // a marble that comes in at the next phrase
  let played = 0;
  let ended = false;

  // --- words
  function say(text: string, seconds = 0) {
    $('caption').textContent = text;
    until = seconds ? clock + seconds : Infinity;
  }
  function setMode(m: Mode) {
    mode = m;
    root.dataset.mode = m;
    if (m !== 'board') choose(null);
    shut();
  }

  // --- the tune
  const keyOf = (b: Bar) => String(tune.bars.indexOf(b));
  const remember = () => {
    undo.push(pack(tune));
    if (undo.length > 60) undo.shift();
  };
  function changed() {
    dirty = true;
    $<HTMLButtonElement>('undo').disabled = !undo.length;
    $<HTMLButtonElement>('clear').disabled = !tune.bars.length;
    $<HTMLButtonElement>('send').disabled = !tune.bars.length;
    $<HTMLButtonElement>('add').disabled = tune.hoppers.length >= MAX_HOPPERS;
    $<HTMLSelectElement>('mood').value = String(tune.mood);
    $('strict').setAttribute('aria-pressed', String(tune.strict));
    if (mode === 'board' && !grab) {
      clearTimeout(saving);
      saving = window.setTimeout(save, 900);
    }
  }
  let saving = 0;
  /** The address bar holds the tune, so reloading or bookmarking the page keeps it. */
  function save() {
    if (mode !== 'board') return;
    history.replaceState(null, '', tune.bars.length ? `#${pack(tune)}` : location.pathname);
  }
  function load(next: Tune, restart: boolean) {
    tune = next;
    choose(null);
    if (restart) {
      marbles = [];
      colorsOf = new Map();
      time = heard = 0;
      view.forget();
      sound.hush();
    }
    changed();
  }
  function reroute() {
    dirty = false;
    paths = tune.hoppers.map((h) => follow(tune.bars, start(h)));
    for (const m of marbles) m.reroute(tune.bars, time, tune.strict);
  }

  // --- the board, moment by moment
  const ringLevel = (speed: number) => Math.max(0.16, Math.min(1, speed / 820)) ** 0.8;
  function chord(at: number) {
    const { root: base, chords } = MOODS[tune.mood];
    const k = Math.floor((at + 0.001) / (BEAT * PHRASE));
    sound.chord(chords[((k % 4) + 4) % 4].map((c) => base + c), sound.time + Math.max(0, k * BEAT * PHRASE - time), (k + 1) * BEAT * PHRASE - Math.max(at, k * BEAT * PHRASE));
  }
  function runBoard(dt: number) {
    if (dirty) reroute();
    const before = time;
    time += dt;
    const horizon = time + AHEAD;
    for (let k = Math.ceil(before / BEAT - 1e-9); k * BEAT < time; k++) {
      if (k * BEAT < before) continue;
      tune.hoppers.forEach((h, i) => {
        if (k % h.every === 0) marbles.push(new Marble(k * BEAT, h.voice, paths[i], tune.strict));
      });
    }
    marbles = marbles.filter((m) => time < m.end + 0.4);
    if (sound.ready && tune.bars.length) {
      const k = Math.ceil(heard / (BEAT * PHRASE) - 1e-9) * BEAT * PHRASE;
      if (k >= heard && k < horizon) chord(k);
    }
    for (const m of marbles) {
      for (const r of m.rings) {
        const bar = tune.bars[r.bar];
        if (!bar) continue;
        if (sound.ready && r.t > heard && r.t <= horizon) sound.note(midiOf(noteOf(bar), tune.mood), sound.time + r.t - time, ringLevel(r.speed), r.x / 520, m.voice);
        if (r.t > before && r.t <= time) {
          const c = noteOf(bar) % 5;
          colorsOf.set(m, c);
          view.strike(keyOf(bar), r.x, r.y, c, ringLevel(r.speed), time);
          if (mode === 'board' && lesson === 0) {
            lesson = 1;
            say('That was a note. Short lines ring high, long lines ring low.', 9);
          }
        }
      }
    }
    heard = horizon;
  }
  function drawBoard() {
    view.background(time);
    const moving = grab && grab.kind !== 'hopper' ? grab.bar : null;
    if (mode === 'board') paths.forEach((p) => view.trail(p, Boolean(grab)));
    for (const b of tune.bars) view.bar(keyOf(b), b, noteOf(b) % 5, time, b === picked?.bar || b === moving ? 'picked' : 'full');
    view.ripples(time);
    for (const m of marbles) view.marble((k) => m.where(Math.max(m.born, time - k * 0.028)), colorsOf.get(m) ?? -1, Math.max(0, Math.min(1, (m.end + 0.4 - time) / 0.4)));
    for (const h of tune.hoppers) view.hopper(h, time / BEAT, h === picked?.hopper || (grab?.kind === 'hopper' && grab.hopper === h));
  }

  // --- camera
  function aim(snap: boolean, dt: number) {
    const { width: w, height: h, camera: c } = view;
    let goal = { x: 0, y: 0, scale: 1 };
    let speed = 5;
    if (mode === 'song' && tower) {
      const near = Math.min(w / 740, h / 820);
      if (ended) {
        const scale = Math.min(near, (h - 90) / (tower.bottom + 120));
        goal = { x: 0, y: tower.bottom / 2 - 10 / scale, scale };
        speed = 1.6;
      } else if (view.calm) {
        const page = (h / near) * 0.7;
        const y = smooth[Math.max(0, Math.min(smooth.length - 1, Math.round((time - runs[runs.length - 1]) * 10)))];
        goal = { x: 0, y: (Math.floor(y / page) + 0.5) * page, scale: near };
      } else {
        const ys = runs.filter((r) => time - r < tower!.seconds).map((r) => smooth[Math.max(0, Math.min(smooth.length - 1, Math.round((time - r) * 10)))]);
        const [low, high] = [Math.min(...ys), Math.max(...ys)];
        const scale = Math.min(near, h / (high - low + 640));
        goal = { x: 0, y: (low + high) / 2 + 40, scale };
        speed = 3;
      }
    } else {
      const xs = [...tune.bars.flatMap((b) => [b.x1, b.x2]), ...tune.hoppers.map((p) => p.x)];
      const left = Math.min(-HALF_WIDTH, ...xs) - 18;
      const right = Math.max(HALF_WIDTH, ...xs) + 18;
      const bottom = Math.max(FLOOR, ...tune.bars.flatMap((b) => [b.y1, b.y2])) + 14;
      const pad = w < 560 ? 102 : 54; // room for the caption
      const scale = Math.min(w / (right - left), (h - pad) / bottom);
      goal = { x: (left + right) / 2, y: (h / 2 - pad) / scale, scale };
    }
    const f = snap || view.calm ? 1 : 1 - Math.exp(-dt * speed);
    c.x += (goal.x - c.x) * f;
    c.y += (goal.y - c.y) * f;
    c.scale *= (goal.scale / c.scale) ** f;
  }

  // --- songs
  function sing(next: Song) {
    song = next;
    let t = LEAD;
    const notes = next.melody.map((n) => {
      const at = { t, midi: n.midi };
      t += n.beats * next.beat;
      return at;
    });
    tower = null;
    for (let seed = 1; seed < 40 && !tower; seed++) tower = build(notes, next.round ? 140 : 180, seed);
    if (!tower) return;
    const n = Math.ceil(tower.seconds * 10);
    const raw = Array.from({ length: n }, (_, i) => Math.min(tower!.bottom + 200, on(tower!, i / 10).y));
    smooth = raw.map((_, i) => {
      const part = raw.slice(Math.max(0, i - 12), i + 13);
      return part.reduce((a, b) => a + b, 0) / part.length;
    });
    runs = [0];
    waiting = null;
    played = 0;
    ended = false;
    marbles = [];
    clearTimeout(saving);
    setMode('song');
    time = heard = 0;
    view.forget();
    sound.hush();
    $('name').textContent = next.title;
    $('by').textContent = next.by;
    for (const el of all('song')) el.setAttribute('aria-current', String(SONGS[Number(el.dataset.song)] === next));
    $('another').hidden = !next.round;
    $<HTMLButtonElement>('another').disabled = false;
    say(next.round ? 'It’s a round. Drop another marble and it plays along with itself.' : 'One marble. Every bar is where it has to be.', 8);
    aim(true, 0);
  }
  function runSong(dt: number) {
    if (!song || !tower) return;
    const before = time;
    time += dt;
    const horizon = time + AHEAD;
    if (waiting !== null && time >= waiting) {
      runs.push(waiting);
      waiting = null;
      $<HTMLButtonElement>('another').disabled = runs.length >= 4;
    }
    const last = Math.max(...runs, waiting ?? 0) + tower.landings[tower.landings.length - 1].t;
    if (sound.ready) {
      const unit = song.chordBeats * song.beat;
      const zero = LEAD + song.pickup * song.beat;
      for (let k = Math.max(0, Math.ceil((heard - zero) / unit - 1e-9)); zero + k * unit < horizon; k++) {
        const at = zero + k * unit;
        if (at < heard || at > last + 0.01 || (!song.loops && k >= song.chords.length)) continue;
        sound.chord(song.chords[k % song.chords.length].map(midi), sound.time + at - time, unit, 1.15);
      }
    }
    for (const r of runs) {
      for (const l of tower.landings) {
        const at = r + l.t;
        if (at > horizon) break;
        if (sound.ready && at > heard) sound.note(l.midi, sound.time + at - time, runs.length > 2 ? 0.55 : 0.7, l.x / 420, song.voice);
        if (at > before && at <= time) {
          played += 1;
          view.strike(`t${l.t}`, l.x - l.nx * 16, l.y - l.ny * 16, PITCH_COLOR[l.midi % 12], 0.7, time);
        }
      }
    }
    heard = horizon;
    if (!ended && time > last + 1.6) {
      ended = true;
      say(`${played} landings, every one on time.`);
      $<HTMLButtonElement>('another').disabled = true;
    }
  }
  function drawSong() {
    if (!tower) return;
    view.background(time);
    const lead = time - runs[0];
    // where the first marble is about to go; at the end, everywhere it went
    const dots = ended || view.calm ? { from: 0, to: tower.landings[tower.landings.length - 1].t, step: 0.05 } : { from: lead, to: lead + 1.5, step: 0.045 };
    view.dots((i) => {
      const t = Math.ceil(dots.from / dots.step + i) * dots.step;
      return t < Math.min(dots.to, tower!.landings[tower!.landings.length - 1].t) ? on(tower!, t) : null;
    }, ended || view.calm ? () => 0.4 : (i) => 0.42 * (1 - i / 34));
    const [topEdge, bottomEdge] = [view.world(0, -80).y, view.world(0, view.height + 80).y];
    for (const l of tower.landings) {
      if (l.y < topEdge || l.y > bottomEdge) continue;
      view.bar(`t${l.t}`, l.bar, PITCH_COLOR[l.midi % 12], time, l.t <= lead ? 'full' : 'waiting');
    }
    view.ripples(time);
    for (const r of runs) {
      const t = time - r;
      if (t > tower.seconds) continue;
      const now = on(tower, t);
      const c = now.landed ? PITCH_COLOR[tower.landings[now.landed - 1].midi % 12] : -1;
      view.marble((k) => on(tower!, Math.max(0, t - k * 0.028)), c, 1);
    }
  }

  // --- hands
  const touchy = (e: PointerEvent) => (e.pointerType === 'mouse' ? 1 : 1.7);
  function under(x: number, y: number, reach: number): Grab | null {
    const from = view.world(x, y);
    const gap = (px: number, py: number) => Math.hypot(px - from.x, py - from.y) * view.camera.scale;
    for (const h of tune.hoppers) if (gap(h.x, TOP) < 26 * reach) return { kind: 'hopper', hopper: h, from, was: h.x, moved: false };
    let best: Grab | null = null;
    let score = 13 * reach;
    for (const b of tune.bars) {
      for (const end of [1, 2] as const) {
        const d = (end === 1 ? gap(b.x1, b.y1) : gap(b.x2, b.y2)) - 5;
        if (d < score) [best, score] = [{ kind: 'end', bar: b, end, from, was: { ...b }, moved: false }, d];
      }
      const long = lengthOf(b) ** 2;
      const u = Math.max(0, Math.min(1, ((from.x - b.x1) * (b.x2 - b.x1) + (from.y - b.y1) * (b.y2 - b.y1)) / long));
      const d = gap(b.x1 + (b.x2 - b.x1) * u, b.y1 + (b.y2 - b.y1) * u);
      if (d < score && u > 0.15 && u < 0.85) [best, score] = [{ kind: 'move', bar: b, end: 1, from, was: { ...b }, moved: false }, d];
    }
    return best;
  }
  const clampX = (v: number) => Math.round(Math.max(-3 * HALF_WIDTH, Math.min(3 * HALF_WIDTH, v)));
  const clampY = (v: number) => Math.round(Math.max(TOP + 45, Math.min(FLOOR + 300, v)));
  /** Moves a line as it is; at the edge of the board it stops instead of getting shorter. */
  function slide(b: Bar, w: Bar, dx: number, dy: number) {
    const to = { x1: clampX(w.x1 + dx), y1: clampY(w.y1 + dy), x2: clampX(w.x2 + dx), y2: clampY(w.y2 + dy) };
    if (Math.abs(lengthOf(to) - lengthOf(w)) < 2) Object.assign(b, to);
  }

  function down(e: PointerEvent) {
    if (mode !== 'board' || !e.isPrimary || e.button) return;
    canvas.setPointerCapture(e.pointerId);
    shut();
    const box = canvas.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    grab = under(x, y, touchy(e));
    if (!grab) {
      choose(null);
      if (tune.bars.length >= MAX_BARS) return say(`${MAX_BARS} lines is all it can hold. Take one away first.`, 5);
      const p = view.world(x, y);
      const bar = { x1: clampX(p.x), y1: clampY(p.y), x2: clampX(p.x), y2: clampY(p.y) };
      grab = { kind: 'new', bar, end: 2, from: p, was: { ...bar }, moved: false };
    }
    remember();
    preview = -1;
  }
  function move(e: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    if (!grab) {
      if (mode === 'board' && e.pointerType === 'mouse') {
        const g = under(x, y, 1);
        canvas.style.cursor = !g ? 'crosshair' : g.kind === 'hopper' ? 'ew-resize' : 'grab';
      }
      return;
    }
    const p = view.world(x, y);
    const [dx, dy] = [p.x - grab.from.x, p.y - grab.from.y];
    if (!grab.moved && Math.hypot(dx, dy) * view.camera.scale < 6) return;
    if (!grab.moved) choose(null);
    grab.moved = true;
    if (grab.kind === 'hopper') {
      grab.hopper.x = clampX(grab.was + dx);
    } else if (grab.kind === 'move') {
      const { bar: b, was: w } = grab;
      slide(b, w, dx, dy);
    } else {
      const { bar: b, end } = grab;
      const [ax, ay] = end === 2 ? [b.x1, b.y1] : [b.x2, b.y2];
      let [ex, ey] = [clampX(p.x), clampY(p.y)];
      const long = Math.hypot(ex - ax, ey - ay);
      if (long > MAX_LENGTH) [ex, ey] = [Math.round(ax + ((ex - ax) / long) * MAX_LENGTH), Math.round(ay + ((ey - ay) / long) * MAX_LENGTH)];
      if (long < MIN_LENGTH && grab.kind === 'end') return;
      Object.assign(b, end === 2 ? { x2: ex, y2: ey } : { x1: ex, y1: ey });
      const at = tune.bars.indexOf(b);
      if (long >= MIN_LENGTH && at < 0) tune.bars.push(b);
      if (long < MIN_LENGTH && at >= 0) tune.bars.splice(at, 1);
      // hear the length while it grows
      const note = noteOf(b);
      if (long >= MIN_LENGTH && note !== preview) {
        if (sound.ready) sound.note(midiOf(note, tune.mood), sound.time, 0.28, ax / 520, tune.hoppers[0].voice);
        preview = note;
      }
    }
    changed();
  }
  function up(e: PointerEvent) {
    if (!grab) return;
    const g = grab;
    grab = null;
    if (e.type === 'pointercancel') {
      load(unpack(undo.pop()!)!, false);
      return;
    }
    if (!g.moved || (g.kind === 'new' && !tune.bars.includes(g.bar))) {
      undo.pop();
      if (!g.moved && g.kind === 'hopper') choose({ hopper: g.hopper });
      else if (!g.moved && g.kind !== 'new') choose({ bar: (g as { bar: Bar }).bar });
      else if (g.kind === 'new' && !tune.bars.length) say('Press and drag to draw a line.', 6);
      changed();
      return;
    }
    changed();
    if (g.kind !== 'hopper') teach(g.bar);
  }
  function teach(b: Bar) {
    reroute();
    const reached = paths.some((p) => p.hits.some((h) => tune.bars[h.bar] === b));
    if (lesson < 4 && !reached) return say(lesson ? 'Nothing lands on that one yet. Drag it onto the dots.' : 'Just missed. Put it where the dots go.', lesson ? 8 : 0);
    if (lesson === 1 && tune.bars.length >= 2) {
      lesson = 2;
      say('Drag a line to move it. Tap it to take it away.', 8);
    } else if (lesson === 2 && tune.bars.length >= 4) {
      lesson = 3;
      say('Tap the circle at the top to change how often marbles fall, and what they sound like.', 9);
    } else if (lesson === 3 && tune.bars.length >= 6) {
      lesson = 4;
      say('“Add marbles” starts a second tune beside this one.', 8);
    }
  }

  // --- the little menu beside a line or a circle
  function choose(what: typeof picked) {
    picked = what;
    $('menu-bar').hidden = !what?.bar;
    $('menu-hopper').hidden = !what?.hopper;
    if (!what) return;
    const box = $(what.bar ? 'menu-bar' : 'menu-hopper');
    const spot = what.bar ? { x: (what.bar.x1 + what.bar.x2) / 2, y: Math.max(what.bar.y1, what.bar.y2) } : { x: what.hopper!.x, y: TOP + 40 };
    const p = view.px(spot.x, spot.y);
    if (what.hopper) {
      for (const el of all('every')) el.setAttribute('aria-pressed', String(Number(el.dataset.every) === what.hopper!.every));
      for (const el of all('voice')) el.setAttribute('aria-pressed', String(Number(el.dataset.voice) === what.hopper!.voice));
      $('drop').hidden = tune.hoppers.length < 2;
    }
    box.style.left = `${Math.max(8, Math.min(view.width - box.offsetWidth - 8, p.x - box.offsetWidth / 2))}px`;
    box.style.top = `${Math.max(8, Math.min(view.height - box.offsetHeight - 8, p.y + 18))}px`;
  }
  function remove() {
    if (!picked) return;
    remember();
    if (picked.bar) tune.bars.splice(tune.bars.indexOf(picked.bar), 1);
    else if (tune.hoppers.length > 1) tune.hoppers.splice(tune.hoppers.indexOf(picked.hopper!), 1);
    view.forget();
    choose(null);
    changed();
  }

  // --- keyboard
  function key(e: KeyboardEvent) {
    if (mode !== 'board' || e.ctrlKey || e.metaKey || e.altKey) return;
    const b = picked?.bar;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (e.key === 'n' && tune.bars.length < MAX_BARS) {
      remember();
      // on the dots, a little after the last landing
      const path = paths[0];
      const from = path.hits.length ? path.hits[path.hits.length - 1].s + 0.5 : 0.9;
      const i = Math.min(path.data.length / 4 - 1, Math.round(from * 240)) * 4;
      const bar = { x1: clampX(path.data[i] - 60), y1: clampY(path.data[i + 1] + 20), x2: clampX(path.data[i] + 60), y2: clampY(path.data[i + 1] + 40) };
      tune.bars.push(bar);
      changed();
      choose({ bar });
      teach(bar);
    } else if ((e.key === '.' || e.key === ',') && tune.bars.length) {
      const i = b ? tune.bars.indexOf(b) + (e.key === '.' ? 1 : -1) : 0;
      choose({ bar: tune.bars[(i + tune.bars.length) % tune.bars.length] });
    } else if (b && arrows[e.key]) {
      remember();
      const [ax, ay] = arrows[e.key];
      if (e.shiftKey) {
        const next = { ...b, x2: clampX(b.x2 + ax * 10), y2: clampY(b.y2 + ay * 10) };
        const long = lengthOf(next);
        if (long >= MIN_LENGTH && long <= MAX_LENGTH) Object.assign(b, next);
      } else {
        slide(b, b, ax * 10, ay * 10);
      }
      changed();
      choose({ bar: b });
    } else if (b && (e.key === 'Delete' || e.key === 'Backspace')) remove();
    else if (e.key === 'Escape') {
      choose(null);
      shut();
      return;
    } else return;
    e.preventDefault();
  }

  // --- buttons
  const click = (name: string, run: () => void) => all(name).forEach((el) => el.addEventListener('click', run));
  function shut() {
    for (const el of all('panel')) el.hidden = true;
    for (const el of all('open')) el.setAttribute('aria-expanded', 'false');
  }
  function toggle(want = !sound.on) {
    sound.set(want);
    $('sound').setAttribute('aria-pressed', String(want));
    $('sound').textContent = want ? 'Sound on' : 'Sound off';
    heard = Math.max(heard, time);
    if (want && mode === 'board' && tune.bars.length) chord(time);
  }
  function begin(withSound: boolean) {
    if (withSound !== sound.on) toggle(withSound);
    setMode('board');
    undo = [];
    load(found ?? blank(), true);
    lesson = found ? 9 : 0;
    if (found) say('Drag any line, and the tune is yours.', 8);
    else say('Draw a line under the marble.');
    found = null;
    root.dataset.found = '';
    canvas.focus({ preventScroll: true });
  }
  click('start', () => begin(true));
  click('quiet', () => begin(false));
  click('sound', () => toggle());
  click('undo', () => {
    const last = undo.pop();
    if (last) load(unpack(last)!, false);
  });
  click('clear', () => {
    remember();
    tune.bars = [];
    view.forget();
    sound.hush();
    choose(null);
    changed();
    say('A clean sheet. Undo brings the old one back.', 6);
  });
  click('surprise', () => {
    if (tune.bars.length) remember();
    lesson = 9;
    load(surprise(), true);
    say('Never played before. Drag any line to change it.', 7);
  });
  click('add', () => {
    if (tune.hoppers.length >= MAX_HOPPERS) return;
    remember();
    const taken = tune.hoppers.map((h) => h.x);
    const room = (v: number) => Math.min(...taken.map((t) => Math.abs(t - v)));
    const x = [-220, 220, 0, -110, 110, -330, 330].reduce((a, b) => (room(b) > room(a) + 20 ? b : a)); // where there is most room
    const h = { x, every: [4, 6, 3, 8][tune.hoppers.length], voice: tune.hoppers.length % 4 };
    tune.hoppers.push(h);
    lesson = Math.max(lesson, 4);
    changed();
    choose({ hopper: h });
    say('Drag the circle sideways to choose where they fall.', 7);
  });
  click('strict', () => {
    remember();
    tune.strict = !tune.strict;
    changed();
    say(tune.strict ? 'Every landing is nudged onto the beat.' : 'Pure physics. The marbles land when they land.', 6);
  });
  $('mood').addEventListener('change', () => {
    remember();
    tune.mood = Number($<HTMLSelectElement>('mood').value);
    changed();
    sound.hush();
    if (sound.ready && tune.bars.length) chord(time);
  });
  for (const el of all('open')) el.addEventListener('click', () => {
    const panel = root.querySelector<HTMLElement>(`[data-panel="${el.dataset.open}"]`)!;
    const show = panel.hidden;
    shut();
    choose(null);
    panel.hidden = !show;
    el.setAttribute('aria-expanded', String(show));
    if (show && el.dataset.open === 'send') {
      save();
      $<HTMLInputElement>('link').value = `${location.origin}${location.pathname}#${pack(tune)}`;
      $('copy').textContent = 'Copy the link';
      $('copy').focus({ preventScroll: true });
    }
  });
  click('copy', async () => {
    const link = $<HTMLInputElement>('link');
    try {
      await navigator.clipboard.writeText(link.value);
      $('copy').textContent = 'Copied';
    } catch {
      link.select();
      $('copy').textContent = 'Press Ctrl+C';
    }
  });
  for (const el of all('song')) el.addEventListener('click', () => {
    if (mode === 'title') {
      if (!sound.on) toggle(true);
      if (!found) tune = blank(); // the tune behind the title is only decoration
    }
    if (mode === 'board') save();
    sing(SONGS[Number(el.dataset.song)]);
  });
  click('again', () => song && sing(song));
  click('another', () => {
    if (!song || waiting !== null || ended) return;
    const phrase = song.round * song.beat;
    waiting = Math.ceil((time + 0.2) / phrase) * phrase;
    $<HTMLButtonElement>('another').disabled = true;
    say('It comes in with the next phrase.', 4);
  });
  click('back', () => {
    song = null;
    tower = null;
    setMode('board');
    load(tune, true);
    if (!tune.bars.length) {
      lesson = 0;
      say('Draw a line under the marble.');
    } else say('');
    aim(true, 0);
  });
  click('remove', remove);
  for (const el of all('every')) el.addEventListener('click', () => {
    if (!picked?.hopper) return;
    remember();
    picked.hopper.every = Number(el.dataset.every);
    changed();
    choose(picked);
  });
  for (const el of all('voice')) el.addEventListener('click', () => {
    if (!picked?.hopper) return;
    remember();
    picked.hopper.voice = Number(el.dataset.voice);
    if (sound.ready) sound.note(midiOf(8, tune.mood), sound.time, 0.6, 0, picked.hopper.voice);
    changed();
    choose(picked);
  });
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('keydown', key);

  // --- time
  let clock = 0; // seconds on screen, whatever is playing
  let frame = 0;
  let lastFrame = 0;
  let visible = true;
  const running = () => visible && !document.hidden && !(view.calm && mode === 'title');
  function step(dt: number) {
    clock += dt;
    if (clock > until) say('');
    if (mode === 'song') runSong(dt);
    else runBoard(dt);
    aim(false, dt);
    if (mode === 'song') drawSong();
    else drawBoard();
  }
  function tick(now: number) {
    frame = 0;
    if (!running()) return;
    const dt = Math.min(0.1, (now - lastFrame) / 1000 || 0);
    lastFrame = now;
    step(dt);
    frame = requestAnimationFrame(tick);
  }
  function wake() {
    view.calm = still.matches;
    if (frame) return;
    lastFrame = performance.now();
    if (running()) frame = requestAnimationFrame(tick);
    else if (view.width) step(0);
  }

  function arrive() {
    found = location.hash.length > 1 ? unpack(location.hash) : null;
    if (found && !found.bars.length) found = null;
    $('broken').hidden = !(location.hash.startsWith('#v1.') && !found);
    root.dataset.found = found ? 'yes' : '';
    setMode('title');
    say('');
    load(structuredClone(found) ?? unpack(DEMO) ?? blank(), true);
    aim(true, 0);
    wake();
  }
  addEventListener('hashchange', arrive);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    view.colors = readPalette();
    wake();
  });
  still.addEventListener('change', wake);
  document.addEventListener('visibilitychange', () => {
    sound.pause(document.hidden || !visible);
    wake();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sound.pause(!visible || document.hidden);
    wake();
  }).observe(canvas);
  new ResizeObserver(() => {
    view.fit();
    aim(true, 0);
    choose(picked);
    wake();
  }).observe(canvas);

  view.calm = still.matches;
  view.fit();
  arrive();

  if (import.meta.env.DEV) {
    Object.assign(root, { dev: { step, view, sound, MarbleSound, pack, surprise, midi, midiOf, SONGS, get state() { return { mode, time, tune, marbles, paths, runs, song, tower, ended, played, lesson }; } } });
  }
}
