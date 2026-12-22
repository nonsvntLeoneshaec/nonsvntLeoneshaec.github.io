/** Two short games on one street: find the cat (Bayes), then map the same hill blind (MCMC). */
import { HOUSES, PRIOR, draw, fit, meow, normalise, overlap, step, update } from './fog-model';
import { FogSound } from './fog-sound';

const FLOOR = 0.25; // a bar this likely fills the chart, unless something is likelier
const DASH = 1000; // steps in the fast walk

const pct = (v: number) => (v < 0.005 ? (v > 0 ? '<1%' : '0%') : `${Math.round(v * 100)}%`);
const pan = (house: number) => (house / (HOUSES - 1)) * 1.4 - 0.7;
const times = (r: number) => (r >= 10 ? r.toFixed(0) : r.toFixed(1));

export function setupFog(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const cols = [...root.querySelectorAll<HTMLButtonElement>('[data-house]')];
  const clues = [...root.querySelectorAll<HTMLElement>('[data-clue]')];
  const part = (house: number, name: string) => cols[house].querySelector<HTMLElement>(`[data-${name}]`)!;
  const status = (text: string) => ($('status').textContent = text);
  const show = (names: string[]) => {
    for (const name of ['listen', 'step', 'dash', 'lift']) $(name).hidden = !names.includes(name);
  };
  const sound = new FogSound();

  let cat = 0;
  let belief = PRIOR;
  let hill = PRIOR; // what the meows alone say; knocking would punch holes in it
  let knocks = 0;
  let meows = 0;
  let last: { heard: number; before: number[]; fits: number[]; after: number[] } | null = null;
  let at = 0;
  let prints: number[] = [];
  let lifted = false;
  let walking = 0; // identifies the current fast walk, so a new one or a restart cancels it

  const setMode = (mode: string) => (root.dataset.mode = mode);
  const place = (who: 'cat' | 'walker', house: number | null) => {
    const el = $(who);
    el.toggleAttribute('hidden', house === null); // SVG elements have no .hidden property
    if (house !== null) el.style.left = `${((house + 0.5) / HOUSES) * 100}%`;
  };

  /** Solid bars are the current values; the dashed outline is whatever they should be compared with. */
  function paint(bars: number[], outline: (number | null)[] | null, names: (house: number) => string) {
    const top = Math.max(FLOOR, ...bars, ...(outline ?? []).map((v) => v ?? 0));
    cols.forEach((col, i) => {
      part(i, 'bar').style.height = `${(bars[i] / top) * 100}%`;
      part(i, 'pct').textContent = pct(bars[i]);
      part(i, 'pct').style.bottom = `${(bars[i] / top) * 100}%`;
      const ghost = part(i, 'ghost');
      const value = outline?.[i] ?? null;
      ghost.hidden = value === null;
      if (value !== null) ghost.style.height = `${(value / top) * 100}%`;
      col.setAttribute('aria-label', names(i));
    });
  }

  const paintBelief = (before: number[] | null) =>
    paint(belief, before, (i) => `Knock at house ${i + 1}, ${pct(belief[i])} likely`);

  function start() {
    walking += 1;
    cat = draw(PRIOR);
    belief = hill = PRIOR;
    knocks = meows = 0;
    last = null;
    lifted = false;
    setMode('search');
    $('bayes').hidden = $('mcmc').hidden = true;
    $('listen').textContent = 'Listen for a meow';
    show(['listen']);
    cols.forEach((col) => {
      col.disabled = false;
      col.dataset.out = 'false';
    });
    clues.forEach((el) => (el.style.height = '0'));
    $('clue-label').textContent = 'No meow yet';
    $('key').textContent = 'Taller bar: the cat is more likely there. Tap a house to knock.';
    place('cat', null);
    place('walker', null);
    status('Your cat is lost in the fog. Listen, then knock on the right door.');
    paintBelief(null);
  }

  function listen() {
    const heard = meow(cat);
    const fits = fit(heard);
    const before = belief;
    belief = update(belief, fits);
    hill = update(hill, fits);
    meows += 1;
    last = { heard, before, fits, after: belief };
    sound.meow(pan(heard));
    const most = Math.max(...fits);
    clues.forEach((el, i) => (el.style.height = `${(fits[i] / most) * 100}%`));
    $('clue-label').textContent = `Houses that fit this meow`;
    $('listen').textContent = 'Listen again';
    $('key').textContent = 'Blue: what you think now. Dashed: what you thought before. Tap a house to knock.';
    const best = belief.indexOf(Math.max(...belief));
    status(`Meow! From around house ${heard + 1}, hard to tell in the fog. Best guess now: house ${best + 1}, ${pct(belief[best])}.`);
    paintBelief(before);
  }

  function knock(house: number) {
    if (root.dataset.mode !== 'search') return;
    knocks += 1;
    if (house === cat) {
      found();
      return;
    }
    const before = belief;
    belief = normalise(belief.map((b, i) => (i === house ? 0 : b)));
    cols[house].disabled = true;
    cols[house].dataset.out = 'true';
    $('key').textContent = 'Blue: what you think now. Dashed: what you thought before. Tap a house to knock.';
    status(`No cat at house ${house + 1}. It must be in one of the others, so their bars go up.`);
    paintBelief(before);
  }

  function found() {
    setMode('found');
    $('key').textContent = 'Blue: what you thought when you knocked.';
    paintBelief(null);
    cols.forEach((col) => (col.disabled = true));
    show([]);
    place('cat', cat);
    status(`Found, at house ${cat + 1}! ${knocks === 1 ? 'First door.' : `${knocks} doors.`} Knocking at random takes 6 on average.`);
    $('sum').hidden = !last;
    if (last) {
      const before = last.before[cat];
      const after = last.after[cat];
      $('sum-house').textContent = `Your last meow, for house ${cat + 1}:`;
      $('sum-before').textContent = pct(before);
      $('sum-fit').textContent = `× ${times(after / before)}`;
      $('sum-after').textContent = pct(after);
    }
    $('bayes-text').textContent = last
      ? 'You started with a hunch: cats stay near home. Each meow pulled the bars toward the houses it fits. That is Bayes\' rule, and it is all there is to it.'
      : 'You never listened. You went with your hunch: cats stay near home. Bayes\' rule is about what happens to a hunch when a clue arrives, so listen first next time.';
    $('bayes').hidden = false;
  }

  function enterFog() {
    setMode('walk');
    at = 0;
    lifted = false;
    prints = Array(HOUSES).fill(0);
    prints[at] = 1;
    $('bayes').hidden = true;
    place('cat', null);
    place('walker', at);
    cols.forEach((col) => (col.dataset.out = 'false'));
    show(['step', 'dash', 'lift']);
    $<HTMLButtonElement>('lift').disabled = true;
    $('key').textContent = 'Red: your footprints. Dashed: the ground you can feel.';
    status(`Your bars are now a hill, and the fog hides it. You can only feel the ground under your feet. Take a step.`);
    paintPrints(at);
    $('step').focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
  }

  function paintPrints(neighbour: number) {
    const total = prints.reduce((a, b) => a + b, 0);
    const share = prints.map((n) => n / total);
    const outline = hill.map((v, i) => (lifted || i === at || i === neighbour ? v : null));
    paint(share, outline, (i) => `House ${i + 1}, ${prints[i]} footprints`);
    prints.forEach((n, i) => {
      if (n === 0) part(i, 'pct').textContent = '';
    });
    place('walker', at);
  }

  function walkOnce() {
    const s = step(hill, at);
    if (s.moved) at = s.to;
    prints[at] += 1; // staying put leaves another footprint in the same place
    return s;
  }

  function single() {
    walking += 1;
    const s = walkOnce();
    sound.note(at, pan(at));
    const side = s.to > s.from ? 'right' : 'left';
    let text: string;
    if (s.to < 0 || s.to >= HOUSES) text = `The coin says ${side}, but the street ends here. Stay, and leave another footprint.`;
    else if (s.ratio >= 1) text = `The coin says ${side}. It is higher there, so go.`;
    else {
      const chance = s.ratio < 0.01 ? 'less than 1' : String(Math.round(s.ratio * 100));
      text = `The coin says ${side}. It is lower there, only ${chance}% as high, so go ${chance}% of the time. This time: ${s.moved ? 'go' : 'stay'}.`;
    }
    status(text);
    $<HTMLButtonElement>('lift').disabled = false;
    paintPrints(s.moved ? s.from : Math.max(0, Math.min(HOUSES - 1, s.to)));
    if (lifted) match();
  }

  function dash() {
    const mine = (walking += 1);
    const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let done = 0;
    let tick = 0;
    status('Up is always fine, down only sometimes. The footprints pile up…');
    const frame = () => {
      if (mine !== walking) return;
      if (document.hidden) {
        window.setTimeout(frame, 300);
        return;
      }
      // slow at first, so single footprints are visible, then faster
      const batch = quick ? DASH : Math.min(DASH - done, 1 + Math.floor(tick / 6));
      let from = at;
      for (let k = 0; k < batch; k++) from = walkOnce().from;
      done += batch;
      if (tick % 3 === 0) sound.note(at, pan(at));
      tick += 1;
      paintPrints(from);
      if (done < DASH) window.setTimeout(frame, 45);
      else {
        $<HTMLButtonElement>('lift').disabled = false;
        if (lifted) match();
        else status('Now lift the fog and compare your footprints with the real hill.');
      }
    };
    frame();
  }

  function match() {
    const total = prints.reduce((a, b) => a + b, 0);
    const same = Math.round(100 * overlap(prints.map((n) => n / total), hill));
    status(`After ${total.toLocaleString('en')} footprints, they match ${same}% of the hill.${same < 85 ? ' Walk more and it gets closer.' : ''}`);
  }

  function lift() {
    walking += 1;
    lifted = true;
    setMode('lifted');
    show(['step', 'dash']);
    $('key').textContent = 'Red: your footprints. Dashed: the real hill.';
    paintPrints(at);
    match();
    $('mcmc').hidden = false;
  }

  cols.forEach((col, i) => col.addEventListener('click', () => knock(i)));
  $('listen').addEventListener('click', listen);
  $('step').addEventListener('click', single);
  $('dash').addEventListener('click', dash);
  $('lift').addEventListener('click', lift);
  $('enter').addEventListener('click', enterFog);
  root.querySelectorAll('[data-again]').forEach((el) => el.addEventListener('click', () => {
    start();
    $('listen').focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
  }));
  $('sound').addEventListener('click', () => {
    const on = sound.toggle();
    $('sound').setAttribute('aria-pressed', String(on));
    $('sound').textContent = on ? 'Sound on' : 'Sound off';
  });
  start();
}
