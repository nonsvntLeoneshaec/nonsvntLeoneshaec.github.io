/** One firefly, one Metropolis chain. It never sees the map, only two spots at a time. No DOM here. */
import { CELL, HALF, N, cellOf, centre, type Random } from './night-world';

const REACH = 9; // metres: how far away the next spot usually is
const BLOCK = 4; // cells: the size at which a trail and a map are compared (6 m)

const gauss = (rand: Random) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

export interface Offer { x: number; z: number; ratio: number }

export class Chain {
  x = 0;
  z = 0;
  steps = 0;
  visits = new Float64Array(N * N);
  private p: Float64Array;
  private rand: Random;

  /** Starts in a dim corner of the map `p`, so the first moves have somewhere to go. */
  constructor(p: Float64Array, rand: Random = Math.random) {
    this.p = p;
    this.rand = rand;
    const top = Math.max(...p);
    const dim = [...p.keys()].filter((k) => p[k] > top * 0.03 && p[k] < top * 0.12);
    const from = dim.length ? dim[Math.floor(rand() * dim.length)] : p.indexOf(top);
    [this.x, this.z] = centre(from);
    this.stay();
  }

  /** How bright this spot is, from 0 to 1. Only used for sound. */
  level() {
    return this.p[cellOf(this.x, this.z)] / Math.max(...this.p);
  }

  offer(): Offer {
    const x = this.x + gauss(this.rand) * REACH;
    const z = this.z + gauss(this.rand) * REACH;
    const k = cellOf(x, z);
    return { x, z, ratio: k < 0 ? 0 : this.p[k] / this.p[cellOf(this.x, this.z)] };
  }

  /** The whole rule: brighter always, darker in proportion. `luck` is a random number from 0 to 1. */
  settle(o: Offer, luck: number) {
    const go = luck < o.ratio;
    if (go) [this.x, this.z] = [o.x, o.z];
    this.steps += 1;
    this.stay();
    return go;
  }

  hop() {
    return this.settle(this.offer(), this.rand());
  }

  private stay() {
    this.visits[cellOf(this.x, this.z)] += 1;
  }
}

/** Adds up a map in 6 m blocks, scaled to a total of 1. */
export function blocks(v: Float64Array) {
  const n = N / BLOCK;
  const out = new Float64Array(n * n);
  let sum = 0;
  v.forEach((value, k) => {
    out[Math.floor(Math.floor(k / N) / BLOCK) * n + Math.floor((k % N) / BLOCK)] += value;
    sum += value;
  });
  return out.map((value) => value / sum);
}
export const BLOCKS = N / BLOCK;
export const BLOCK_SIZE = BLOCK * CELL;
export const blockCentre = (k: number) =>
  [((k % BLOCKS) + 0.5) * BLOCK_SIZE - HALF, (Math.floor(k / BLOCKS) + 0.5) * BLOCK_SIZE - HALF] as const;

/** 1 when two maps are the same, 0 when they share nothing. */
export function match(a: Float64Array, b: Float64Array) {
  const [p, q] = [blocks(a), blocks(b)];
  return p.reduce((sum, v, k) => sum + Math.min(v, q[k]), 0);
}
