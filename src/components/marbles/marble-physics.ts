/**
 * Marbles, bars and time. No DOM here.
 *
 * A marble's whole fall is worked out in one go, so the page can draw the path before it happens. Only + − × ÷ and
 * √ are used, which every browser rounds in the same way: a tune sent as a link bounces the same everywhere.
 */
export interface Bar { x1: number; y1: number; x2: number; y2: number }
export interface Hopper { x: number; every: number; voice: number } // one marble every `every` beats

export const TOP = 40; // where marbles are let go
export const FLOOR = 1000;
export const HALF_WIDTH = 380; // the part of the board every screen can show
export const RADIUS = 13;
export const HALF = 7; // half the thickness of a bar
export const TOUCH = RADIUS + HALF;
export const GRAVITY = 900;
export const BOUNCE = 0.84;
const HZ = 240;
export const STEP = 1 / HZ;
const LOUD = 55; // slower than this and a landing makes no sound
const LONGEST = 14; // seconds

export const BEAT = 0.56; // seconds
export const GRID = BEAT / 4;

export const MIN_LENGTH = 40;
export const MAX_LENGTH = 480;
export const STEPS = 15; // three octaves of five notes

export interface State { x: number; y: number; vx: number; vy: number }
export interface Hit { s: number; bar: number; x: number; y: number; speed: number }
export interface Path { data: number[]; seconds: number; hits: Hit[] } // data: x, y, vx, vy for every step

export const lengthOf = (b: Bar) => Math.sqrt((b.x2 - b.x1) ** 2 + (b.y2 - b.y1) ** 2);

/** 0 is the lowest note, STEPS − 1 the highest. Short bars ring high, long bars low. */
export function noteOf(b: Bar) {
  const share = Math.log(lengthOf(b) / 46) / Math.log(440 / 46);
  return Math.max(0, Math.min(STEPS - 1, Math.round((STEPS - 1) * (1 - share))));
}
/** The length that gives a note, for bars the page places itself. */
export const lengthFor = (note: number) => 46 * (440 / 46) ** (1 - note / (STEPS - 1));

export function follow(bars: Bar[], from: State, limit = LONGEST): Path {
  let { x, y, vx, vy } = from;
  const n = bars.length;
  const floor = bars.reduce((low, b) => Math.max(low, b.y1, b.y2), FLOOR) + 60;
  const data = [x, y, vx, vy];
  const hits: Hit[] = [];
  const last = new Array<number>(n).fill(-1);
  let slow = 0;
  let step = 0;
  for (step = 1; step <= limit * HZ; step++) {
    vy += GRAVITY * STEP;
    x += vx * STEP;
    y += vy * STEP;
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      // far away: most bars, most of the time
      if (y < (b.y1 < b.y2 ? b.y1 : b.y2) - TOUCH || y > (b.y1 > b.y2 ? b.y1 : b.y2) + TOUCH) continue;
      if (x < (b.x1 < b.x2 ? b.x1 : b.x2) - TOUCH || x > (b.x1 > b.x2 ? b.x1 : b.x2) + TOUCH) continue;
      const dx = b.x2 - b.x1;
      const dy = b.y2 - b.y1;
      const long = dx * dx + dy * dy;
      const u = long ? Math.max(0, Math.min(1, ((x - b.x1) * dx + (y - b.y1) * dy) / long)) : 0;
      let nx = x - (b.x1 + dx * u);
      let ny = y - (b.y1 + dy * u);
      const d = Math.sqrt(nx * nx + ny * ny);
      if (d >= TOUCH) continue;
      if (d > 1e-6) {
        nx /= d;
        ny /= d;
      } else {
        nx = 0;
        ny = -1;
      }
      x += nx * (TOUCH - d);
      y += ny * (TOUCH - d);
      const into = -(vx * nx + vy * ny);
      if (into <= 0) continue;
      vx += (1 + BOUNCE) * into * nx;
      vy += (1 + BOUNCE) * into * ny;
      if (into > LOUD && step - last[i] > HZ * 0.05) hits.push({ s: step * STEP, bar: i, x: x - nx * TOUCH, y: y - ny * TOUCH, speed: into });
      last[i] = step;
    }
    data.push(x, y, vx, vy);
    slow = vx * vx + vy * vy < 900 ? slow + 1 : 0;
    if (y > floor || slow > HZ * 0.5) break;
  }
  return { data, seconds: (data.length / 4 - 1) * STEP, hits };
}

export function at(path: Path, s: number): State {
  const { data } = path;
  const k = Math.max(0, Math.min(data.length / 4 - 1, s * HZ));
  const i = Math.min(Math.floor(k), data.length / 4 - 2);
  if (i < 0) return { x: data[0], y: data[1], vx: data[2], vy: data[3] };
  const f = k - i;
  const mix = (o: number) => data[i * 4 + o] * (1 - f) + data[i * 4 + 4 + o] * f;
  return { x: mix(0), y: mix(1), vx: mix(2), vy: mix(3) };
}

export interface Ring extends Hit { t: number } // when it is heard

/**
 * One marble on its way down. Real falls ignore the beat, so the marble's own clock is bent a little: every landing
 * is moved to the nearest quarter of a beat, and the flight in between runs slightly fast or slow to match.
 */
export class Marble {
  private knots: { s: number; t: number }[];
  rings: Ring[] = [];
  end = 0;

  constructor(readonly born: number, readonly voice: number, public path: Path, private strict: boolean) {
    this.knots = [{ s: 0, t: born }];
    this.lay(path, 0);
  }

  private lay(path: Path, from: number) {
    let { s, t } = this.knots[this.knots.length - 1];
    for (const hit of path.hits) {
      const real = hit.s + from;
      let when = t + (real - s);
      if (this.strict) {
        when = this.born + Math.round((when - this.born) / GRID) * GRID;
        if (when <= t + GRID / 2) continue; // too close to the one before: no sound, no bend
      }
      this.knots.push({ s: real, t: when });
      this.rings.push({ ...hit, t: when });
      s = real;
      t = when;
    }
    this.end = t + (from + path.seconds - s);
  }

  /** The marble's own time at time t. */
  private own(t: number) {
    let i = this.knots.length - 1;
    while (i > 0 && this.knots[i].t > t) i--;
    const a = this.knots[i];
    const b = this.knots[i + 1];
    return b ? a.s + ((t - a.t) / (b.t - a.t)) * (b.s - a.s) : a.s + t - a.t;
  }

  private since = 0; // own time at which the current path starts
  where(t: number) {
    return at(this.path, this.own(t) - this.since);
  }

  /** The bars have changed: keep the past, work out the rest again. */
  reroute(bars: Bar[], t: number, strict: boolean) {
    const s = this.own(t);
    const now = at(this.path, s - this.since);
    this.strict = strict;
    this.knots = this.knots.filter((k) => k.t < t);
    this.knots.push({ s, t });
    this.rings = this.rings.filter((r) => r.t <= t);
    this.path = follow(bars, now, Math.max(0.5, LONGEST - s));
    this.since = s;
    this.lay(this.path, s);
  }
}
