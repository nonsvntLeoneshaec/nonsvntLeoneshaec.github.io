/** The 3D game: input, rules, camera and captions. Probability lives in night-world.ts, drawing in night-gl.ts. */
import { BLOCKS, BLOCK_SIZE, Chain, blockCentre, blocks, match, type Offer } from './night-chain';
import { Renderer, type Frame } from './night-gl';
import { LANTERN, type Vec3 } from './night-mesh';
import { NightSound } from './night-sound';
import { Belief, FLIES, HALF, HOUSES, N, SEE, answer, cellOf, centre, collide, fits, height, smooth, type Clue } from './night-world';

const CATS = 5;
const NIGHT = 120; // seconds
const SPEED = 6.5;
const WAIT = 2.4; // between two calls
const DAWN = 8;

const MANY = 3000; // stops in one fast flight

type Mode = 'title' | 'play' | 'dawn' | 'over' | 'fly';

export function setupNight(root: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const canvas = $<HTMLCanvasElement>('view');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let gfx: Renderer;
  try {
    gfx = new Renderer(canvas);
  } catch (error) {
    console.warn(error);
    root.dataset.mode = 'none';
    return;
  }
  const sound = new NightSound();
  const belief = new Belief();

  let mode: Mode = 'title';
  let time = 0;
  let night = 0;
  let dawnAt = 0;
  let yaw = 0.5;
  let x = 0;
  let z = 0;
  let turn = 0.5;
  let stride = 0;
  let pace = 0;
  let wait = 0;
  let pause = 0; // after a find, before the next cat hides
  let calls = 0; // for the current cat
  let moved = 0;
  let clue: (Clue & { age: number }) | null = null;
  let cats: { x: number; z: number; kind: number; born: number }[] = [];
  let first: { before: Float64Array; clue: Clue; after: Float64Array; cat: { x: number; z: number } } | null = null;
  const told = new Set<string>();

  // --- fireflies: each one glides to where its chain is, rests, and later goes to see where the chain is now
  const fly = new Float32Array(FLIES * 4);
  const from = new Float32Array(FLIES * 2);
  const goal = new Float32Array(FLIES * 2);
  const clock = new Float32Array(FLIES); // < 0 resting, 0…1 gliding
  const seed = Float32Array.from({ length: FLIES }, () => Math.random());
  let rush = 0;
  const shown = new Float32Array(N * N);
  const wanted = new Float32Array(N * N);
  const pixels = new Uint8Array(N * N * 2);
  for (let k = 0; k < N * N; k++) pixels[k * 2 + 1] = Math.max(0, Math.min(255, ((height(...centre(k)) + 2) / 16) * 255));
  let settling = 0;

  function believe() {
    let top = 0;
    for (const v of belief.p) top = Math.max(top, v);
    for (let k = 0; k < wanted.length; k++) wanted[k] = top > 0 ? (belief.p[k] / top) ** 0.8 : 0;
    settling = 2.5;
  }

  /** Sends the swarm off to the new belief, a few at a time. */
  function stir(delay: number) {
    rush = 1.6;
    for (let i = 0; i < FLIES; i++) if (clock[i] < 0) clock[i] = -(delay + Math.random() * 1.1);
  }

  function moveFlies(dt: number) {
    const steps = rush > 0 ? 5 : 1;
    rush -= dt;
    for (let k = 0; k < steps; k++) belief.wander();
    for (let i = 0; i < FLIES; i++) {
      const a = i * 2;
      const before = clock[i];
      const far = Math.hypot(goal[a] - from[a], goal[a + 1] - from[a + 1]);
      clock[i] += before < 0 ? dt : dt / (0.7 + far * 0.035);
      if (before < 0 && clock[i] >= 0) {
        clock[i] = 0;
        from[a] = goal[a];
        from[a + 1] = goal[a + 1];
        goal[a] = belief.fx[i];
        goal[a + 1] = belief.fz[i];
      } else if (clock[i] >= 1) {
        from[a] = goal[a];
        from[a + 1] = goal[a + 1];
        clock[i] = -(1.5 + Math.random() * 4);
      }
      const t = clock[i] < 0 ? 1 : smooth(0, 1, clock[i]);
      const s = seed[i] * 40;
      const px = from[a] + (goal[a] - from[a]) * t + Math.sin(time * 0.9 + s) * 0.5;
      const pz = from[a + 1] + (goal[a + 1] - from[a + 1]) * t + Math.cos(time * 0.75 + s * 1.7) * 0.5;
      fly[i * 4] = px;
      fly[i * 4 + 1] = Math.max(-0.7, height(px, pz)) + 0.7 + seed[i] * 1.5 + Math.sin(time * 1.2 + s) * 0.25 + Math.sin(t * Math.PI) * Math.min(4, far * 0.09);
      fly[i * 4 + 2] = pz;
      fly[i * 4 + 3] = seed[i];
    }
    glowMap(dt);
  }

  function glowMap(dt: number) {
    if (settling > 0) {
      settling -= dt;
      const k = Math.min(1, dt * 2.2);
      for (let c = 0; c < shown.length; c++) {
        shown[c] += (wanted[c] - shown[c]) * k;
        pixels[c * 2] = shown[c] * 255;
      }
      gfx.setBelief(pixels);
    }
  }

  // --- words
  let sayUntil = 0;
  function say(text: string, hold = 5) {
    $('caption').textContent = text;
    sayUntil = time + hold;
  }
  function once(key: string, text: string, hold = 7) {
    if (told.has(key)) return false;
    told.add(key);
    say(text, hold);
    return true;
  }
  function score() {
    root.querySelectorAll<HTMLElement>('[data-tally] > *').forEach((el, i) => (el.dataset.got = String(i < cats.length)));
    $('tally').setAttribute('aria-label', `${cats.length} of ${CATS} cats found`);
  }
  const setMode = (next: Mode) => {
    mode = next;
    root.dataset.mode = next;
  };

  // --- rules
  function nextCat() {
    belief.hide(x, z);
    calls = 0;
    clue = null;
    believe();
    stir(0.1);
  }

  function begin(withSound: boolean) {
    sound.set(withSound);
    showSound();
    x = z = 0;
    yaw = turn = 0.5;
    night = wait = pause = moved = 0;
    cats = [];
    first = null;
    told.clear();
    $('result').hidden = $('compare').hidden = true;
    setMode('play');
    score();
    nextCat();
    $('meow').hidden = true;
    say('A cat is lost in this fog. Each firefly is one guess about where it is.', 6);
    camera(1);
    canvas.focus({ preventScroll: true });
    start();
  }

  function call() {
    if (mode !== 'play' || wait > 0 || pause > 0) return;
    wait = WAIT;
    calls += 1;
    const heard = answer(belief.cat.x, belief.cat.z, x, z, Math.random);
    const before = first ? null : belief.p.slice();
    belief.hear(heard);
    if (before) first = { before, clue: heard, after: belief.p.slice(), cat: { ...belief.cat } };
    clue = { ...heard, age: -0.35 };
    const pan = -Math.sin(heard.bearing - yaw) * 0.9;
    $('meow').hidden = true;
    sound.call();
    sound.meow(pan, heard.dist, 0.35);
    sound.shimmer(pan);
    believe();
    stir(0.7);
    if (!once('call', 'It answered! The fireflies move to places that fit the meow.')) {
      if (calls === 2) once('second', 'Two answers from two places beat one. Follow the glow.');
    }
  }

  function advance(dt: number) {
    time += dt;
    if (clue) clue.age += dt;
    if (mode === 'fly') {
      flight(dt);
      return;
    }
    if (mode === 'title' || mode === 'over') {
      moveFlies(dt);
      return;
    }
    if (mode === 'dawn') {
      dawnAt += dt;
      moveFlies(dt);
      pace = 0;
      if (dawnAt > DAWN) finish();
      return;
    }
    night += dt;
    wait = Math.max(0, wait - dt);

    // walking: up and down along the view, left and right also turn it
    const [ix, iy] = stick();
    const push = Math.min(1, Math.hypot(ix, iy));
    yaw -= ix * dt * 1.7 * (iy < -0.3 ? 0.4 : 1);
    const dx = Math.sin(yaw) * iy - Math.cos(yaw) * ix * 0.8;
    const dz = Math.cos(yaw) * iy + Math.sin(yaw) * ix * 0.8;
    const len = Math.hypot(dx, dz);
    pace += (push - pace) * Math.min(1, dt * 7);
    if (len > 0.05) {
      const go = SPEED * push * dt;
      [x, z] = collide(x + (dx / len) * go, z + (dz / len) * go);
      moved += go;
      const want = Math.atan2(dx, dz);
      turn += Math.atan2(Math.sin(want - turn), Math.cos(want - turn)) * Math.min(1, dt * 9);
      const was = stride;
      stride += go * 1.35;
      if (Math.floor(was / Math.PI) !== Math.floor(stride / Math.PI)) sound.step();
    }

    if (pause > 0) {
      pause -= dt;
      if (pause <= 0) {
        if (cats.length >= CATS) sunrise();
        else {
          nextCat();
          say(`${CATS - cats.length} more. Call the next one.`, 5);
        }
      }
    } else {
      const gone = belief.look(x, z);
      if (gone > 0) {
        believe();
        for (let i = 0; i < FLIES; i++) {
          if (clock[i] < 0 && Math.hypot(goal[i * 2] - x, goal[i * 2 + 1] - z) < SEE) clock[i] = Math.max(clock[i], -0.15 - seed[i] * 0.3);
        }
        if (gone > 0.03 && calls > 0) once('look', 'No cat here, so the fireflies give up on this spot. That is a clue too.');
      }
      if (Math.hypot(belief.cat.x - x, belief.cat.z - z) < SEE) {
        cats.push({ ...belief.cat, kind: cats.length, born: time });
        pause = 2.6;
        sound.found(cats.length);
        score();
        say(cats.length === CATS ? 'All five! Just in time for the sunrise.' : `Found! That's ${cats.length} of ${CATS}.`, 3);
      }
    }
    moveFlies(dt);
    if (time > sayUntil && $('caption').textContent) {
      if (calls === 0 && pause <= 0) say('Call the cat, then listen where the answer comes from.', 6);
      else $('caption').textContent = '';
    }
    if (night > NIGHT && mode === 'play' && pause <= 0) sunrise();
  }

  function sunrise() {
    dawnAt = 0;
    clue = null;
    setMode('dawn');
    say('Morning. The fog lifts.', DAWN);
    sound.dawn();
  }

  function finish() {
    setMode('over');
    $('caption').textContent = '';
    $('score').textContent = cats.length === CATS
      ? `All five cats home, with ${Math.max(0, Math.round(NIGHT - night))} seconds of night to spare.`
      : `${cats.length} of ${CATS} cats before sunrise. ${cats.length ? 'The others' : 'They all'} came home on their own, as cats do.`;
    $('maps').hidden = $('maps-none').hidden = false;
    if (first) {
      $('maps-none').hidden = true;
      drawMaps();
    } else $('maps').hidden = true;
    $('result').hidden = false;
  }

  /** The player's own first call, as prior × likelihood = posterior. */
  function drawMaps() {
    const { before, clue: c, after, cat } = first!;
    const fit = Float64Array.from(before, (_, k) => fits(c, ...centre(k)));
    paintMap('map-before', before, GREEN, c);
    paintMap('map-fit', fit, [245, 150, 40], c);
    paintMap('map-after', after, GREEN, c, cat);
  }

  const GREEN = [120, 190, 60];
  /** A map of the island seen from above. */
  function paintMap(name: string, values: Float64Array, rgb: number[], you?: { x: number; z: number }, cat?: { x: number; z: number }) {
      const map = $<HTMLCanvasElement>(name);
      const size = 240;
      map.width = map.height = size;
      const ctx = map.getContext('2d')!;
      const top = Math.max(...values);
      const coarse = values.length === BLOCKS * BLOCKS;
      const n = coarse ? BLOCKS : N;
      const u = size / n;
      const at = (v: number) => ((v + HALF) / (2 * HALF)) * size;
      ctx.fillStyle = '#0d1420';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#1c2a2a';
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, (54 / HALF) * (size / 2), 0, 7);
      ctx.fill();
      for (let k = 0; k < values.length; k++) {
        const [cx, cz] = coarse ? blockCentre(k) : centre(k);
        if (Math.hypot(cx, cz) > (coarse ? 56 : 53)) continue;
        ctx.fillStyle = `rgba(${rgb.join()},${(values[k] / top) ** 0.8})`;
        ctx.fillRect((k % n) * u, Math.floor(k / n) * u, u, u);
      }
      ctx.fillStyle = '#d9a066';
      for (const h of HOUSES) ctx.fillRect(at(h.x) - 4, at(h.z) - 4, 8, 8);
      if (you) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(at(you.x), at(you.z), 5, 0, 7);
        ctx.fill();
      }
      if (cat) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(at(cat.x), at(cat.z), 8, 0, 7);
        ctx.stroke();
      }
  }

  // --- being a firefly: the same map as after the first call, but explored blind, two spots at a time
  let chain: Chain | null = null;
  let island: Float64Array = belief.p; // the map the firefly is not allowed to see
  let habit: Float64Array = belief.p; // the two numbers behind each pillar: how often cats are there (0 to 10) …
  let suits: Float64Array = belief.p; // … and how well the spot fits the meow (0 to 1)
  let intro = false; // the card that explains the pillars is open
  let offer: Offer | null = null;
  let luck = 0;
  let went: boolean | null = null; // the verdict on the current offer
  let trying = 0; // seconds into the current try
  let tries = 0;
  let rushing = 0; // stops left in a fast flight
  let rushTime = 0;
  let wide = 0; // 0: camera close to the firefly, 1: the whole island
  let lit = 0; // 0: dark, 1: the light is on
  let lightOn = false;
  const bug = { x: 0, z: 0, turn: 0, from: [0, 0] };
  let mote = 0;

  function leaveLight(px: number, pz: number) {
    const i = (mote++ % FLIES) * 4;
    const a = Math.random() * 6.3;
    const r = Math.sqrt(Math.random()) * 1.1;
    fly.set([px + Math.cos(a) * r, height(px, pz) + 0.5 + Math.random() * 1.2, pz + Math.sin(a) * r, Math.random()], i);
  }

  function showTrail() {
    const c = chain!;
    const soft = new Float32Array(N * N);
    let top = 0;
    c.visits.forEach((v, k) => {
      if (v === 0) return;
      for (let dj = -2; dj <= 2; dj++) {
        for (let di = -2; di <= 2; di++) {
          const [i, j] = [(k % N) + di, Math.floor(k / N) + dj];
          if (i < 0 || j < 0 || i >= N || j >= N) continue;
          top = Math.max(top, (soft[j * N + i] += v * Math.exp(-(di * di + dj * dj) / 2.5)));
        }
      }
    });
    for (let k = 0; k < soft.length; k++) wanted[k] = soft[k] / top;
    settling = 2;
  }

  /** Splits a map into its two numbers. Returns the tallest pillar when the best fit counts as 1. */
  function scale({ before, clue: c }: { before: Float64Array; clue: Clue }) {
    const often = Math.max(...before);
    habit = before.map((v) => (v / often) * 10);
    suits = habit.map((v, k) => (v > 0 ? fits(c, ...centre(k)) : 0));
    const best = Math.max(...suits);
    suits = suits.map((v) => v / best);
    return habit.reduce((top, v, k) => Math.max(top, v * suits[k]), 0);
  }

  function becomeFirefly() {
    let from = first as { before: Float64Array; clue: Clue; after: Float64Array } | null;
    // without a call to go by, make one up whose meow points at a place cats like, so the numbers are easy to read
    for (let i = 0; !from || (!first && i < 40 && scale(from) < 3); i++) {
      const any = new Belief();
      any.hide(0, 0);
      const before = any.p.slice();
      const heard = answer(any.cat.x, any.cat.z, 0, 0, Math.random);
      any.hear(heard);
      from = { before, clue: heard, after: any.p };
    }
    island = from.after;
    // only ratios matter, so the second number is scaled to make the tallest pillar 10
    const tallest = scale(from);
    suits = suits.map((v) => (v * 10) / tallest);
    chain = new Chain(island);
    [bug.x, bug.z] = [chain.x, chain.z];
    bug.from = [bug.x, bug.z];
    offer = went = null;
    trying = tries = rushing = wide = lit = mote = 0;
    lightOn = false;
    clue = null;
    fly.fill(0);
    for (let i = 0; i < FLIES; i++) fly[i * 4 + 1] = -60; // unused lights wait out of sight
    shown.fill(0);
    leaveLight(bug.x, bug.z);
    showTrail();
    $('result').hidden = $('compare').hidden = true;
    setMode('fly');
    intro = true;
    $('caption').textContent = '';
    $('why').hidden = false;
    $('why').scrollTop = 0;
    buttons();
    camera(1);
    $('go').focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
    start();
  }

  function closeIntro() {
    intro = false;
    $('why').hidden = true;
    say('This is the pillar at your spot. The others are hidden in the dark, so try one.', 60);
    buttons();
  }

  /** The sum behind one pillar, written next to it. */
  function tag(name: string, on: boolean, px: number, pz: number, tall: number, side: number) {
    const el = $(name);
    el.hidden = !on;
    if (!on) return;
    const k = cellOf(px, pz);
    const short = (v: number) => Number(v.toPrecision(v < 0.01 ? 1 : 2));
    const two = (v: number) => (v === 0 ? '0' : v < 0.001 ? '<0.001' : String(short(v)));
    const [a, b] = k < 0 ? [0, 0] : [habit[k], suits[k]];
    const [ra, rb] = [short(a), short(b)]; // so that the sum on screen adds up
    const rows = el.querySelectorAll('b');
    rows[0].textContent = two(a);
    rows[1].textContent = `× ${two(b)}`;
    rows[2].textContent = `= ${two(ra * rb)}`;
    // from the world to the screen
    const f = [look[0] - cam[0], look[1] - cam[1], look[2] - cam[2]];
    const len = Math.hypot(...f);
    const flat = Math.hypot(f[0], f[2]);
    const r = [-f[2] / flat, f[0] / flat];
    const d = [px - cam[0], Math.max(-0.9, height(px, pz)) + tall / 2 - cam[1], pz - cam[2]];
    const depth = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / len;
    const right = d[0] * r[0] + d[2] * r[1];
    const up = (d[1] * flat * flat - (d[0] * f[0] + d[2] * f[2]) * f[1]) / (flat * len);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const half = w / 2 / gfx.tanX;
    const sx = w / 2 + (right / depth) * half;
    const sy = h / 2 - (up / depth) * half;
    const [ew, eh] = [el.offsetWidth, el.offsetHeight];
    if (w < 520) { // no room beside the pillars: both sums sit side by side below them
      el.style.left = side < 0 ? '8px' : `${w - ew - 8}px`;
      el.style.top = `${h - eh - 158}px`;
      return;
    }
    const left = side < 0 ? sx - ew - 22 : sx + 22;
    el.style.left = `${Math.max(8, Math.min(w - ew - 8, left))}px`;
    el.style.top = `${Math.max(120, Math.min(h - eh - 150, sy - eh / 2))}px`;
  }

  function buttons() {
    const busy = offer !== null || rushing > 0;
    $<HTMLButtonElement>('try').disabled = busy;
    $<HTMLButtonElement>('many').disabled = busy;
    $('try').hidden = intro || lightOn || chain!.steps >= 60;
    $('many').hidden = intro || lightOn;
    $('many').textContent = chain!.steps < MANY ? 'Try 3,000 spots' : 'Try 3,000 more';
    $('try').classList.toggle('night__play', tries < 4 && chain!.steps < MANY);
    $('many').classList.toggle('night__play', tries >= 4 && chain!.steps < MANY);
    $('light').hidden = lightOn || rushing > 0 || chain!.steps < MANY;
  }

  function tryOne() {
    if (mode !== 'fly' || intro || chain!.steps >= 60 || offer || rushing > 0 || lightOn) return;
    offer = chain!.offer();
    luck = Math.random();
    went = null;
    trying = 0;
    tries += 1;
    bug.from = [bug.x, bug.z];
    const r = offer.ratio;
    if (r >= 1) say('The next pillar is taller: the cat is more likely there. Always go.', 60);
    else if (r === 0) say('The next spot has no pillar: the cat cannot be there. Never go.', 60);
    else say(`The next pillar is only ${Math.max(1, Math.round(r * 100))}% as tall. Go ${Math.max(1, Math.round(r * 100))}% of the time…`, 60);
    buttons();
  }

  function flyMany() {
    if (mode !== 'fly' || offer || rushing > 0 || lightOn) return;
    rushing = MANY;
    rushTime = 0;
    say('The same rule, again and again. Every stop leaves a light.', 60);
    buttons();
    if (still.matches) {
      while (rushing > 0) hop();
      landed();
    }
  }

  /** The end of a fast flight. */
  function landed() {
    showTrail();
    say('Your lights are brightest where you stopped most. Is that where the cat may be? Turn on the light.', 60);
    buttons();
  }

  function hop() {
    chain!.hop();
    rushing -= 1;
    leaveLight(chain!.x, chain!.z);
  }

  function flight(dt: number) {
    const c = chain!;
    // one try, slowly: the offer appears, the lot is drawn, the firefly goes or stays
    if (offer) {
      trying += dt;
      const verdictAt = offer.ratio >= 1 || offer.ratio === 0 ? 0.9 : 2.1;
      if (went === null && trying > verdictAt) {
        went = c.settle(offer, luck);
        leaveLight(c.x, c.z);
        showTrail();
        sound.stop(c.level(), 0);
        if (offer.ratio > 0 && offer.ratio < 1) say(went ? 'The lot says go, even though it is less likely there.' : 'The lot says stay. Staying leaves another light here.', 60);
      }
      if (went) {
        const t = smooth(0, 0.8, trying - verdictAt);
        bug.x = bug.from[0] + (offer.x - bug.from[0]) * t;
        bug.z = bug.from[1] + (offer.z - bug.from[1]) * t;
        bug.turn = Math.atan2(offer.x - bug.from[0], offer.z - bug.from[1]);
      }
      if (trying > verdictAt + 1) {
        offer = null;
        if (tries === 4) say(`That is the whole rule. Now do it ${MANY.toLocaleString('en')} times.`, 60);
        buttons();
      }
    }
    if (rushing > 0) {
      rushTime += dt;
      const n = Math.min(rushing, Math.ceil(1 + rushTime * rushTime * 1.1));
      const before = Math.floor(rushTime * 9);
      for (let k = 0; k < n; k++) hop();
      if (Math.floor((rushTime - dt) * 9) !== before) {
        sound.stop(c.level(), Math.max(-0.8, Math.min(0.8, (c.x - bug.x) / 20)), 0.7);
        showTrail();
      }
      if (rushing === 0) landed();
    }
    if (!offer) {
      const k = Math.min(1, dt * (rushing > 0 ? 16 : 8));
      if (Math.hypot(c.x - bug.x, c.z - bug.z) > 0.3) bug.turn = Math.atan2(c.x - bug.x, c.z - bug.z);
      bug.x += (c.x - bug.x) * k;
      bug.z += (c.z - bug.z) * k;
    }
    const out = c.steps >= 60 ? 1 : 0;
    wide = still.matches ? out : wide + (out - wide) * Math.min(1, dt * 0.9);
    lit += ((lightOn ? 1 : 0) - lit) * Math.min(1, dt * 1.6);
    glowMap(dt);
  }

  function lightUp() {
    lightOn = true;
    buttons();
    const c = chain!;
    paintMap('map-trail', blocks(c.visits), GREEN);
    paintMap('map-true', blocks(island), GREEN);
    $('match').textContent = `${Math.round(match(c.visits, island) * 100)}% the same, after ${c.steps.toLocaleString('en')} tries.`;
    $('caption').textContent = '';
    $('compare').hidden = false;
  }

  function flyOn() {
    lightOn = false;
    $('compare').hidden = true;
    flyMany();
  }

  // --- camera
  const cam: Vec3 = [0, 20, -40];
  const look: Vec3 = [0, 3, 0];
  function camera(k: number) {
    const portrait = canvas.clientWidth < canvas.clientHeight;
    const y = height(x, z);
    let to: Vec3;
    let at: Vec3;
    if (mode === 'title') {
      const h = HOUSES[0];
      const t = h.turn + 0.5 + (still.matches ? 0 : Math.sin(time * 0.07) * 0.3);
      const far = portrait ? 19 : 13;
      to = [h.x + Math.sin(t) * far, 0, h.z + Math.cos(t) * far];
      to[1] = Math.max(h.y, height(to[0], to[2])) + 2.9;
      at = [h.x, h.y + (portrait ? -2 : 0.1), h.z];
      k = 1;
    } else if (mode === 'play') {
      const back = portrait ? 6.6 : 5.6;
      to = [x - Math.sin(yaw) * back, y + 2.7, z - Math.cos(yaw) * back];
      at = [x + Math.sin(yaw) * 3.4, y + 1.55, z + Math.cos(yaw) * 3.4];
      to[1] = Math.max(to[1], height(to[0], to[2]) + 1.1);
    } else if (mode === 'fly') {
      const g = height(bug.x, bug.z);
      const e = smooth(0, 1, wide);
      const far = portrait ? 1.75 : 1;
      // from the south, so that the island lies the same way round as on the maps
      const [mx, mz] = offer ? [(offer.x + bug.from[0]) / 2, (offer.z + bug.from[1]) / 2] : [bug.x, bug.z]; // keep both pillars in view
      to = [mx * (1 - e), (g + 23) * (1 - e) + 92 * far * e, (mz + 21) * (1 - e) + 48 * far * e];
      at = [mx * (1 - e), (g + 1.5) * (1 - e), (mz + (portrait ? 5 : 2)) * (1 - e) + (portrait ? 14 : 0) * e];
    } else {
      const t = yaw + Math.PI + (still.matches ? 0 : (dawnAt + Math.max(0, time - overSince)) * 0.02);
      const lift = smooth(0, DAWN, dawnAt);
      const r = 6 + 62 * lift;
      to = [x * (1 - lift) + Math.sin(t) * r, y * (1 - lift) + 2.7 + 27 * lift, z * (1 - lift) + Math.cos(t) * r];
      to[1] = Math.max(to[1], height(to[0], to[2]) + 1.5);
      at = [x * (1 - lift), (y + 1.5) * (1 - lift) + 2 * lift, z * (1 - lift)];
    }
    for (let i = 0; i < 3; i++) {
      cam[i] += (to[i] - cam[i]) * k;
      look[i] += (at[i] - look[i]) * k;
    }
  }
  let overSince = 0;

  function paint() {
    const y = height(x, z);
    const bob = still.matches ? 0 : Math.abs(Math.sin(stride)) * 0.07 * pace;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const lantern: Vec3 = [x + LANTERN[0] * c + LANTERN[2] * s, y + LANTERN[1] + bob, z + LANTERN[2] * c - LANTERN[0] * s];
    const list: Frame['cats'] = cats.map((k) => {
      const age = time - k.born;
      const hop = age < 1.2 ? Math.abs(Math.sin(age * 5.2)) * 0.35 * (1 - age / 1.2) : 0;
      return { x: k.x, y: height(k.x, k.z) + hop, z: k.z, turn: Math.atan2(x - k.x, z - k.z), size: 1.25, kind: k.kind };
    });
    if (mode === 'play' && pause <= 0) {
      const k = belief.cat;
      list.push({ x: k.x, y: height(k.x, k.z), z: k.z, turn: Math.atan2(x - k.x, z - k.z), size: 1.25, kind: cats.length });
    }
    const newest = cats[cats.length - 1];
    const newborn = newest && time - newest.born < 2.6 ? newest : null;
    const day = mode === 'play' ? 0.16 * smooth(NIGHT * 0.6, NIGHT, night)
      : mode === 'title' ? 0.05 : 0.16 * smooth(NIGHT * 0.6, NIGHT, night) + (1 - 0.16) * smooth(0, DAWN, dawnAt);
    const flying = mode === 'fly';
    const ground = flying ? height(bug.x, bug.z) : 0;
    const pillars: Frame['pillars'] = [];
    let perch = 2;
    if (flying && wide < 0.5) {
      // both pillars on one scale; the taller one is brighter
      const r = offer ? offer.ratio : 0;
      const unit = 5.5 / Math.max(1, Math.min(r, 40));
      const grow = offer ? smooth(0, 0.5, trying) : 0;
      const [hx, hz] = offer ? bug.from : [bug.x, bug.z];
      const here = offer ? 5.5 + (unit - 5.5) * grow : 5.5;
      pillars.push({ x: hx, y: height(hx, hz), z: hz, tall: Math.max(0.3, here), next: false });
      perch = here;
      if (offer) {
        const tall = Math.max(0.15, Math.min(5.5, unit * r)) * grow;
        pillars.push({ x: offer.x, y: Math.max(-0.9, height(offer.x, offer.z)), z: offer.z, tall, next: true });
        if (went) perch = here + (tall - here) * smooth(0, 0.8, trying - (r >= 1 ? 0.9 : 2.1));
      }
    }
    const [here, next] = [pillars.find((p) => !p.next), pillars.find((p) => p.next)];
    const tags = flying && !intro && rushing === 0;
    const across = next && here && next.x < here.x ? -1 : 1;
    tag('here', tags && !!here, here?.x ?? 0, here?.z ?? 0, here?.tall ?? 0, -across);
    tag('next', tags && !!next && trying > 0.3, next?.x ?? 0, next?.z ?? 0, next?.tall ?? 0, across);
    const float = still.matches ? 0 : Math.sin(time * 3) * 0.12;
    const spot: Vec3 = [bug.x, ground + perch + 0.7 + float, bug.z];
    gfx.render({
      time, day: flying ? 0.6 * lit : Math.min(1, day), cam, look,
      dark: flying ? 1 - lit : 0, pillars,
      bug: flying ? { x: spot[0], y: spot[1], z: spot[2], turn: bug.turn } : null,
      focus: flying ? spot : [x, y + 1, z], seeThrough: mode === 'play' || (flying && wide < 0.5),
      walker: mode === 'title' || flying ? null : { x, y: y + bob, z, turn, lean: pace * 0.12 },
      lantern: flying ? spot : lantern, cats: flying ? [] : list,
      catLight: newborn ? [newborn.x, height(newborn.x, newborn.z) + 1, newborn.z] : null,
      clue: clue && clue.age >= 0 ? clue : null,
      flies: fly,
      flyFade: mode === 'over' ? 0 : mode === 'dawn' ? 1 - smooth(0, DAWN * 0.5, dawnAt) : 1,
      glow: flying ? 2.2 + 5 * wide : mode === 'title' ? 0.35 : mode === 'play' ? (pause > 0 ? 0.3 : 1) : 0.6 * (1 - smooth(0, 2, dawnAt)),
    });
    // a word on the screen where the answer came from, or at the edge to turn towards
    const label = $('meow');
    const on = mode === 'play' && !!clue && clue.age >= 0 && clue.age < 3.2;
    label.hidden = !on;
    if (on) {
      const off = Math.atan2(Math.sin(clue!.bearing - yaw), Math.cos(clue!.bearing - yaw)); // left is positive
      const wide = Math.atan(gfx.tanX) * 0.85;
      const side = Math.abs(off) < wide ? '' : off > 0 ? 'left' : 'right';
      const at = side ? (off > 0 ? -1 : 1) : -Math.tan(off) / gfx.tanX;
      label.dataset.side = side;
      label.style.left = `${50 + at * 50}%`;
      label.style.opacity = String(1 - smooth(2.4, 3.2, clue!.age));
    }
    // the lot: a marker sweeps and stops at a random number; inside the coloured part means go
    const draw = flying && !!offer && offer.ratio > 0 && offer.ratio < 1;
    $('lot').hidden = !draw;
    if (draw) {
      $('lot-go').style.width = `${offer!.ratio * 100}%`;
      const t = still.matches ? 1 : Math.min(1, Math.max(0, trying - 0.5) / 1.5);
      // back and forth, slowing down until it stops exactly on the random number
      const way = luck + 4 * (1 - t) ** 3;
      $('lot-mark').style.left = `${(way % 2 > 1 ? 2 - (way % 2) : way % 2) * 100}%`;
    }
    $('sun').style.transform = `scaleX(${Math.min(1, night / NIGHT)})`;
    $<HTMLButtonElement>('call').style.setProperty('--ready', String(1 - wait / WAIT));
  }

  // --- input
  const keys = new Set<string>();
  const MOVE: Record<string, [number, number]> = {
    ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
  };
  let drag: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  function stick(): [number, number] {
    let [ix, iy] = [0, 0];
    for (const k of keys) {
      ix += MOVE[k][0];
      iy += MOVE[k][1];
    }
    if (drag) [ix, iy] = [ix + drag.dx, iy + drag.dy];
    const l = Math.hypot(ix, iy);
    return l > 1 ? [ix / l, iy / l] : [ix, iy];
  }
  root.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (mode === 'fly' && intro) return;
    if (mode === 'fly' && e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (!e.repeat) tryOne();
      return;
    }
    if (mode !== 'play') return;
    if (MOVE[e.code]) {
      keys.add(e.code);
      e.preventDefault();
    } else if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (!e.repeat) call();
    }
  });
  root.addEventListener('keyup', (e) => keys.delete(e.code));
  root.addEventListener('focusout', () => keys.clear());
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'play' || drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const reach = 55;
    const [dx, dy] = [(e.clientX - drag.x) / reach, (drag.y - e.clientY) / reach];
    const l = Math.max(1, Math.hypot(dx, dy));
    [drag.dx, drag.dy] = [dx / l, dy / l];
  });
  const drop = (e: PointerEvent) => {
    if (drag?.id === e.pointerId) drag = null;
  };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  const showSound = () => {
    $('sound').textContent = sound.on ? 'Sound on' : 'Sound off';
    $('sound').setAttribute('aria-pressed', String(sound.on));
  };
  $('play').addEventListener('click', () => begin(true));
  $('play-silent').addEventListener('click', () => begin(false));
  root.querySelectorAll('[data-again]').forEach((el) => el.addEventListener('click', () => {
    root.scrollIntoView({ block: 'start' });
    begin(sound.on);
  }));
  root.querySelectorAll('[data-become]').forEach((el) => el.addEventListener('click', becomeFirefly));
  for (const [name, action] of [['go', closeIntro], ['try', tryOne], ['many', flyMany], ['light', lightUp], ['fly-on', flyOn]] as const) {
    $(name).addEventListener('click', () => {
      action();
      canvas.focus({ preventScroll: true });
    });
  }
  $('call').addEventListener('click', () => {
    call();
    canvas.focus({ preventScroll: true });
  });
  $('sound').addEventListener('click', () => {
    sound.set(!sound.on);
    showSound();
    canvas.focus({ preventScroll: true });
  });
  const stage = $('stage');
  if (!stage.requestFullscreen) $('full').hidden = true;
  $('full').addEventListener('click', () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.requestFullscreen();
    canvas.focus({ preventScroll: true });
  });

  // --- loop: runs only while the picture is on screen
  let visible = false;
  let frame = 0;
  let last = 0;
  let slow = 0;
  let count = 0;
  function tick(dt: number) {
    if (mode !== 'over') overSince = time;
    advance(dt);
    camera(1 - Math.exp(-dt * 5));
    paint();
  }
  function loop(now: number) {
    frame = 0;
    const gap = last ? now - last : 16;
    last = now;
    tick(Math.min(0.05, gap / 1000));
    // too slow for this machine: draw fewer pixels
    if (gap < 200) {
      slow += gap;
      if (++count === 45) {
        if (slow / count > 23 && gfx.scale > 0.55) gfx.scale *= 0.82;
        slow = count = 0;
      }
    }
    start();
  }
  function start() {
    const run = visible && !document.hidden && !(still.matches && (mode === 'title' || mode === 'over'));
    sound.pause(!visible || document.hidden);
    if (run && !frame) frame = requestAnimationFrame(loop);
    if (!run) {
      last = 0;
      if (visible) paint();
    }
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    start();
  }).observe(canvas);
  document.addEventListener('visibilitychange', start);
  new ResizeObserver(() => {
    if (!frame) start();
  }).observe(canvas);

  belief.hide(0, 0);
  belief.scatter();
  for (let i = 0; i < FLIES; i++) {
    goal[i * 2] = from[i * 2] = belief.fx[i];
    goal[i * 2 + 1] = from[i * 2 + 1] = belief.fz[i];
    clock[i] = -Math.random() * 4;
  }
  believe();
  shown.set(wanted);
  root.dataset.mode = 'title';
  score();
  tick(0.016);

  if (import.meta.env.DEV) {
    Object.assign(root, {
      dev: {
        tick, call, gfx, belief, keys,
        get state() { return { mode, x, z, yaw, night, cats: cats.length, calls, moved, time, wait, pause }; },
        get chain() { return chain; },
        put(nx: number, nz: number, ny: number) { [x, z, yaw, turn] = [nx, nz, ny, ny]; camera(1); },
        skip(to: number) { night = to; },
      },
    });
  }
}
