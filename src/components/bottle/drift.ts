/**
 * Where a bottle goes: carried by the currents, pushed about by eddies, now and then thrown ashore.
 * The same seed gives the same journey in every browser, so a link only has to hold the seed. For that
 * reason the step itself uses nothing but + − × ÷, and the field is rounded. No DOM here.
 */
import { CELL, COLS, CURRENTS, LAND, ROWS, SHORES } from './ocean-map';

export const MAX_DAYS = 3650;
const DAY = 86400;
const M_PER_DEG = 111320;

export type Random = () => number;
export interface Spot { lon: number; lat: number }

export function seeded(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const land = (() => {
  const raw = atob(LAND);
  const out = new Uint8Array(COLS * ROWS);
  for (let k = 0; k < out.length; k++) out[k] = (raw.charCodeAt(k >> 3) >> (7 - (k & 7))) & 1;
  return out;
})();

export const wrap = (lon: number) => (lon >= 180 ? lon - 360 : lon < -180 ? lon + 360 : lon);
const col = (lon: number) => Math.min(COLS - 1, Math.max(0, Math.floor((wrap(lon) + 180) / CELL)));
const row = (lat: number) => Math.min(ROWS - 1, Math.max(0, Math.floor((90 - lat) / CELL)));
export const isLand = (i: number, j: number) => j < 0 || j >= ROWS || land[j * COLS + ((i % COLS) + COLS) % COLS] === 1;
export const landAt = (lon: number, lat: number) => land[row(lat) * COLS + col(lon)] === 1;
export const centre = (i: number, j: number): Spot => ({ lon: i * CELL - 180 + CELL / 2, lat: 90 - CELL / 2 - j * CELL });

/** Great-circle distance in km. */
export function km(a: Spot, b: Spot) {
  const r = Math.PI / 180;
  const s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Currents plus a light wind drift, in degrees per day at the centre of each cell. */
const [EAST, NORTH] = (() => {
  const u = new Float64Array(COLS * ROWS);
  const v = new Float64Array(COLS * ROWS);
  for (const line of CURRENTS) {
    const [speed, width] = line;
    for (let j = 0; j < ROWS; j++) {
      const lat = 90 - CELL / 2 - j * CELL;
      const squeeze = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
      for (let i = 0; i < COLS; i++) {
        let best = Infinity;
        let du = 0;
        let dv = 0;
        for (let s = 2; s + 3 < line.length; s += 2) {
          const [x1, y1, x2, y2] = [line[s], line[s + 1], line[s + 2], line[s + 3]];
          let lon = i * CELL - 180 + CELL / 2;
          const mid = (x1 + x2) / 2;
          while (lon - mid > 180) lon -= 360;
          while (lon - mid < -180) lon += 360;
          const [ax, ay] = [(x2 - x1) * squeeze, y2 - y1];
          const [bx, by] = [(lon - x1) * squeeze, lat - y1];
          const len = Math.hypot(ax, ay);
          const t = Math.max(0, Math.min(1, (ax * bx + ay * by) / (len * len)));
          const d = Math.hypot(bx - ax * t, by - ay * t);
          if (d < best) [best, du, dv] = [d, ax / len, ay / len];
        }
        const w = speed * Math.exp(-((best / width) ** 2));
        u[j * COLS + i] += w * du;
        v[j * COLS + i] += w * dv;
      }
    }
  }
  for (let j = 0; j < ROWS; j++) {
    const lat = 90 - CELL / 2 - j * CELL;
    const r = (lat * Math.PI) / 180;
    const trade = Math.abs(lat) < 62 ? -0.05 * Math.cos(3 * r) : 0; // westward near the equator, eastward in the middle latitudes
    const inward = Math.abs(lat) < 50 ? -0.035 * Math.sin(((Math.abs(lat) - 30) * Math.PI) / 40) * Math.sign(lat) : 0; // water piles up near 30°
    for (let i = 0; i < COLS; i++) {
      const k = j * COLS + i;
      const round = (x: number) => Math.round(x * 4096) / 4096;
      u[k] = round(((u[k] + trade) * DAY) / (M_PER_DEG * Math.max(0.15, Math.cos(r))));
      v[k] = round(((v[k] + inward) * DAY) / M_PER_DEG);
    }
  }
  return [u, v];
})();

export function flow(lon: number, lat: number): [number, number] {
  const fx = (wrap(lon) + 180) / CELL - 0.5;
  const fy = Math.min(ROWS - 1.001, Math.max(0, (90 - lat) / CELL - 0.5));
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const [tx, ty] = [fx - i, fy - j];
  const [a, b] = [((i % COLS) + COLS) % COLS, (i + 1 + COLS) % COLS];
  const mix = (f: Float64Array) =>
    (f[j * COLS + a] * (1 - tx) + f[j * COLS + b] * tx) * (1 - ty) + (f[(j + 1) * COLS + a] * (1 - tx) + f[(j + 1) * COLS + b] * tx) * ty;
  return [mix(EAST), mix(NORTH)];
}

const SQUEEZE = Float64Array.from({ length: ROWS }, (_, j) =>
  Math.round(Math.max(0.15, Math.cos(((90 - CELL / 2 - j * CELL) * Math.PI) / 180)) * 4096) / 4096);
const EDDY = 0.105; // degrees of latitude per day, about 0.13 m/s
const MEMORY = 0.85; // how much of today's eddy is left tomorrow
const FRESH = 0.527; // √(1 − MEMORY²), written out so that every browser agrees
const STICK = 0.3; // chance that touching the coast leaves the bottle there

/** Three dice instead of a bell curve: close enough, and no trigonometry. */
const bell = (r: Random) => (r() + r() + r() - 1.5) * 2;

export interface Trip { days: number; ashore: boolean; end: Spot }

/** `from` must be open water. `path` collects a point every `every` days. */
export function drift(from: Spot, r: Random, path?: Spot[], every = 4, misses?: { day: number; at: Spot }[]): Trip {
  let { lon, lat } = from;
  let eu = 0;
  let ev = 0;
  path?.push({ lon, lat });
  for (let day = 1; day <= MAX_DAYS; day++) {
    const [u, v] = flow(lon, lat);
    eu = eu * MEMORY + bell(r) * EDDY * FRESH;
    ev = ev * MEMORY + bell(r) * EDDY * FRESH;
    const x = wrap(lon + u + eu / SQUEEZE[row(lat)]);
    const y = Math.max(-76, Math.min(82, lat + v + ev));
    if (landAt(x, y)) {
      const stays = r() < STICK;
      if (stays && day > 12) {
        path?.push({ lon: x, lat: y });
        return { days: day, ashore: true, end: { lon: x, lat: y } };
      }
      if (misses && day > 20 && day - (misses.at(-1)?.day ?? -99) > 60) misses.push({ day, at: { lon: x, lat: y } });
      eu = -eu;
      ev = -ev;
    } else {
      lon = x;
      lat = y;
    }
    if (path && day % every === 0) path.push({ lon, lat });
  }
  return { days: MAX_DAYS, ashore: false, end: { lon, lat } };
}

const NEXT = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Seas big enough to drift in. The Mediterranean counts, although this map is too coarse to open Gibraltar. */
const OPEN = (() => {
  const seen = new Uint8Array(COLS * ROWS);
  const open = new Uint8Array(COLS * ROWS);
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || land[start]) continue;
    const sea = [start];
    seen[start] = 1;
    for (let q = 0; q < sea.length; q++) {
      const [i, j] = [sea[q] % COLS, Math.floor(sea[q] / COLS)];
      for (const [di, dj] of NEXT) {
        const n = (j + dj) * COLS + ((i + di + COLS) % COLS);
        if (j + dj < 0 || j + dj >= ROWS || seen[n] || land[n]) continue;
        seen[n] = 1;
        sea.push(n);
      }
    }
    if (sea.length >= 40) for (const k of sea) open[k] = 1;
  }
  return open;
})();

/** How hemmed in a cell is: the number of its neighbours that are land. */
const crowd = (i: number, j: number) => {
  let n = 0;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (isLand(i + di, j + dj)) n += 1;
  return n;
};

/** The nearest beach to a point, and open water a boat could take the bottle to without crossing land. */
export function launch(p: Spot): { beach: Spot; water: Spot } {
  const wet = (i: number, j: number) => j >= 0 && j < ROWS && OPEN[j * COLS + ((i + COLS) % COLS)] === 1;
  let [bi, bj, d] = [0, 0, Infinity];
  for (let j = 0; j < 102; j++) {
    for (let i = 0; i < COLS; i++) {
      if (!isLand(i, j) || !NEXT.some(([di, dj]) => wet(i + di, j + dj))) continue;
      const e = km(p, centre(i, j));
      if (e < d) [bi, bj, d] = [i, j, e];
    }
  }
  const seen = new Set<number>();
  let ring = [[bi, bj]];
  let water = centre(bi, bj);
  let least = Infinity;
  for (let far = 1; far <= 4; far++) {
    const next: number[][] = [];
    for (const [i, j] of ring) {
      for (const [di, dj] of NEXT) {
        const [a, b] = [(i + di + COLS) % COLS, j + dj];
        if (!wet(a, b) || seen.has(b * COLS + a)) continue;
        seen.add(b * COLS + a);
        next.push([a, b]);
        const cost = far * 2 + crowd(a, b);
        if (cost < least) [water, least] = [centre(a, b), cost];
      }
    }
    ring = next;
  }
  return { beach: centre(bi, bj), water };
}

/** "near Kodiak Island", or just the coordinates when no name is close. */
export function shore(p: Spot) {
  let best = '';
  let d = Infinity;
  for (const [name, lon, lat] of SHORES) {
    const e = km(p, { lon, lat });
    if (e < d) [best, d] = [name, e];
  }
  return d < 750 ? best : coordinates(p);
}

export const coordinates = ({ lon, lat }: Spot) =>
  `${Math.abs(lat).toFixed(0)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(0)}°${lon < 0 ? 'W' : 'E'}`;

/** Length of a path in km. */
export const travelled = (path: Spot[]) => path.reduce((sum, p, i) => (i ? sum + km(path[i - 1], p) : 0), 0);
