/** The probability behind /fog/: Bayes' rule on a street of houses, then a Metropolis walk over the result. */
export const HOUSES = 11;
export const HOME = 4; // index of your own house
const ROAM = 2.4; // how far the cat usually strays from home, in houses
const BLUR = 1.5; // how badly a meow in the fog is placed, in houses

export type Random = () => number;
const each = (f: (house: number) => number) => Array.from({ length: HOUSES }, (_, i) => f(i));
export const normalise = (v: number[]) => {
  const sum = v.reduce((a, b) => a + b, 0);
  return v.map((x) => x / sum);
};
const bell = (d: number, sd: number) => Math.exp((-d * d) / (2 * sd * sd));

export function draw(p: number[], rand: Random = Math.random) {
  let u = rand();
  for (let i = 0; i < p.length; i++) {
    u -= p[i];
    if (u < 0) return i;
  }
  return p.length - 1;
}

/** Before hearing anything: near home, but anywhere is possible. */
export const PRIOR = normalise(each((i) => bell(i - HOME, ROAM) + 0.04));

/** MEOW[cat][heard]: how often a cat at one house sounds as if it were at another. */
const MEOW = each(() => 0).map((_, cat) => normalise(each((heard) => bell(heard - cat, BLUR))));

export const meow = (cat: number, rand?: Random) => draw(MEOW[cat], rand);
/** How well each house explains the meow that was heard. */
export const fit = (heard: number) => each((cat) => MEOW[cat][heard]);
/** Bayes' rule: what you thought × how well it fits, rescaled to add up to 1. */
export const update = (belief: number[], likelihood: number[]) => normalise(belief.map((b, i) => b * likelihood[i]));

export interface Step { from: number; to: number; ratio: number; moved: boolean }
/** One Metropolis step. It only ever compares two neighbouring heights. */
export function step(height: number[], from: number, rand: Random = Math.random): Step {
  const to = from + (rand() < 0.5 ? -1 : 1);
  const ratio = to < 0 || to >= HOUSES ? 0 : height[to] / height[from];
  return { from, to, ratio, moved: rand() < ratio };
}

/** Share of the footprints that lie where the hill says they should (1 − total variation distance). */
export const overlap = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + Math.min(v, b[i]), 0);
