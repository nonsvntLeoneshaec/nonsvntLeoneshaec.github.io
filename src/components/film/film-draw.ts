/**
 * "Before the Note": the picture, as a pure function of time. drawFilm(ctx, width, height, t) can be
 * called for any t in any order, which makes seeking and exporting trivial.
 *
 * One set of points plays every part. It opens as a cloud that looks like noise; the same cloud, seen
 * from the right angle, is the face at the end. In between the points become rings, a landscape of
 * notes, a collapse and a mosaic.
 *
 * Safety: no full-frame flashes; the fastest repeated change is one soft pulse per beat (1.6 Hz).
 */
import { AT, BAR, BEAT, BELLS, DURATION, HITS, HOPS, LINES, MISSING, bars, seeded } from './film-score';

const N = 960;
const TAU = Math.PI * 2;
type RGB = [number, number, number];
const BG: RGB = [15, 16, 20];
const DIM: RGB = [70, 74, 88];
const PALE: RGB = [236, 236, 233];
const BLUE: RGB = [59, 130, 246];
const ROSE: RGB = [244, 63, 94];
const GOLD: RGB = [251, 191, 36];
const MINT: RGB = [52, 211, 153];
const VIOLET: RGB = [167, 139, 250];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => {
  const c = clamp(k);
  return c * c * (3 - 2 * c);
};
const ramp = (t: number, from: number, to: number) => smooth((t - from) / (to - from));
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** What one point looks like in one formation. Mutated in place to avoid garbage. */
interface Look { x: number; y: number; s: number; c: RGB; a: number }
const look = (): Look => ({ x: 0, y: 0, s: 0, c: [0, 0, 0], a: 1 });

/** The frame: the short side spans -1…1 (roughly), the long side goes to ±hw / ±hh. */
interface Frame { t: number; hw: number; hh: number }

// ---------------------------------------------------------------- fixed facts about each point
interface Seed { fx: number; fy: number; z: number; face: RGB; big: number; delay: number; r1: number; r2: number }

const SEEDS: Seed[] = (() => {
  const rand = seeded(11);
  const list: Seed[] = [];
  for (let i = 0; i < N; i++) {
    let fx = 0;
    let fy = 0;
    let face: RGB = BLUE;
    let big = 1;
    const part = i / N;
    if (part < 0.5) {
      const a = rand() * TAU;
      const r = 0.7 + (rand() - 0.5) * 0.05;
      fx = Math.cos(a) * r;
      fy = Math.sin(a) * r;
      face = Math.sin(a * 1.5 + 1) > 0 ? BLUE : VIOLET;
    } else if (part < 0.7) {
      const side = i % 2 ? 1 : -1;
      const a = rand() * TAU;
      const r = Math.sqrt(rand());
      fx = side * 0.25 + Math.cos(a) * r * 0.065;
      fy = -0.19 + Math.sin(a) * r * 0.115;
      face = GOLD;
    } else if (part < 0.92) {
      const a = 0.16 * Math.PI + rand() * 0.68 * Math.PI;
      const r = 0.42 + (rand() - 0.5) * 0.05;
      fx = Math.cos(a) * r;
      fy = 0.01 + Math.sin(a) * r;
      face = ROSE;
    } else {
      const a = rand() * TAU;
      const r = 0.95 + rand() * 0.9;
      fx = Math.cos(a) * r;
      fy = Math.sin(a) * r * 0.7;
      face = DIM;
      big = 0.7;
    }
    list.push({ fx, fy, z: rand() * 2.6 - 1.3, face, big, delay: rand(), r1: rand(), r2: rand() });
  }
  // shuffle, so neighbours in the other formations are strangers in the face
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
})();

// ---------------------------------------------------------------- formations
/** Cloud / face: the same 3-D points; only the viewing angle decides which one you see. */
function cloud(i: number, f: Frame, o: Look) {
  const p = SEEDS[i];
  const opening = f.t < bars(AT.predict);
  const turn = 1 - smooth((f.t - bars(AT.click) - 0.6) / (bars(AT.seen) - bars(AT.click) - 0.6)) ** 0.8;
  const sway = Math.sin((f.t - bars(AT.seen)) * 0.9) * 0.07 * ramp(f.t, bars(AT.seen) + 0.4, bars(AT.seen) + 3);
  const yaw = opening ? 1.25 + f.t * 0.11 : 1.5 * turn + sway;
  const pitch = opening ? 0.9 + 0.25 * Math.sin(f.t * 0.2) : 0.85 * turn;
  const x = p.fx * Math.cos(yaw) + p.z * Math.sin(yaw);
  const depth = p.z * Math.cos(yaw) - p.fx * Math.sin(yaw);
  const y = p.fy * Math.cos(pitch) + depth * Math.sin(pitch);
  const near = depth * Math.cos(pitch) - p.fy * Math.sin(pitch);
  const persp = 1 / (1 - near * 0.12 * (opening ? 1 : turn));
  const wide = opening ? 1.15 : 1 + 0.15 * turn;
  o.x = x * persp * wide;
  o.y = y * persp * 0.98 - (opening ? 0 : 0.08 * (1 - turn));
  const known = opening ? 0 : ramp(f.t, bars(AT.seen) - 1.6, bars(AT.seen) + 0.15);
  const flicker = 0.5 + 0.5 * Math.sin(f.t * (0.8 + p.r1 * 1.6) + p.r2 * TAU);
  o.s = (0.012 + 0.013 * p.r1 * (0.4 + flicker)) * persp * mix(1, 1.25 * p.big, known);
  const tint = opening ? 0.12 : 0.35 + 0.65 * known;
  for (let k = 0; k < 3; k++) o.c[k] = mix(mix(DIM[k], PALE[k], 0.55 * flicker), p.face[k], tint);
  o.a = clamp(0.55 + near * 0.3) * mix(1, 1.5, known);
}

const RINGS = 13;
const ringOf: { r: number; a: number }[] = (() => {
  const all: { r: number; a: number }[] = [];
  const unit = N / ((RINGS * (RINGS + 1)) / 2);
  for (let j = 1; j <= RINGS; j++) {
    const count = j === RINGS ? N - all.length : Math.round(unit * j);
    for (let k = 0; k < count && all.length < N; k++) all.push({ r: j / RINGS, a: (k / count) * TAU });
  }
  while (all.length < N) all.push({ r: 1, a: 0 });
  return all;
})();

/** Rings around a beat. Every repeat sends out a weaker wave. */
function rings(i: number, f: Frame, o: Look) {
  const { r, a } = ringOf[i];
  const reach = r * 1.25;
  let wave = 0;
  for (const b of BELLS) {
    const age = f.t - b.t;
    if (age < 0 || age > 1.8) continue;
    const off = (reach - age * 0.95) / 0.11;
    wave += b.strength * Math.exp(-off * off) * (1 - age / 1.8);
  }
  const angle = a + f.t * 0.04 * (Math.round(r * RINGS) % 2 ? 1 : -1);
  const rr = reach + wave * 0.075;
  o.x = Math.cos(angle) * rr;
  o.y = Math.sin(angle) * rr;
  o.s = 0.011 + 0.03 * wave;
  const k1 = clamp(wave * 1.5);
  for (let k = 0; k < 3; k++) o.c[k] = mix(DIM[k], mix(BLUE[k], PALE[k], clamp(wave - 0.5)), k1);
  o.a = 0.75;
}

const STEP = 0.46; // distance between two notes in the landscape
const COLS = 12;
const noteY = (n: number) => 0.42 - (HOPS[n].midi - 69) * 0.062;

/** Where the dot is, and how far along the row of notes. */
function hopper(t: number) {
  let n = 0;
  while (n < HOPS.length - 2 && HOPS[n + 1].t <= t) n++;
  const from = HOPS[n];
  const to = HOPS[n + 1];
  const k = clamp((t - from.t) / (to.t - from.t));
  const height = 0.34 * Math.sqrt((to.t - from.t) / BEAT);
  return { n, x: (n + k) * STEP, y: mix(noteY(n), noteY(n + 1), k) - height * 4 * k * (1 - k), height };
}
const GAP_T = HOPS[MISSING].t;
const camera = (t: number) => {
  // glides smoothly although the notes are unevenly spaced
  const at = (s: number) => hopper(clamp(s, HOPS[0].t, GAP_T)).x;
  let sum = 0;
  for (let k = -3; k <= 3; k++) sum += at(t + k * 0.14);
  return sum / 7 + 0.35;
};

function terrain(i: number, f: Frame, o: Look, cam: number) {
  const slot = i % COLS;
  const cell = Math.floor(i / COLS); // 80 per column: 4 wide, 20 deep
  const first = Math.floor((cam - (COLS * STEP) / 2) / STEP);
  const n = first + ((((slot - first) % COLS) + COLS) % COLS);
  const row = Math.floor(cell / 4);
  const inside = n >= 0 && n < HOPS.length;
  const top = inside ? noteY(n) : 0.75;
  const landed = inside && n < MISSING ? f.t - HOPS[n].t : -1;
  const press = landed >= 0 ? 0.07 * Math.exp(-landed * 5) * Math.cos(landed * 14) : 0;
  o.x = n * STEP - cam + ((cell % 4) - 1.5) * 0.078;
  o.y = top + 0.055 + row * 0.078 + press;
  o.s = 0.062;
  const lit = landed >= 0 ? 0.35 + 0.65 * Math.exp(-landed * 1.1) : 0;
  const hue = inside ? [BLUE, MINT, GOLD, ROSE, VIOLET][(HOPS[n].midi * 3) % 5] : DIM;
  const deep = Math.exp(-row * 0.16);
  for (let k = 0; k < 3; k++) o.c[k] = mix(mix(BG[k], VIOLET[k], 0.3), hue[k], lit);
  o.a = clamp(deep * (landed >= 0 ? 1 : 0.75));

  // the note that never comes: the ground lets go
  const lost = f.t - GAP_T;
  if (lost > 0) {
    const p = SEEDS[i];
    const go = Math.max(0, lost - p.delay * 0.35);
    o.x += (p.r1 - 0.5) * go * 0.35;
    o.y += go * go * (0.16 + 0.2 * p.r2);
    o.a *= 1 - 0.5 * clamp(go);
  }
}

/** Everything drawn into one point: the breath before the surprise. */
function core(i: number, f: Frame, o: Look) {
  const p = SEEDS[i];
  const k = clamp((f.t - bars(AT.gap + 1)) / BAR);
  const r = mix(1.5, 0.05, k ** 0.7) * Math.sqrt(p.r1);
  const a = p.r2 * TAU + f.t * (0.4 + 3 * k) + r * 2;
  o.x = Math.cos(a) * r;
  o.y = Math.sin(a) * r;
  o.s = 0.014;
  for (let c = 0; c < 3; c++) o.c[c] = mix(VIOLET[c], PALE[c], k);
  o.a = 0.85;
}

// The mosaic: a grid whose tiles are colored by a Mondrian-like division that is redrawn every two bars.
interface Block { x0: number; y0: number; x1: number; y1: number; c: RGB }
const PLANS: Block[][] = Array.from({ length: 5 }, (_, plan) => {
  const rand = seeded(100 + plan * 17);
  const colors = [BLUE, ROSE, GOLD, PALE, VIOLET, MINT, [32, 35, 45] as RGB, [32, 35, 45] as RGB, BLUE, ROSE];
  const cut = (x0: number, y0: number, x1: number, y1: number, depth: number): Block[] => {
    const w = x1 - x0;
    const h = y1 - y0;
    if (depth === 0 || (w < 0.3 && h < 0.4)) return [{ x0, y0, x1, y1, c: colors[Math.floor(rand() * colors.length)] }];
    const at = 0.3 + rand() * 0.4;
    return w * 1.6 > h
      ? [...cut(x0, y0, x0 + w * at, y1, depth - 1), ...cut(x0 + w * at, y0, x1, y1, depth - 1)]
      : [...cut(x0, y0, x1, y0 + h * at, depth - 1), ...cut(x0, y0 + h * at, x1, y1, depth - 1)];
  };
  return cut(0, 0, 1, 1, 4);
});
const blockColor = (plan: number, u: number, v: number) =>
  (PLANS[plan % PLANS.length].find((b) => u < b.x1 && v < b.y1 && u >= b.x0 && v >= b.y0) ?? PLANS[0][0]).c;
const hitSpots = (() => {
  const rand = seeded(5);
  return HITS.map((t, k) => (k === 0 ? { t, x: 0, y: 0 } : { t, x: rand() * 1.6 - 0.8, y: rand() * 1.2 - 0.6 }));
})();

function mosaic(i: number, f: Frame, o: Look) {
  const size = Math.sqrt((4 * f.hw * f.hh) / N);
  const cols = Math.max(1, Math.ceil((2 * f.hw) / size));
  const rows = Math.floor(N / cols); // the few points left over sit this one out
  const u = ((i % cols) + 0.5) / cols;
  const v = (Math.floor(i / cols) + 0.5) / rows;
  const since = f.t - bars(AT.surprise);
  const gx = (u * 2 - 1) * f.hw;
  const gy = (v * 2 - 1) * f.hh;
  const dist = Math.hypot(gx, gy);
  const out = 1 - Math.exp(-Math.max(0, since) * (3.2 - dist * 0.8));
  let dx = 0;
  let dy = 0;
  let lift = 0;
  for (const h of hitSpots) {
    const age = f.t - h.t;
    if (age < 0 || age > 1.3) continue;
    const ex = gx - h.x * f.hw;
    const ey = gy - h.y * f.hh;
    const d = Math.hypot(ex, ey) || 1;
    const off = (d - age * 2.1) / 0.24;
    const w = Math.exp(-off * off) * (1 - age / 1.3);
    dx += (ex / d) * w * 0.1;
    dy += (ey / d) * w * 0.1;
    lift += w;
  }
  o.x = (gx + dx) * out;
  o.y = (gy + dy) * out;
  const pulse = Math.exp(-((f.t / BEAT) % 1) * 3);
  o.s = Math.min((2 * f.hw) / cols, (2 * f.hh) / rows) * (0.72 + 0.1 * pulse - 0.34 * clamp(lift)) * mix(0.25, 1, out);
  // the division changes every two bars, sweeping out from the middle over about half a second
  const phase = Math.max(0, since / (2 * BAR));
  const plan = Math.floor(phase);
  const into = clamp(((phase - plan) * 2 * BAR - dist * 0.35) / 0.35);
  const now = blockColor(plan, u, v);
  const old = plan > 0 ? blockColor(plan - 1, u, v) : PALE;
  for (let k = 0; k < 3; k++) o.c[k] = mix(old[k], now[k], smooth(into));
  o.a = i < cols * rows ? 0.92 : 0;
}

// ---------------------------------------------------------------- the film
type Formation = (i: number, f: Frame, o: Look, cam: number) => void;
/** [start of the change into this formation, how long it takes, formation] */
const PARTS: [number, number, Formation][] = [
  [-10, 1, cloud],
  [bars(AT.repeat) - 1.4, 1.4, rings],
  [bars(AT.predict) - 1.5, 1.4, terrain],
  [bars(AT.gap + 1) - 0.2, 1.7, core],
  [bars(AT.surprise), 0.02, mosaic],
  [bars(AT.click) - 0.9, 2.2, cloud],
];
const A = look();
const B = look();

export function drawFilm(ctx: CanvasRenderingContext2D, width: number, height: number, time: number) {
  const t = clamp(time, 0, DURATION);
  const unit = Math.min(height / 2, (width / 2) * 1.02);
  const f: Frame = { t, hw: width / 2 / unit, hh: height / 2 / unit };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = css(BG);
  ctx.fillRect(0, 0, width, height);
  drawGlow(ctx, width, height, t);

  ctx.setTransform(unit, 0, 0, unit, width / 2, height / 2);
  let part = 0;
  while (part < PARTS.length - 1 && t >= PARTS[part + 1][0]) part++;
  const [start, length, to] = PARTS[part];
  const from = part > 0 ? PARTS[part - 1][2] : to;
  const moving = part > 0 && t < start + length * 1.5;
  const cam = camera(t);
  const fadeIn = ramp(t, 0, 1.8);
  const fadeOut = 1 - ramp(t, bars(AT.end) - 1.6, DURATION - 0.4);

  for (let i = 0; i < N; i++) {
    to(i, f, B, cam);
    if (moving) {
      const k = smooth((t - start - SEEDS[i].delay * length * 0.5) / length);
      if (k < 1) {
        from(i, f, A, cam);
        // paths bow a little, so a change reads as one swirl rather than a crossfade
        const bow = Math.sin(k * Math.PI) * 0.18;
        const ax = A.x + (B.x - A.x) * k - (B.y - A.y) * bow;
        B.y = A.y + (B.y - A.y) * k + (B.x - A.x) * bow;
        B.x = ax;
        B.s = mix(A.s, B.s, k);
        B.a = mix(A.a, B.a, k);
        for (let c = 0; c < 3; c++) B.c[c] = mix(A.c[c], B.c[c], k);
      }
    }
    if (Math.abs(B.x) > f.hw + 0.1 || Math.abs(B.y) > f.hh + 0.1) continue;
    ctx.globalAlpha = clamp(B.a) * fadeIn * fadeOut;
    ctx.fillStyle = css(B.c);
    ctx.fillRect(B.x - B.s / 2, B.y - B.s / 2, B.s, B.s);
  }
  ctx.globalAlpha = 1;
  drawDot(ctx, f, cam);
  drawWords(ctx, width, height, unit, t);
}

/** A slow wash of color behind everything; warms up as the music does. */
function drawGlow(ctx: CanvasRenderingContext2D, width: number, height: number, t: number) {
  const lights: [RGB, number, number, number][] = [
    [BLUE, 0.2 + 0.05 * Math.sin(t * 0.13), 0.25, 0.16 * ramp(t, 0, 8)],
    [VIOLET, 0.85, 0.7 + 0.08 * Math.sin(t * 0.17), 0.2 * ramp(t, bars(6), bars(12)) * (1 - ramp(t, bars(AT.gap) - 0.1, bars(AT.gap) + 0.4) + ramp(t, bars(AT.surprise), bars(21)))],
    [GOLD, 0.5, 0.5, 0.2 * ramp(t, bars(AT.seen) - 1, bars(AT.seen) + 1) * (1 - ramp(t, bars(33), DURATION))],
  ];
  const size = Math.max(width, height) * 0.75;
  for (const [c, x, y, a] of lights) {
    if (a <= 0.002) continue;
    const g = ctx.createRadialGradient(x * width, y * height, 0, x * width, y * height, size);
    g.addColorStop(0, css(c, a));
    g.addColorStop(1, css(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

/** The dot that plays the notes, and the guess that runs ahead of it. */
function drawDot(ctx: CanvasRenderingContext2D, f: Frame, cam: number) {
  const { t } = f;
  const enter = bars(AT.repeat) - 0.3;
  const leave = bars(AT.surprise);
  if (t < enter || t > leave + 0.1) return;

  if (t < HOPS[0].t) {
    // sits in the middle of the rings, beating less and less; then leaps to the first note
    let beat = 0;
    for (const b of BELLS) if (t >= b.t) beat = b.strength * Math.exp(-(t - b.t) * 5);
    const k = clamp((t - (HOPS[0].t - 0.9)) / 0.9);
    const x = mix(0, -cam, k);
    const y = mix(0, noteY(0), k * k) - 0.5 * 4 * k * (1 - k) * 0.6;
    disc(ctx, x, y - 0.045 * k, (0.045 + 0.05 * beat) * ramp(t, enter, enter + 0.4), css(PALE));
    return;
  }

  const lost = t - GAP_T;
  const guess = ramp(t, bars(AT.predict + 1), bars(AT.predict + 3));
  const here = hopper(Math.min(t, GAP_T));
  if (lost < 0) {
    // the arc it expects next, and a ring where the note should be
    for (let ahead = 0; ahead < 2; ahead++) {
      const n = here.n + ahead;
      if (n + 1 >= HOPS.length) break;
      const a = HOPS[n];
      const b = HOPS[n + 1];
      const h = 0.34 * Math.sqrt((b.t - a.t) / BEAT);
      for (let s = 1; s < 12; s++) {
        const k = s / 12;
        if (ahead === 0 && (n + k) * STEP < here.x + 0.04) continue;
        disc(ctx, (n + k) * STEP - cam, mix(noteY(n), noteY(n + 1), k) - h * 4 * k * (1 - k) - 0.045, 0.009, css(VIOLET, guess * (ahead ? 0.35 : 0.9)));
      }
      const wait = clamp((b.t - t) / (BEAT * 1.5));
      ctx.strokeStyle = css(VIOLET, guess * (1 - wait) * 0.95);
      ctx.lineWidth = 0.012;
      ctx.beginPath();
      ctx.arc((n + 1) * STEP - cam, noteY(n + 1) - 0.045, 0.06 + 0.16 * wait, 0, TAU);
      ctx.stroke();
    }
  }

  let x = here.x - cam;
  let y = here.y - 0.045;
  if (lost >= 0) {
    // no note: it falls through, slowly, and ends up alone in the middle
    y += 0.42 * (1 - Math.exp(-lost * 0.9)) + 0.04 * Math.sin(lost * 2);
    const home = ramp(t, bars(AT.gap + 1) - 0.4, bars(AT.surprise) - 0.7);
    x = mix(x, 0, home);
    y = mix(y, 0, home);
    // the expectation stays behind, unanswered
    const px = here.x - cam;
    const wait = Math.exp(-lost * 0.7);
    ctx.strokeStyle = css(VIOLET, 0.95 * wait * (1 - home));
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    ctx.arc(px, noteY(MISSING) - 0.045, 0.06 + 0.1 * (1 - wait), 0, TAU);
    ctx.stroke();
  } else {
    // a short comet tail
    for (let k = 10; k > 0; k--) {
      const past = hopper(Math.max(HOPS[0].t, t - k * 0.022));
      disc(ctx, past.x - cam, past.y - 0.045, 0.04 * (1 - k / 13), css(PALE, 0.2 * (1 - k / 11)));
    }
  }
  const thump = lost > BAR ? [0, 0.4, 2, 2.4].reduce((m, b) => {
    const age = t - bars(AT.gap + 1) - b * BEAT;
    return age >= 0 ? Math.max(m, Math.exp(-age * 7)) : m;
  }, 0) : 0;
  disc(ctx, x, y, 0.045 + 0.022 * thump, css(PALE));
}

function drawWords(ctx: CanvasRenderingContext2D, width: number, height: number, unit: number, t: number) {
  const line = LINES.find(([from, to]) => t >= bars(from) && t < bars(to));
  if (!line) return;
  const [from, to, text] = line;
  const size = Math.max(15, Math.min(unit * 0.105, width * 0.06));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // break into balanced rows when the frame is narrow
  const words = text.split(' ');
  const full = ctx.measureText(text).width;
  const count = Math.ceil(full / (width * 0.84));
  const rows: string[][] = [[]];
  for (const w of words) {
    const row = rows[rows.length - 1];
    if (rows.length < count && row.length && ctx.measureText([...row, w].join(' ')).width > (full / count) * 1.12) rows.push([w]);
    else row.push(w);
  }
  const lead = size * 1.35;
  const bottom = height - Math.max(size * 1.7, height * 0.08);
  const gone = 1 - ramp(t, bars(to) - 0.4, bars(to));

  // over the mosaic the words need a ground of their own
  const panel = ramp(t, bars(AT.surprise), bars(AT.surprise) + 0.3) * (1 - ramp(t, bars(AT.click) - 0.3, bars(AT.click) + 0.8));
  if (panel > 0) {
    const w = Math.max(...rows.map((r) => ctx.measureText(r.join(' ')).width)) + size * 1.6;
    const h = rows.length * lead + size * 0.7;
    ctx.fillStyle = css(BG, 0.94 * panel * gone * ramp(t, bars(from), bars(from) + 0.3));
    ctx.fillRect((width - w) / 2, bottom - (rows.length - 1) * lead - lead / 2 - size * 0.35, w, h);
  }
  let shown = 0;
  rows.forEach((row, r) => {
    let x = (width - ctx.measureText(row.join(' ')).width) / 2;
    const y = bottom - (rows.length - 1 - r) * lead;
    for (const w of row) {
      const k = ramp(t, bars(from) + shown * 0.13, bars(from) + shown * 0.13 + 0.45);
      ctx.fillStyle = css(PALE, k * gone);
      ctx.fillText(w, x, y + (1 - k) * size * 0.5);
      x += ctx.measureText(`${w} `).width;
      shown += 1;
    }
  });
}
