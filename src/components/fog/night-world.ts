/**
 * The island behind the 3D game on /fog/, and everything the fireflies know about it. No DOM, no WebGL.
 * The belief is a grid of probabilities (Bayes' rule). Each firefly is a Metropolis walker on that grid (MCMC).
 */
export const HALF = 60; // the belief grid covers −60…60 m in x and z
export const N = 80;
export const CELL = (2 * HALF) / N;
export const EDGE = 52; // how far from the middle anyone can walk
export const SEE = 4.5; // a cat this close is found
export const FLIES = 420;
const BEARING_SD = 0.36; // radians: how badly you can tell where a meow came from
const DIST_SD = 0.5; // how badly you can tell how far, on a log scale

export type Random = () => number;
export function seeded(seed: number): Random {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (rand: Random) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(0, 1, x - ix);
  const fy = smooth(0, 1, y - iy);
  const a = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * fx;
  const b = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * fx;
  return a + (b - a) * fy;
}

export interface House { x: number; z: number; turn: number; y: number }
function rawHeight(x: number, z: number) {
  const r = Math.hypot(x, z);
  const land = 1 + 7.5 * noise(x * 0.035 + 9.2, z * 0.035 + 3.1) + 2 * noise(x * 0.09, z * 0.09 + 40);
  const shore = smooth(48, 68, r);
  return land * (1 - shore) - 4 * shore;
}
export const HOUSES: House[] = [
  { x: -26, z: -20, turn: 0.6 }, { x: 22, z: -30, turn: -0.4 }, { x: 35, z: 12, turn: -1.7 },
  { x: -6, z: 32, turn: 3.0 }, { x: -38, z: 14, turn: 1.7 },
].map((h) => ({ ...h, y: rawHeight(h.x, h.z) }));

/** Ground height, levelled around each house. */
export function height(x: number, z: number) {
  let y = rawHeight(x, z);
  for (const h of HOUSES) {
    const d = Math.hypot(x - h.x, z - h.z);
    if (d < 11) y += (h.y - y) * (1 - smooth(4.5, 11, d));
  }
  return y;
}

export interface Plant { x: number; z: number; size: number; kind: 'pine' | 'round' | 'rock'; turn: number }
export const PLANTS: Plant[] = (() => {
  const rand = seeded(11);
  const out: Plant[] = [];
  for (let tries = 0; tries < 6000 && out.length < 230; tries++) {
    const x = (rand() * 2 - 1) * 55;
    const z = (rand() * 2 - 1) * 55;
    if (Math.hypot(x, z) > 54 || Math.hypot(x, z) < 7) continue;
    if (noise(x * 0.07 + 50, z * 0.07) < 0.3 + rand() * 0.45) continue; // clumps and clearings
    if (HOUSES.some((h) => Math.hypot(h.x - x, h.z - z) < 7.5)) continue;
    if (out.some((p) => Math.hypot(p.x - x, p.z - z) < 3.1)) continue;
    const u = rand();
    out.push({ x, z, size: 0.75 + rand() * 0.6, kind: u < 0.62 ? 'pine' : u < 0.86 ? 'round' : 'rock', turn: rand() * 6.3 });
  }
  return out;
})();

export const SOLID = [
  ...HOUSES.map((h) => ({ x: h.x, z: h.z, r: 3.5 })),
  ...PLANTS.map((p) => ({ x: p.x, z: p.z, r: p.kind === 'rock' ? 0.9 * p.size : 0.45 })),
];

export const cellOf = (x: number, z: number) => {
  const i = Math.floor((x + HALF) / CELL);
  const j = Math.floor((z + HALF) / CELL);
  return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
};
export const centre = (k: number) => [((k % N) + 0.5) * CELL - HALF, (Math.floor(k / N) + 0.5) * CELL - HALF] as const;

function normalise(p: Float64Array) {
  let sum = 0;
  for (const v of p) sum += v;
  if (sum > 0) for (let k = 0; k < p.length; k++) p[k] /= sum;
  return p;
}

/** Before any meow: cats like to stay near houses, but they could be anywhere they can sit. */
const HABIT = (() => {
  const p = new Float64Array(N * N);
  for (let k = 0; k < p.length; k++) {
    const [x, z] = centre(k);
    if (Math.hypot(x, z) > EDGE - 1 || SOLID.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 0.5)) continue;
    p[k] = 0.25;
    for (const h of HOUSES) p[k] += 2.4 * Math.exp(-((h.x - x) ** 2 + (h.z - z) ** 2) / (2 * 8 * 8));
  }
  return normalise(p);
})();

export interface Clue { x: number; z: number; bearing: number; dist: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What you hear when a cat at (cx, cz) answers someone at (x, z): a rough direction and a rough distance. */
export function answer(cx: number, cz: number, x: number, z: number, rand: Random): Clue {
  return {
    x, z,
    bearing: wrap(Math.atan2(cx - x, cz - z) + gauss(rand) * BEARING_SD),
    dist: Math.max(1, Math.hypot(cx - x, cz - z)) * Math.exp(gauss(rand) * DIST_SD),
  };
}

/** How well a cat at (px, pz) would explain that answer. Peaks at 1. The fog shader draws the same formula. */
export function fits(clue: Clue, px: number, pz: number) {
  const off = wrap(Math.atan2(px - clue.x, pz - clue.z) - clue.bearing) / BEARING_SD;
  const far = Math.log(clue.dist / Math.max(1, Math.hypot(px - clue.x, pz - clue.z))) / DIST_SD;
  return Math.exp(-0.5 * (off * off + far * far));
}
export const CLUE_SD = [BEARING_SD, DIST_SD] as const;

export class Belief {
  p = new Float64Array(N * N);
  cat = { x: 0, z: 0 };
  // the chains (where each firefly's guess is right now)
  fx = new Float32Array(FLIES);
  fz = new Float32Array(FLIES);
  rand: Random;

  constructor(rand: Random = Math.random) {
    this.rand = rand;
  }

  /** A new cat hides somewhere the habits suggest, though never right next to the player. */
  hide(x: number, z: number) {
    this.p = normalise(HABIT.map((v, k) => {
      const [cx, cz] = centre(k);
      return Math.hypot(cx - x, cz - z) < 18 ? 0 : v;
    }));
    const [cx, cz] = this.sample();
    this.cat = { x: cx, z: cz };
  }

  private sample() {
    let u = this.rand();
    let k = 0;
    for (; k < this.p.length - 1; k++) {
      u -= this.p[k];
      if (u < 0) break;
    }
    return centre(k);
  }

  /** Independent draws, for a clean start. */
  scatter() {
    for (let i = 0; i < FLIES; i++) [this.fx[i], this.fz[i]] = this.sample();
  }

  /** Bayes' rule, cell by cell: what you thought × how well it fits the answer. */
  hear(clue: Clue) {
    for (let k = 0; k < this.p.length; k++) {
      if (this.p[k] === 0) continue;
      const [x, z] = centre(k);
      this.p[k] *= fits(clue, x, z);
    }
    normalise(this.p);
  }

  /** Seeing no cat here is a clue as well. Returns how much belief had to move. */
  look(x: number, z: number) {
    let gone = 0;
    const reach = Math.ceil(SEE / CELL);
    const i0 = Math.floor((x + HALF) / CELL);
    const j0 = Math.floor((z + HALF) / CELL);
    for (let j = j0 - reach; j <= j0 + reach; j++) {
      for (let i = i0 - reach; i <= i0 + reach; i++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const k = j * N + i;
        const [cx, cz] = centre(k);
        if (this.p[k] > 0 && Math.hypot(cx - x, cz - z) < SEE - 0.05) {
          gone += this.p[k];
          this.p[k] = 0;
        }
      }
    }
    if (gone > 0) normalise(this.p);
    return gone;
  }

  /** One Metropolis step for every firefly: better spots always, worse spots sometimes. */
  wander() {
    const { rand, p, fx, fz } = this;
    for (let i = 0; i < FLIES; i++) {
      const reach = rand() < 0.2 ? 30 : 5; // mostly short hops, now and then a long flight
      const x = fx[i] + gauss(rand) * reach;
      const z = fz[i] + gauss(rand) * reach;
      const to = cellOf(x, z);
      if (to < 0) continue;
      const from = cellOf(fx[i], fz[i]);
      if (rand() * p[from] <= p[to]) {
        fx[i] = x;
        fz[i] = z;
      }
    }
  }
}

/** Keeps a walker on the island and out of trees and walls. */
export function collide(x: number, z: number) {
  for (const s of SOLID) {
    const d = Math.hypot(x - s.x, z - s.z);
    const min = s.r + 0.4;
    if (d < min && d > 0) {
      x = s.x + ((x - s.x) / d) * min;
      z = s.z + ((z - s.z) / d) * min;
    }
  }
  const r = Math.hypot(x, z);
  return r > EDGE ? [(x / r) * EDGE, (z / r) * EDGE] : [x, z];
}
