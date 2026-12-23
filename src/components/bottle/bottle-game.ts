/** Runs /bottle/: write, throw, guess, drift, find. Nothing is sent or stored; see letter.ts for the link. */
import { BottleSound } from './bottle-sound';
import { MAX_DAYS, drift, km, launch, seeded, shore, travelled, type Spot, type Trip } from './drift';
import { MAX_NAME, MAX_TEXT, clip, seal, tune, unseal, type Letter } from './letter';
import { SeaMap, type Swarm } from './sea-map';
import { drawShore, readPalette, type Palette } from './shore-view';

type Mode = 'shore' | 'beach' | 'guess' | 'sail' | 'landed' | 'many';
const EVERY = 4; // days between points of a drawn path
const FLEET = 1000;
const FLEET_EVERY = 15;
const FLEET_SECONDS = 11;

/** Two drifts that really happened. Sources are listed on the page. */
const HISTORY = {
  ducks: { from: { lon: 178.1, lat: 44.7 }, colors: [2, 1, 3, 0], home: { lon: -135.3, lat: 57 }, reach: 1500 },
  paula: { from: { lon: 105.4, lat: -32.8 }, colors: [3], home: { lon: 115.2, lat: -30.8 }, reach: 500 },
} as const;
type Story = keyof typeof HISTORY;

const plural = (n: number, word: string) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;
const span = (days: number) => {
  const y = Math.floor(days / 365);
  const d = days - y * 365;
  return y ? `${plural(y, 'year')}${d ? ` and ${plural(d, 'day')}` : ''}` : plural(days, 'day');
};
const longDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function setupBottle(root: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
  const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)];
  const canvas = $<HTMLCanvasElement>('view');
  const ctx = canvas.getContext('2d')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const sound = new BottleSound();
  const map = new SeaMap();
  let colors: Palette = readPalette();

  let mode: Mode = 'shore';
  let time = 0;
  let mapIn = 0; // 0: beach, 1: map
  let found: Letter | null = null; // the bottle in the address bar
  let glass = 1;
  let stops: Spot[] = []; // earlier beaches, when writing back
  let answering = false; // the beach is fixed: it is where the last bottle landed

  // the bottle in hand
  let seed = 0;
  let from: { beach: Spot; water: Spot } | null = null;
  let trip: Trip | null = null;
  let path: Spot[] = [];
  let misses: { day: number; at: Spot }[] = [];
  let guess: Spot | null = null;
  let radius = 1500;
  let day = 0;
  let pace = 40; // days per second
  let replay = false; // watching the journey of a bottle that was found
  let link = '';

  let swarm: Swarm | null = null;
  let trips: Trip[] = [];
  let story: Story | null = null;
  let loading = 0;

  // --- panels: one at a time
  function show(name: string | null) {
    for (const el of all('erase')) el.textContent = 'Erase this letter';
    for (const el of all('panel')) el.hidden = el.dataset.panel !== name;
    root.dataset.open = name ?? '';
    if (name) (root.querySelector<HTMLElement>(`[data-panel="${name}"] [data-first]`) ?? canvas).focus({ preventScroll: true });
  }
  const say = (text: string) => ($('caption').textContent = text);
  function setMode(m: Mode) {
    mode = m;
    root.dataset.mode = m;
    wake();
  }

  function toShore() {
    swarm = null;
    story = null;
    guess = null;
    trip = null;
    answering = false;
    stops = [];
    say('');
    $('gone').hidden = true;
    setMode('shore');
    show(null);
    arrive();
  }

  // --- writing
  const text = $<HTMLTextAreaElement>('text');
  const name = $<HTMLInputElement>('name');
  const until = $<HTMLInputElement>('until');
  function write() {
    show('write');
    count();
  }
  function count() {
    if ([...text.value].length > MAX_TEXT) text.value = clip(text.value, MAX_TEXT);
    $('left').textContent = `${MAX_TEXT - [...text.value].length} left`;
    $<HTMLButtonElement>('cork').disabled = !text.value.trim();
  }
  function paint(n: number) {
    glass = n;
    root.style.setProperty('--glass', `var(--hero-${n})`);
  }

  function cork() {
    if (!text.value.trim()) return;
    sound.cork();
    show(null);
    seed = crypto.getRandomValues(new Uint32Array(1))[0];
    guess = null;
    trip = null;
    if (answering && from) {
      map.lon = from.beach.lon;
      askGuess();
      return;
    }
    from = null;
    map.lon = 160;
    say('Which beach do you throw it from? Tap the map.');
    show('beach');
    setMode('beach');
  }

  function choose(p: Spot) {
    from = launch(p);
    sound.mark();
    askGuess();
  }

  function askGuess() {
    say(`From ${shore(from!.beach)}. Where will it wash up? Tap your guess.`);
    show('guess');
    $<HTMLButtonElement>('throw').textContent = 'Throw it without guessing';
    $('sure').hidden = true;
    setMode('guess');
  }

  function aim(p: Spot) {
    guess = p;
    sound.mark();
    $('sure').hidden = false;
    $<HTMLButtonElement>('throw').textContent = 'Throw it';
    size();
  }
  function size() {
    radius = Number($<HTMLInputElement>('radius').value);
    say(`Within ${radius.toLocaleString('en')} km of here? The surer you are, the smaller the circle.`);
    wake();
  }

  // --- one bottle
  function cast(isReplay = false) {
    replay = isReplay;
    path = [];
    misses = [];
    trip = drift(from!.water, seeded(seed), path, EVERY, misses);
    day = 0;
    pace = Math.max(24, Math.min(330, trip.days / 9));
    swarm = null;
    show('sail');
    setMode('sail');
    sound.splash();
    say(replay ? `Thrown in from ${shore(from!.beach)}.` : 'Off it goes.');
    if (still.matches) day = trip.days;
  }

  function sailing(dt: number) {
    const before = day;
    day = Math.min(trip!.days, day + dt * pace);
    const near = misses.find((m) => m.day > before && m.day <= day);
    if (near) {
      say(`It almost landed: ${shore(near.at)}.`);
      sound.mark(0.3);
    } else if (Math.floor(before / 365) !== Math.floor(day / 365) && day < trip!.days) say(`${span(Math.floor(day / 365) * 365)} at sea.`);
    if (day >= trip!.days) landed();
  }

  function landed() {
    const t = trip!;
    const place = shore(t.end);
    say('');
    $('where').textContent = t.ashore ? `It washed up: ${place}.` : `Ten years later it is still out there, at ${place}.`;
    const length = Math.round(travelled(path.filter((_, i) => i % 3 === 0 || i === path.length - 1)) / 100) * 100;
    $('trip').textContent = `${span(t.days)} at sea, about ${length.toLocaleString('en')} km.`;
    if (guess && !replay) {
      const off = km(guess, t.end);
      $('verdict').textContent = off <= radius
        ? `Inside your circle! ${Math.round(off).toLocaleString('en')} km from the middle.`
        : `Outside your circle: ${Math.round(off / 10) * 10 >= 1000 ? (Math.round(off / 100) * 100).toLocaleString('en') : Math.round(off)} km from the middle.`;
    } else $('verdict').textContent = '';
    for (const el of all('mine')) el.hidden = replay;
    for (const el of all('theirs')) el.hidden = !replay;
    if (!replay) {
      const letter: Letter = { text: text.value.trim(), from: name.value.trim(), glass, seed, start: from!.beach, until: until.value, stops };
      link = `${location.origin}${location.pathname}#${seal(letter)}`;
      $<HTMLInputElement>('link').value = link;
      $('copy').textContent = 'Copy the link';
    }
    if (t.ashore) sound.ashore();
    else sound.mark();
    show('landed');
    setMode('landed');
  }

  async function copy() {
    const box = $<HTMLInputElement>('link');
    try {
      await navigator.clipboard.writeText(link);
      $('copy').textContent = 'Copied. Send it to someone.';
    } catch {
      box.focus();
      box.select();
      $('copy').textContent = 'Select the link and copy it';
    }
  }

  // --- a thousand bottles
  function many(water: Spot, what: Story | null) {
    story = what;
    trips = [];
    const stride = Math.ceil(MAX_DAYS / FLEET_EVERY) + 2;
    swarm = { x: new Float32Array(FLEET * stride * 2), end: new Float32Array(FLEET * 2), stride, count: 0, days: new Uint16Array(FLEET), ashore: new Uint8Array(FLEET), every: FLEET_EVERY };
    day = 0;
    show('sail');
    setMode('many');
    say(what === 'ducks' ? '1,000 of the 28,800 toys, from the spot where they fell in.' : what === 'paula' ? '1,000 copies of the bottle, from the same spot.' : '1,000 bottles from the same beach.');
    sound.splash();
    const base = (seed ^ 0x9e3779b9) >>> 0;
    const run = ++loading;
    const batch = () => { // in slices, so that slow phones keep drawing
      if (run !== loading || !swarm) return;
      for (let k = 0; k < 50 && swarm.count < FLEET; k++) {
        const n = swarm.count;
        const line: Spot[] = [];
        const t = drift(water, seeded(base + n * 7919), line, FLEET_EVERY);
        for (let i = 0; i < stride; i++) {
          const p = line[Math.min(i, line.length - 1)];
          swarm.x[(n * stride + i) * 2] = p.lon;
          swarm.x[(n * stride + i) * 2 + 1] = p.lat;
        }
        swarm.end[n * 2] = t.end.lon;
        swarm.end[n * 2 + 1] = t.end.lat;
        swarm.days[n] = t.days;
        swarm.ashore[n] = t.ashore ? 1 : 0;
        trips.push(t);
        swarm.count += 1;
      }
      if (swarm.count < FLEET) setTimeout(batch, 0);
      else if (still.matches) {
        day = MAX_DAYS;
        wake();
      }
    };
    batch();
  }

  /** Slow at first, when most of them land, then faster. */
  function drifting(dt: number) {
    if (swarm!.count < FLEET) return;
    const f = Math.sqrt(day / MAX_DAYS) + dt / FLEET_SECONDS;
    day = Math.min(MAX_DAYS, f * f * MAX_DAYS);
    if (day >= MAX_DAYS) counted();
  }

  function counted() {
    const home = trips.filter((t) => t.ashore);
    const places = new Map<string, number>();
    for (const t of home) places.set(shore(t.end), (places.get(shore(t.end)) ?? 0) + 1);
    const top = [...places].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const middle = home.map((t) => t.days).sort((a, b) => a - b)[home.length >> 1] ?? 0;
    const lost = FLEET - home.length;
    const pc = (n: number) => (n > 0 && n < FLEET / 200 ? 'under 1' : String(Math.round((n / FLEET) * 100)));
    say('');
    const list = $('places');
    list.replaceChildren(...top.map(([place, n]) => {
      const li = document.createElement('li');
      const b = document.createElement('b');
      b.textContent = `${pc(n)}%`;
      li.append(b, ` ${place}`);
      return li;
    }));
    const rest = `${pc(lost)}% were still at sea after ten years.`;
    if (story) {
      const { home: goal, reach } = HISTORY[story];
      const hit = trips.filter((t) => t.ashore && km(t.end, goal) <= reach).length;
      $('sum').textContent = story === 'ducks'
        ? `Half of those that landed did so within ${span(middle)}.`
        : `${pc(hit)}% came ashore within 500 km of where the real one was found.`;
      $('moral').textContent = story === 'ducks'
        ? `The real ones began washing up near Sitka, Alaska, within the year. ${rest}`
        : 'The real one may have landed early too, and then lain in the sand for more than a century.';
    } else {
      $('sum').textContent = `Every one took its own way. Together they have a shape. ${rest}`;
      const caught = guess ? trips.filter((t) => t.ashore && km(t.end, guess!) <= radius).length : 0;
      $('moral').textContent = guess ? `Your circle caught ${pc(caught)}% of them. That is how sure you could have been.` : 'Guess first next time, and see how much of the shape your circle catches.';
    }
    for (const el of all('own')) el.hidden = story !== null;
    sound.ashore();
    show('many');
    setMode('landed');
  }

  // --- a bottle that arrives with the link
  function arrive() {
    found = unseal(location.hash);
    root.dataset.found = found ? 'yes' : '';
    $('broken').hidden = !(location.hash.startsWith('#v') && !found);
    if (!found) {
      paint(glass);
      return;
    }
    paint(found.glass);
    text.value = '';
    count();
    const wait = found.until ? Math.ceil((new Date(`${found.until}T00:00:00`).getTime() - Date.now()) / 86400000) : 0;
    $('sealed').hidden = wait <= 0;
    $<HTMLButtonElement>('uncork').hidden = wait > 0;
    $('sealed').textContent = wait > 0 ? `The label says: do not open until ${longDate(found.until)}. ${plural(wait, 'day')} to go.` : '';
  }

  function uncork() {
    const l = found!;
    sound.cork();
    from = launch(l.start);
    seed = l.seed;
    path = [];
    trip = drift(from.water, seeded(seed), path, EVERY);
    $('message').textContent = l.text;
    $('signed').textContent = l.from ? `— ${l.from}` : '';
    const legs = l.stops.map(shore);
    $('origin').textContent = `${legs.length ? `This bottle has been passed on ${legs.length === 1 ? 'once' : plural(legs.length, 'time')}: ${legs.join(' → ')} → ${shore(from.beach)}. Last` : 'It'} was thrown in from ${shore(from.beach)} and ${trip.ashore ? `washed up here, ${shore(trip.end)}, after ${span(trip.days)} at sea` : `fished out of the sea at ${shore(trip.end)} after ten years`}.`.replace('Last was', 'It was last');
    show('letter');
  }

  function answer() {
    const l = found!;
    stops = [...l.stops, from!.beach];
    from = launch(trip!.end);
    guess = null;
    answering = true;
    text.value = '';
    name.value = '';
    until.value = '';
    write();
  }

  // --- the picture
  let raf = 0;
  let last = 0;
  let visible = true;
  let idle = 0;
  function fit() {
    const box = canvas.getBoundingClientRect();
    if (!box.width) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    map.resize(box.width, box.height, dpr, colors);
    paintAll(0);
  }

  function paintAll(dt: number) {
    const { w, h } = map;
    if (!w) return;
    if (mapIn < 1) drawShore(ctx, w, h, still.matches ? 3 : time, colors);
    if (mapIn > 0) {
      // the map comes in like a tide, from the bottom up
      ctx.save();
      if (mapIn < 1) {
        const y = h * (1 - smooth(0, 1, mapIn));
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 12) ctx.lineTo(x, y + Math.sin(x * 0.02 + time * 2) * 8);
        ctx.lineTo(w, h);
        ctx.clip();
      }
      map.draw(ctx, still.matches ? 0 : dt, colors);
      const tint = colors.hero[glass - 1];
      const t = still.matches ? 1 : time;
      if (guess && !story) map.circle(ctx, guess, radius, colors.hero[2]);
      if (swarm) {
        map.swarm(ctx, swarm, day, story ? HISTORY[story].colors.map((c) => colors.hero[c]) : [tint]);
        map.rings(ctx, story ? HISTORY[story].from : from!.beach, colors.text, t, !still.matches);
      } else {
        if (from) map.rings(ctx, from.beach, colors.text, t, mode === 'guess' && !still.matches);
        if (trip && (mode === 'sail' || mode === 'landed')) {
          const at = day >= trip.days ? path.length - 1 : Math.min(path.length - 1.01, day / EVERY);
          map.path(ctx, path, at, colors.bg, 0.8, 6);
          const tip = map.path(ctx, path, at, tint);
          map.rings(ctx, tip, tint, t, !still.matches);
        }
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function step(dt: number) {
    time += dt;
    const goal = mode === 'shore' ? 0 : 1;
    mapIn = still.matches ? goal : goal ? Math.min(1, mapIn + dt * 1.4) : Math.max(0, mapIn - dt * 1.4);
    if (mode === 'sail' && mapIn === 1) sailing(dt);
    else if (mode === 'many' && mapIn === 1) drifting(dt);
    if ((mode === 'sail' || mode === 'landed') && trip && !swarm) {
      const p = path[Math.min(path.length - 1, Math.floor(day / EVERY))];
      map.follow(p, dt);
    } else if (mode === 'many' && !story && from) map.follow(from.beach, dt);
    else if (mode === 'guess' && !guess && from) map.follow(from.beach, dt, true);
    map.clear(mode === 'landed' && trip ? trip.end : mode === 'landed' && story ? HISTORY[story].home : null, still.matches ? 1 : dt);
    if (mode === 'sail' || mode === 'many') $('day').textContent = day < 1 ? 'Day 1' : day >= 365 ? span(Math.floor(day)) : `Day ${Math.ceil(day)}`;
    paintAll(dt);
  }

  function loop(now: number) {
    raf = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    step(dt);
    idle = still.matches && mode !== 'sail' && mode !== 'many' ? idle + 1 : 0;
    if (visible && !document.hidden && idle < 3) raf = requestAnimationFrame(loop);
    else last = 0;
  }
  function wake() {
    idle = 0;
    if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
  }

  // --- input
  let grip: { x: number; y: number; lon: number; moved: boolean } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (mode === 'shore') return;
    grip = { x: e.clientX, y: e.clientY, lon: map.lon, moved: false };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch { /* the pointer is already gone */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!grip) return;
    const dx = e.clientX - grip.x;
    if (Math.hypot(dx, e.clientY - grip.y) > 8) grip.moved = true;
    if (grip.moved) {
      map.lon = ((((grip.lon - dx / map.scale + 180) % 360) + 360) % 360) - 180;
      wake();
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!grip) return;
    const { moved } = grip;
    grip = null;
    if (moved) return;
    const box = canvas.getBoundingClientRect();
    const p = map.at(e.clientX - box.left, e.clientY - box.top);
    if (mode === 'beach') choose(p);
    else if (mode === 'guess') aim(p);
  });
  canvas.addEventListener('pointercancel', () => (grip = null));
  canvas.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, 3], ArrowDown: [0, -3] }[e.key];
    if (mode !== 'guess' || !move) return;
    e.preventDefault();
    const p = guess ?? from!.beach;
    aim({ lon: ((p.lon + move[0] + 540) % 360) - 180, lat: Math.max(-58, Math.min(72, p.lat + move[1])) });
  });

  const click = (key: string, action: () => void) => all(key).forEach((el) => el.addEventListener('click', action));
  click('write', write);
  click('back', toShore);
  click('cork', cork);
  click('random', () => {
    let p: Spot;
    do p = { lon: Math.random() * 360 - 180, lat: Math.random() * 105 - 50 }; while (km(p, launch(p).beach) > 900);
    choose(p);
  });
  click('throw', () => cast());
  click('skip', () => {
    if (mode === 'sail') {
      day = trip!.days;
      landed();
    } else if (swarm && swarm.count === FLEET) {
      day = MAX_DAYS;
      counted();
    }
  });
  click('copy', copy);
  click('thousand', () => many(from!.water, null));
  click('result', () => {
    swarm = null;
    landed();
  });
  click('uncork', uncork);
  click('journey', () => cast(true));
  click('reread', () => {
    setMode('shore');
    show('letter');
  });
  click('answer', answer);
  click('tune', () => {
    if (!sound.on) toggle();
    sound.play(tune(found?.text ?? ''));
  });
  click('fresh', () => {
    history.replaceState(null, '', location.pathname);
    toShore();
    write();
  });
  // clears everything this page holds; it cannot reach the visitor's chats or browser history
  for (const el of all('erase')) el.addEventListener('click', () => {
    if (el.textContent !== 'Erase for good?') {
      el.textContent = 'Erase for good?';
      return;
    }
    history.replaceState(null, '', location.pathname);
    link = '';
    text.value = name.value = until.value = '';
    count();
    $<HTMLInputElement>('link').value = '';
    for (const key of ['message', 'signed', 'origin']) $(key).textContent = '';
    toShore();
    $('gone').hidden = false;
  });
  for (const el of all('find')) el.addEventListener('click', () => {
    sound.mark();
    show(el.dataset.find!);
  });
  for (const el of all('release')) el.addEventListener('click', () => {
    const which = el.dataset.release as Story;
    seed = crypto.getRandomValues(new Uint32Array(1))[0];
    trip = null;
    guess = null;
    map.lon = which === 'ducks' ? -165 : 95;
    many(HISTORY[which].from, which);
  });
  for (const el of root.querySelectorAll<HTMLInputElement>('[data-glass]')) el.addEventListener('change', () => paint(Number(el.value)));
  text.maxLength = MAX_TEXT * 2;
  name.maxLength = MAX_NAME;
  text.addEventListener('input', count);
  $('radius').addEventListener('input', size);

  function toggle() {
    sound.set(!sound.on);
    $('sound').setAttribute('aria-pressed', String(sound.on));
    $('sound').textContent = sound.on ? 'Sound on' : 'Sound off';
  }
  click('sound', toggle);

  addEventListener('hashchange', toShore);
  scheme.addEventListener('change', () => {
    colors = readPalette();
    fit();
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
    fit();
    wake();
  }).observe(canvas);

  paint(1);
  count();
  toShore();

  if (import.meta.env.DEV) {
    Object.assign(root, { dev: { step, map, click: (x: number, y: number) => (mode === 'beach' ? choose(map.at(x, y)) : aim(map.at(x, y))), get state() { return { mode, day, trip, misses, guess, radius, link, fleet: swarm?.count ?? 0 }; } } });
  }
}
