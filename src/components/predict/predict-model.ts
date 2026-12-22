/**
 * The guesser behind /predict/. It watches a moving point 30 times a second and keeps guessing where
 * the point will be HORIZON ticks (about a quarter of a second) later. Two guessers work side by side:
 *   - momentum: a small tracking filter (position, velocity, turning rate) that carries the motion on
 *   - habit:    looks for earlier moments when the point moved like this, and replays what came next
 * Each is weighted by how reliable it has been lately (inverse error variance, i.e. its precision).
 * `trust` (0–1) sets how much the page leans on its own expectations rather than on the newest input.
 *
 * Pure code: no DOM. Coordinates are in units of the stage's shorter side.
 */
export const TICK = 1 / 30;
export const HORIZON = 8;
const EMBED = 9; // ticks of recent motion compared by the habit guesser
const NEIGHBOURS = 4;
const MAX_HISTORY = 2400;
const MIN_MOVE = 0.012;

export interface Point { x: number; y: number }

export interface Sample extends Point {
  /** Where the page thought this point would be, HORIZON ticks earlier (null: no guess was made). */
  guess: Point | null;
  /** 0 = as predicted, 1 = no better than guessing you would stay put. */
  surprise: number;
  moving: boolean;
}

interface Guess { mix: Point; momentum: Point; habit: Point | null }

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Predictor {
  trust = 0.5;
  /** The page's current guess: one point per future tick. */
  path: Point[] = [];
  /** Typical recent miss, used to draw the uncertainty. */
  spread = 0.05;
  /** Share of the current guess that comes from habit, 0–1. */
  habitShare = 0;
  samples: Sample[] = [];

  private xs: number[] = [];
  private ys: number[] = [];
  private segment: number[] = [];
  private currentSegment = 0;
  private pending: Guess[] = [];
  private b = { x: 0, y: 0, vx: 0, vy: 0, turn: 0 };
  private fresh = true;
  private momentumVar = 0.004;
  private habitVar = 0.02;
  private missSum = 0;
  private moveSum = 0;

  /** The point left and will come back somewhere else: keep the memories, drop the momentum. */
  interrupt() {
    this.currentSegment += 1;
    this.pending = [];
    this.path = [];
    this.fresh = true;
  }

  /** 0–1 over the whole run: total miss relative to total movement. */
  get score() {
    return this.moveSum > 0 ? clamp(this.missSum / this.moveSum, 0, 1) : 0;
  }

  step(p: Point): Sample {
    const n = this.xs.length;
    const past = this.pending.length >= HORIZON ? this.pending.shift()! : null;
    let surprise = 0;
    let moving = false;

    if (past && this.segment[n - HORIZON] === this.currentSegment) {
      const moved = Math.hypot(p.x - this.xs[n - HORIZON], p.y - this.ys[n - HORIZON]);
      const miss = dist(p, past.mix);
      moving = moved > MIN_MOVE;
      if (moving || miss > MIN_MOVE * 2) {
        surprise = clamp(miss / (moved + 0.025), 0, 1.3);
        // a stop also counts: the page expected you to carry on
        this.missSum += Math.min(miss, Math.max(moved, 0.05) * 1.3);
        this.moveSum += Math.max(moved, miss * 0.75);
      }
      this.momentumVar += 0.08 * (dist(p, past.momentum) ** 2 - this.momentumVar);
      if (past.habit) this.habitVar += 0.08 * (dist(p, past.habit) ** 2 - this.habitVar);
      this.spread += 0.12 * (miss - this.spread);
    }

    this.xs.push(p.x);
    this.ys.push(p.y);
    this.segment.push(this.currentSegment);
    if (this.xs.length > MAX_HISTORY) {
      this.xs.shift();
      this.ys.shift();
      this.segment.shift();
    }

    this.updateBelief(p);
    this.pending.push(this.predict());

    const sample: Sample = { x: p.x, y: p.y, guess: past?.mix ?? null, surprise, moving };
    this.samples.push(sample);
    if (this.samples.length > MAX_HISTORY) this.samples.shift();
    return sample;
  }

  private updateBelief(p: Point) {
    const b = this.b;
    if (this.fresh) {
      this.b = { x: p.x, y: p.y, vx: 0, vy: 0, turn: 0 };
      this.fresh = false;
      return;
    }
    const gain = 0.95 - 0.6 * this.trust;
    const beta = (gain * gain) / (2 - gain);
    const px = b.x + b.vx;
    const py = b.y + b.vy;
    const rx = p.x - px;
    const ry = p.y - py;
    const before = Math.atan2(b.vy, b.vx);
    b.x = px + gain * rx;
    b.y = py + gain * ry;
    b.vx += beta * rx;
    b.vy += beta * ry;
    let turned = 0;
    if (Math.hypot(b.vx, b.vy) > 0.003) {
      turned = Math.atan2(b.vy, b.vx) - before;
      turned = Math.atan2(Math.sin(turned), Math.cos(turned));
    }
    b.turn += 0.25 * (clamp(turned, -0.4, 0.4) - b.turn);
  }

  private predict(): Guess {
    const momentum: Point[] = [];
    let { x, y, vx, vy } = this.b;
    let turn = this.b.turn;
    for (let i = 0; i < HORIZON; i++) {
      const c = Math.cos(turn);
      const s = Math.sin(turn);
      [vx, vy] = [(vx * c - vy * s) * 0.985, (vx * s + vy * c) * 0.985];
      turn *= 0.97;
      x += vx;
      y += vy;
      momentum.push({ x, y });
    }

    const habit = this.recall();
    let share = 0;
    if (habit) {
      const wm = 1 / (this.momentumVar + 1e-5) ** 1.5;
      const wh = (0.25 + 1.5 * this.trust) / (this.habitVar + 1e-5) ** 1.5;
      share = wh / (wm + wh);
    }
    this.habitShare = share;
    this.path = momentum.map((m, i) =>
      habit ? { x: m.x + share * (habit[i].x - m.x), y: m.y + share * (habit[i].y - m.y) } : m,
    );
    return {
      mix: this.path[HORIZON - 1],
      momentum: momentum[HORIZON - 1],
      habit: habit ? habit[HORIZON - 1] : null,
    };
  }

  private recall(): Point[] | null {
    const { xs, ys, segment } = this;
    const t = xs.length - 1;
    if (t < 45 || segment[t - EMBED] !== segment[t]) return null;

    const best: { at: number; d: number }[] = [];
    for (let s = EMBED; s <= t - HORIZON - 4; s++) {
      if (segment[s - EMBED] !== segment[s + HORIZON]) continue;
      let d = 0.12 * ((xs[s] - xs[t]) ** 2 + (ys[s] - ys[t]) ** 2);
      for (let j = 1; j <= EMBED; j += 2) {
        d += (xs[s - j] - xs[s] - xs[t - j] + xs[t]) ** 2 + (ys[s - j] - ys[s] - ys[t - j] + ys[t]) ** 2;
      }
      const close = best.findIndex((c) => Math.abs(c.at - s) < 6);
      if (close >= 0) {
        if (d >= best[close].d) continue;
        best.splice(close, 1);
      } else if (best.length === NEIGHBOURS && d >= best[NEIGHBOURS - 1].d) continue;
      best.push({ at: s, d });
      best.sort((a, b) => a.d - b.d);
      if (best.length > NEIGHBOURS) best.pop();
    }
    if (best.length === 0) return null;

    const scale = best[0].d + 1e-5;
    const weights = best.map((c) => Math.exp(-c.d / scale));
    const total = weights.reduce((a, b) => a + b, 0);
    return Array.from({ length: HORIZON }, (_, i) => {
      let dx = 0;
      let dy = 0;
      best.forEach((c, k) => {
        dx += (weights[k] / total) * (xs[c.at + i + 1] - xs[c.at]);
        dy += (weights[k] / total) * (ys[c.at + i + 1] - ys[c.at]);
      });
      return { x: xs[t] + dx, y: ys[t] + dy };
    });
  }
}
