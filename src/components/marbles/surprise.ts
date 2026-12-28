/** "Surprise me": drops a marble in the head, puts a bar where it happens to be, and repeats. No DOM here. */
import { FLOOR, GRID, HALF_WIDTH, STEPS, TOP, TOUCH, at, follow, lengthFor, type Bar, type Hopper, type Path } from './marble-physics';
import { MOODS, VOICES, type Tune } from './tune-link';

const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
export const start = (h: Hopper) => ({ x: h.x, y: TOP, vx: 0, vy: 0 });

function apart(px: number, py: number, b: Bar) {
  const dx = b.x2 - b.x1;
  const dy = b.y2 - b.y1;
  const u = Math.max(0, Math.min(1, ((px - b.x1) * dx + (py - b.y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - b.x1 - dx * u, py - b.y1 - dy * u);
}
const near = (a: Bar, b: Bar) => {
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    if (apart(a.x1 + (a.x2 - a.x1) * u, a.y1 + (a.y2 - a.y1) * u, b) < TOUCH * 2.6) return true;
    if (apart(b.x1 + (b.x2 - b.x1) * u, b.y1 + (b.y2 - b.y1) * u, a) < TOUCH * 2.6) return true;
  }
  return false;
};
const same = (a: Path, b: Path, n: number) => a.hits.length >= n && b.hits.length >= n && a.hits.slice(0, n).every((h, i) => h.bar === b.hits[i].bar);

/** One more bar for this hopper, or null when nothing fits. */
function extend(bars: Bar[], hopper: Hopper, others: Hopper[], note: number): Bar | null {
  const path = follow(bars, start(hopper));
  const n = path.hits.length;
  const before = n ? path.hits[n - 1].s : 0;
  const rest = others.map((h) => follow(bars, start(h)));
  let best: Bar | null = null;
  let bestScore = -Infinity;
  for (let go = 0; go < 26; go++) {
    const s = before + GRID * (n ? pick([2, 2, 3, 4, 4, 6]) : pick([4, 5, 6]));
    if (s > path.seconds) continue;
    const p = at(path, s);
    if (p.y < 130 || p.y > FLOOR - 40 || Math.abs(p.x) > HALF_WIDTH - 20) continue;
    const tilt = (Math.random() * 0.62 + 0.04) * (Math.random() < 0.5 + p.x / 500 ? -1 : 1); // lean towards the middle
    const [c, d] = [Math.cos(tilt), Math.sin(tilt)];
    const long = lengthFor(note);
    const left = 0.25 + Math.random() * 0.5;
    const [cx, cy] = [p.x - d * TOUCH, p.y + c * TOUCH];
    const bar: Bar = {
      x1: Math.round(cx - c * long * left), y1: Math.round(cy - d * long * left),
      x2: Math.round(cx + c * long * (1 - left)), y2: Math.round(cy + d * long * (1 - left)),
    };
    if (Math.max(Math.abs(bar.x1), Math.abs(bar.x2)) > HALF_WIDTH - 8 || Math.max(bar.y1, bar.y2) > FLOOR - 10 || Math.min(bar.y1, bar.y2) < 100) continue;
    if (bars.some((b) => near(b, bar))) continue;
    const next = [...bars, bar];
    const after = follow(next, start(hopper));
    if (after.hits.length < n + 1 || after.hits[n].bar !== bars.length || !same(path, after, n)) continue;
    if (others.some((h, i) => !same(rest[i], follow(next, start(h)), rest[i].hits.length))) continue;
    const later = at(after, after.hits[n].s + 0.7);
    const score = Math.min(after.seconds - after.hits[n].s, 1.4) - Math.abs(later.x) / 500 - (after.hits.length > n + 4 ? 1.5 : 0) + Math.random() * 0.4;
    if (score > bestScore) [best, bestScore] = [bar, score];
  }
  return best;
}

export function surprise(budget = 70): Tune {
  const until = performance.now() + budget;
  let best: Tune | null = null;
  let bestScore = -1;
  do {
    const two = Math.random() < 0.6;
    const hoppers: Hopper[] = [{ x: Math.round((two ? -200 : 0) + (Math.random() - 0.5) * 160), every: pick([4, 4, 3, 6]), voice: Math.floor(Math.random() * VOICES) }];
    if (two) hoppers.push({ x: Math.round(200 + (Math.random() - 0.5) * 160), every: pick([8, 6, 5, 4].filter((n) => n !== hoppers[0].every)), voice: Math.floor(Math.random() * VOICES) });
    const bars: Bar[] = [];
    const notes = new Set<number>();
    hoppers.forEach((h, k) => {
      let note = 3 + Math.floor(Math.random() * 8);
      for (let i = 0; i < (two ? 5 : 8); i++) {
        note = Math.max(1, Math.min(STEPS - 1, note + pick([-3, -2, -1, 1, 2, 3, 4])));
        const bar = extend(bars, h, hoppers.slice(0, k), note);
        if (!bar) break;
        bars.push(bar);
        notes.add(note);
      }
    });
    const score = notes.size + bars.length;
    if (score > bestScore) {
      best = { mood: Math.floor(Math.random() * MOODS), strict: true, hoppers, bars };
      bestScore = score;
    }
  } while (performance.now() < until && bestScore < 17);
  return best!;
}
