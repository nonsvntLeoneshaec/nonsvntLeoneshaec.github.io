/**
 * "Before the Note": the score. Everything in the film, picture and sound, reads its timing from here,
 * so a dot lands exactly when its note does. Pure data: no DOM, no audio.
 */
export const BEAT = 60 / 96;
export const BAR = BEAT * 4;

/** Scene starts, in bars. */
export const AT = { noise: 0, repeat: 4, predict: 10, gap: 18, surprise: 20, click: 28, seen: 31, end: 34 } as const;
export const DURATION = AT.end * BAR + 1.5;

export const bars = (n: number) => n * BAR;

/** Small seeded random generator, so every viewing (and the exported video) is identical. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The two-bar phrase you learn to expect: [beat, midi note]. */
const PHRASE = [[0, 74], [1, 77], [1.5, 79], [2.5, 81], [4, 79], [5, 77], [5.5, 74], [6.5, 72]] as const;

export interface Hop { t: number; midi: number; heard: boolean }

/** Every landing of the dot. The phrase simply continues past the gap, where the notes never come. */
export const HOPS: Hop[] = [];
for (let bar: number = AT.predict; bar < AT.gap + 6; bar += 2) {
  for (const [beat, midi] of PHRASE) {
    HOPS.push({ t: bars(bar) + beat * BEAT, midi, heard: bar < AT.gap });
  }
}
export const MISSING = HOPS.findIndex((h) => !h.heard);

/** The repeated bell: each one a little quieter than the last. */
export const BELLS = Array.from({ length: (AT.predict - AT.repeat) * 4 }, (_, k) => ({
  t: bars(AT.repeat) + k * BEAT,
  strength: 0.87 ** k,
}));

/** Accents that send shock waves through the mosaic: [bar offset, beat]. */
export const HITS: number[] = [];
for (let bar = 0; bar < AT.click - AT.surprise; bar++) {
  const beats = bar % 4 === 3 ? [0, 1.5, 3] : [0, 2.5];
  for (const beat of beats) HITS.push(bars(AT.surprise + bar) + beat * BEAT);
}

/** Words on screen: [from bar, to bar, text]. */
export const LINES: [number, number, string][] = [
  [0.7, 3.5, 'At first, everything is news.'],
  [4.5, 6.8, 'Then something repeats.'],
  [7.3, 9.6, 'And you stop noticing.'],
  [10.8, 13.6, 'Your brain starts to play along.'],
  [14.2, 17, 'It hears each note just before it comes.'],
  [18.7, 19.75, 'Did you hear that?'],
  [21, 23.6, 'A missing note can be louder than a real one.'],
  [24.2, 27, 'What breaks the pattern gets through.'],
  [28.5, 30.4, 'Then you turn it a little,'],
  [31.5, 33.7, 'and there it was, all along.'],
];

export type Instrument = 'pluck' | 'bell' | 'bass' | 'pad' | 'kick' | 'clap' | 'hat' | 'sub' | 'lead';
export interface Note { t: number; midi: number; len: number; vel: number; on: Instrument; pan: number }

function compose(): Note[] {
  const notes: Note[] = [];
  const rand = seeded(7);
  const add = (on: Instrument, bar: number, beat: number, midi: number, len: number, vel: number, pan = 0) =>
    notes.push({ on, t: bars(bar) + beat * BEAT, midi, len: len * BEAT, vel, pan });

  // 0: noise. Notes from nowhere in particular, at no particular time.
  for (let k = 0; k < 26; k++) {
    add('pluck', 0, 0.4 + rand() * 14.6, 55 + Math.floor(rand() * 36), 1.5, 0.2 + rand() * 0.28, rand() * 1.6 - 0.8);
  }

  // 1: something repeats
  for (const b of BELLS) notes.push({ on: 'bell', t: b.t, midi: 74, len: BEAT * 3, vel: 0.7 * b.strength, pan: 0 });

  // chords: D minor first; after the gap everything returns a whole tone higher
  const loop = [[50, 57, 60, 64, 65], [46, 53, 57, 62, 65], [53, 57, 60, 64, 67], [48, 55, 60, 62, 67]];
  const roots = [38, 34, 41, 36];
  const chord = (bar: number, vel: number) =>
    loop[bar % 4].forEach((m, k) => add('pad', AT.predict + bar, 0, m, 4.3, vel, (k - 2) * 0.3));
  add('pad', 6, 0, 50, 8.2, 0.25);
  add('pad', 6, 0, 57, 8.2, 0.2, 0.3);
  [46, 53, 62].forEach((m, k) => add('pad', 8, 0, m, 4.2, 0.28, k * 0.3 - 0.3));
  [48, 55, 64].forEach((m, k) => add('pad', 9, 0, m, 4.2, 0.32, k * 0.3 - 0.3));

  // 2: playing along. One layer joins every two bars, so the ear settles in.
  for (const h of HOPS) {
    if (h.heard) notes.push({ on: 'lead', t: h.t, midi: h.midi, len: BEAT * 1.4, vel: 0.5, pan: 0 });
  }
  for (let b = 0; b < 8; b++) {
    chord(b, 0.34);
    for (const beat of b < 2 ? [0] : [0, 1.5, 2.5, 3.5]) add('bass', 10 + b, beat, roots[b % 4], b < 2 ? 3.5 : 0.8, 0.5);
    if (b >= 2) for (const beat of [0, 1, 2, 3]) add('kick', 10 + b, beat, 0, 1, beat % 2 ? 0.5 : 0.7);
    if (b >= 4) for (let e = 0; e < 8; e++) add('hat', 10 + b, e / 2 + 0.02 * (e % 2), 0, 0.2, e % 2 ? 0.3 : 0.14, 0.25);
    if (b >= 4) for (let s = 0; s < 8; s++) add('pluck', 10 + b, s / 2, loop[b % 4][(s * 2) % 5] + 12, 0.8, 0.13, s % 2 ? 0.6 : -0.6);
  }

  // 3: the gap. Bar 18 holds nothing at all. Bar 19: a heartbeat (and a riser, made in film-sound).
  for (const beat of [0, 0.4, 2, 2.4]) add('sub', 19, beat, 33, 0.6, beat % 1 ? 0.35 : 0.5);

  // 4: surprise
  add('sub', 20, 0, 28, 5, 0.75);
  const lead = [[0, 83], [0.75, 81], [1.5, 78], [2.5, 86], [3.5, 83], [4, 81], [5.5, 76], [6.5, 78], [7.25, 81]];
  const lead2 = [[0, 88], [1.5, 86], [2.5, 83], [3, 81], [4, 83], [4.75, 86], [5.5, 90], [6.5, 88]];
  for (let b = 0; b < 8; b++) {
    const bar = AT.surprise + b;
    const last = b === 7;
    loop[b % 4].forEach((m, k) => add('pad', bar, 0, m + 2, 4.3, 0.34, (k - 2) * 0.35));
    for (const beat of [0, 0.75, 1.5, 2.5, 3.25]) add('bass', bar, beat, roots[b % 4] + 2, 0.7, 0.62);
    for (const beat of last ? [0, 1] : [0, 1, 2, 3]) add('kick', bar, beat, 0, 1, 0.95);
    for (const beat of last ? [1] : [1, 3]) add('clap', bar, beat, 0, 0.5, 0.5);
    if (!last) for (let s = 0; s < 16; s++) add('hat', bar, s / 4, 0, 0.12, [0.3, 0.1, 0.22, 0.1][s % 4], s % 2 ? 0.4 : -0.3);
    for (let s = 0; s < (last ? 8 : 16); s++) {
      add('pluck', bar, s / 4, loop[b % 4][[0, 2, 4, 1, 3][s % 5]] + 14, 0.6, 0.15, Math.sin(s) * 0.8);
    }
  }
  [lead, lead2, lead, lead2].forEach((phrase, k) => {
    for (const [beat, midi] of phrase) {
      if (k === 3 && beat > 5) continue;
      add('lead', AT.surprise + k * 2, beat, midi, 1.1, 0.42);
    }
  });

  // 5: it clicks. G major, arriving home exactly when the picture does.
  const home = [[48, 55, 59, 64], [50, 57, 62, 66], [52, 59, 62, 67], [43, 50, 59, 62, 67, 74], [48, 55, 62, 64], [43, 50, 59, 62, 67]];
  home.forEach((c, b) => c.forEach((m, k) => add('pad', AT.click + b, 0, m, b === 5 ? 6 : 4.4, b === 3 ? 0.42 : 0.3, k * 0.25 - 0.5)));
  const slow = [[0, 0, 76], [0, 2, 74], [0, 3, 71], [1, 0, 74], [1, 2, 78], [1, 3, 74], [2, 0, 79], [2, 1.5, 78], [2, 3, 74]];
  for (const [b, beat, midi] of slow) add('pluck', AT.click + b, beat, midi, 3, 0.34, beat * 0.15 - 0.2);
  [67, 71, 74, 79, 83, 86, 91].forEach((m, k) => add('bell', AT.seen, k * 0.125, m, 5, 0.3 - k * 0.025, k * 0.2 - 0.6));
  add('sub', AT.seen, 0, 31, 4, 0.5);
  // the old phrase, once more, now at home in the new key
  for (const [beat, midi] of PHRASE.slice(0, 4)) add('bell', 32, beat, midi + 5 - 12, 3, 0.2, 0.2);
  add('bell', 33, 0, 79, 6, 0.24);
  return notes.filter((n) => n.vel > 0).sort((a, b) => a.t - b.t);
}

export const NOTES = compose();
