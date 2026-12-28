/**
 * Builds the tower that makes one marble play a given tune. No DOM here.
 *
 * The tune says when each landing must happen. Between two landings the marble just falls, so its place at the next
 * landing is already decided. The search picks that place first, which fixes the speed it must leave with, which fixes
 * how the bar is tilted. It goes one bar at a time and steps back whenever the marble would hit something it should not.
 */
import { GRAVITY, TOUCH, type Bar } from './marble-physics';

export interface Landing { t: number; x: number; y: number; vx: number; vy: number; midi: number; bar: Bar; nx: number; ny: number } // v: after the bounce
export interface Tower { landings: Landing[]; seconds: number; bottom: number }

const SIDE = 300;
const TRIES = 60;
const CLEAR = TOUCH + 5;

const dice = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

function gap(px: number, py: number, b: Bar) {
  const dx = b.x2 - b.x1;
  const dy = b.y2 - b.y1;
  const u = Math.max(0, Math.min(1, ((px - b.x1) * dx + (py - b.y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - b.x1 - dx * u, py - b.y1 - dy * u);
}

/** Bars get shorter as notes get higher, like the board the visitor draws on. */
export const barLength = (midi: number) => Math.max(34, 118 - (midi - 57) * 3.1);

export function build(notes: { t: number; midi: number }[], fall: number, seed = 7): Tower | null {
  const r = dice(seed);
  const out: Landing[] = [];
  const flights: { x: number; y: number }[][] = []; // flights[i]: from landing i−1 to landing i
  const queue: Landing[][] = [];
  let tries = 0;

  const first = notes[0].t;
  const fly = (p: { x: number; y: number; vx: number; vy: number }, dt: number) => {
    const n = Math.max(2, Math.ceil(dt * 70));
    return Array.from({ length: n + 1 }, (_, i) => {
      const s = (dt * i) / n;
      return { x: p.x + p.vx * s, y: p.y + p.vy * s + (GRAVITY / 2) * s * s };
    });
  };
  const clearOf = (path: { x: number; y: number }[], bars: Landing[], skip: Landing | null) => bars.every((l) => path.every((q, i) => (l === skip && i < 5) || gap(q.x, q.y, l.bar) > (l === skip ? TOUCH : CLEAR)));

  /** Every tilt that works for landing i, best last. */
  function options(i: number): Landing[] {
    const prev = out[i - 1] ?? { x: 0, y: 0, vx: 0, vy: 0 };
    const dt = i ? notes[i].t - notes[i - 1].t : first;
    const [x, y] = [prev.x + prev.vx * dt, prev.y + prev.vy * dt + (GRAVITY / 2) * dt * dt];
    const [ivx, ivy] = [prev.vx, prev.vy + GRAVITY * dt];
    const speed = Math.hypot(ivx, ivy);
    const rest = notes[i + 1] ? notes[i + 1].t - notes[i].t : 1.2;
    const long = barLength(notes[i].midi);
    const recent = out.slice(-34);
    const past = flights.slice(-34);
    const found: { l: Landing; score: number }[] = [];
    for (let k = 0; k < TRIES; k++) {
      const ex = (r() * 2 - 1) * SIDE;
      const drop = fall * rest + (r() - 0.5) * 260;
      if (drop < -70) continue;
      const [vx, vy] = [(ex - x) / rest, drop / rest - (GRAVITY / 2) * rest];
      const kick = Math.hypot(vx - ivx, vy - ivy);
      const [nx, ny] = [(vx - ivx) / kick, (vy - ivy) / kick];
      const into = -(ivx * nx + ivy * ny);
      const keep = (vx * nx + vy * ny) / into; // speed kept in the bounce; a little over 1 is a trampoline
      if (into < speed * 0.25 || into < 60 || keep < 0.45 || keep > 1.5) continue;
      const leave = Math.hypot(vx, vy + GRAVITY * rest);
      const [cx, cy] = [x - nx * TOUCH, y - ny * TOUCH];
      const bar = { x1: cx + (ny * long) / 2, y1: cy - (nx * long) / 2, x2: cx - (ny * long) / 2, y2: cy + (nx * long) / 2 };
      const l: Landing = { t: notes[i].t, x, y, vx, vy, midi: notes[i].midi, bar, nx, ny };
      if (past.some((f) => f.some((q) => gap(q.x, q.y, bar) < CLEAR))) continue; // in the way of something earlier
      const next = fly(l, rest);
      if (!clearOf(next, [...recent, l], l)) continue;
      const score = -Math.abs(drop - fall * rest) / 200 - Math.abs(ex) / 600 - Math.abs(keep - 0.9) * 1.2 - Math.abs(leave - 560) / 900 + Math.min(1, Math.hypot(ex - x, drop) / 140) * 0.8 + r() * 0.4 - (ny > 0.2 ? 0.7 : 0);
      found.push({ l, score });
    }
    return found.sort((a, b) => a.score - b.score).slice(-7).map((f) => f.l);
  }

  while (out.length < notes.length) {
    const i = out.length;
    if (queue.length <= i) {
      const prev = out[i - 1];
      flights[i] = fly(prev ?? { x: 0, y: 0, vx: 0, vy: 0 }, i ? notes[i].t - notes[i - 1].t : first).slice(0, -3);
      flights.length = i + 1;
      queue[i] = options(i);
    }
    const l = queue[i].pop();
    if (l) {
      out.push(l);
      continue;
    }
    if (++tries > 4000 || !i) return null;
    queue.length = i;
    flights.length = i;
    out.pop();
  }
  const last = out[out.length - 1];
  return { landings: out, seconds: last.t + 2.4, bottom: Math.max(...out.map((l) => l.y)) };
}

/** Where a marble is, t seconds after it was let go. */
export function on(tower: Tower, t: number) {
  const { landings } = tower;
  let [a, b] = [0, landings.length];
  while (a < b) {
    const m = (a + b) >> 1;
    if (landings[m].t <= t) a = m + 1;
    else b = m;
  }
  const l = landings[a - 1];
  if (!l) return { x: 0, y: (GRAVITY / 2) * t * t, landed: 0 };
  const s = t - l.t;
  return { x: l.x + l.vx * s, y: l.y + l.vy * s + (GRAVITY / 2) * s * s, landed: a };
}
