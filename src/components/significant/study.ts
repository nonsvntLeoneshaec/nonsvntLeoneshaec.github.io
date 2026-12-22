/**
 * The statistics behind /significant/. Every study is pure noise: both groups are drawn from the same
 * distribution, for every measure and every subgroup, so any "effect" is luck. Nothing is rigged in the
 * player's favour either. No DOM here.
 */
export const START = 20; // people per group
export const STEP = 10;
export const MAX = 60;
export const MEASURES = 3;
export const ALPHA = 0.05;
const SHARED = Math.SQRT1_2; // the three measures correlate at r = .5

export type Who = 'all' | 'early' | 'late';
/** One way of analysing the same data. */
export interface Choice {
  n: number;
  measure: number;
  who: Who;
  trim: boolean; // drop anyone more than 2 SD from their group's mean
  oneTailed: boolean; // "we predicted this direction all along"
}
export interface Person { scores: number[]; late: boolean }
export interface Study { groups: [Person[], Person[]] }
export interface Group { values: number[]; dropped: number[]; mean: number; ci: number }
export interface Result { p: number; t: number; df: number; diff: number; groups: [Group, Group] }

export type Random = () => number;

export function normal(rand: Random) {
  return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

export function newStudy(rand: Random = Math.random): Study {
  const person = (): Person => {
    const general = normal(rand) * SHARED;
    return {
      scores: Array.from({ length: MEASURES }, () => general + normal(rand) * SHARED),
      late: rand() < 0.5,
    };
  };
  const group = () => Array.from({ length: MAX }, person);
  return { groups: [group(), group()] };
}

function logGamma(x: number) {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  const y = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let sum = 1.000000000190015;
  c.forEach((v, i) => (sum += v / (x + 1 + i)));
  return -y + Math.log((2.5066282746310005 * sum) / x);
}

/** Regularised incomplete beta function, by continued fraction. */
function betaInc(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - betaInc(b, a, 1 - x);
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  let c = 1;
  let d = 1 / (1 - ((a + b) * x) / (a + 1));
  let h = d;
  for (let m = 1; m < 200; m++) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / (1 + even * d);
    c = 1 + even / c;
    h *= d * c;
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / (1 + odd * d);
    c = 1 + odd / c;
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-10) break;
  }
  return (front * h) / a;
}

export const twoSidedP = (t: number, df: number) => betaInc(df / 2, 0.5, df / (df + t * t));

/** Critical t for a 95% interval, by bisection. */
export function critical(df: number) {
  let low = 1.9;
  let high = 13;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (twoSidedP(mid, df) > 0.05) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

function moments(values: number[]) {
  const n = values.length;
  let mean = 0;
  for (const v of values) mean += v;
  mean /= n;
  let sum = 0;
  for (const v of values) sum += (v - mean) ** 2;
  return { n, mean, variance: sum / (n - 1) };
}

function pick(people: Person[], c: Choice) {
  let values: number[] = [];
  for (let i = 0; i < c.n; i++) {
    const person = people[i];
    if (c.who === 'all' || (c.who === 'late') === person.late) values.push(person.scores[c.measure]);
  }
  let dropped: number[] = [];
  if (c.trim && values.length > 3) {
    const { mean, variance } = moments(values);
    const limit = 2 * Math.sqrt(variance);
    dropped = values.filter((v) => Math.abs(v - mean) > limit);
    if (dropped.length) values = values.filter((v) => Math.abs(v - mean) <= limit);
  }
  return { values, dropped };
}

function welch(a: number[], b: number[], oneTailed: boolean) {
  const x = moments(a);
  const y = moments(b);
  const sx = x.variance / x.n;
  const sy = y.variance / y.n;
  const t = (x.mean - y.mean) / Math.sqrt(sx + sy);
  const df = (sx + sy) ** 2 / (sx ** 2 / (x.n - 1) + sy ** 2 / (y.n - 1));
  // the direction is "predicted" after seeing the data, so it is always the right one
  return { x, y, t, df, p: twoSidedP(t, df) * (oneTailed ? 0.5 : 1) };
}

/** Too few people left to run a test at all. */
const usable = (v: number[]) => v.length >= 3;

export function analyse(study: Study, c: Choice): Result | null {
  const [a, b] = study.groups.map((g) => pick(g, c));
  if (!usable(a.values) || !usable(b.values)) return null;
  const { x, y, t, df, p } = welch(a.values, b.values, c.oneTailed);
  const group = (g: typeof a, m: typeof x): Group => ({
    ...g, mean: m.mean, ci: critical(m.n - 1) * Math.sqrt(m.variance / m.n),
  });
  return { p, t, df, diff: x.mean - y.mean, groups: [group(a, x), group(b, y)] };
}

function quickP(study: Study, c: Choice) {
  const a = pick(study.groups[0], c).values;
  const b = pick(study.groups[1], c).values;
  return usable(a) && usable(b) ? welch(a, b, c.oneTailed).p : 1;
}

/** Would a lab that tries these analyses in order, on fresh noise, find something? */
export const labFinds = (study: Study, path: Choice[]) => path.some((c) => quickP(study, c) < ALPHA);

export const FIRST: Choice = { n: START, measure: 0, who: 'all', trim: false, oneTailed: false };

/** Every analysis the buttons allow. */
export const EVERYTHING: Choice[] = [];
for (let n = START; n <= MAX; n += STEP) {
  for (const who of ['all', 'early', 'late'] as const) {
    for (let measure = 0; measure < MEASURES; measure++) {
      for (const trim of [false, true]) {
        // one-tailed with a hand-picked direction always gives the smaller p, so it covers two-tailed too
        EVERYTHING.push({ n, measure, who, trim, oneTailed: true });
      }
    }
  }
}
