/** Old tunes for one marble. Melody: note and length in beats. All of them are out of copyright. */
export interface Song {
  title: string;
  by: string;
  beat: number; // seconds
  voice: number;
  pickup: number; // beats before the first chord
  melody: { midi: number; beats: number }[];
  chords: string[][];
  chordBeats: number; // length of each chord
  round: number; // a second marble may start this many beats later; 0 when the tune is not a round
  loops: boolean; // the chords repeat under the round
}

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(name: string) {
  const [, letter, sign, octave] = /^([A-G])([#b]?)(\d)$/.exec(name)!;
  return 12 * (Number(octave) + 1) + STEP[letter] + (sign === '#' ? 1 : sign === 'b' ? -1 : 0);
}
/** "E4 F4:2 G4:.5": a note, then its length in beats when it is not one. */
const line = (text: string) => text.trim().split(/\s+/).map((w) => {
  const [name, beats] = w.split(':');
  return { midi: midi(name), beats: beats ? Number(beats) : 1 };
});
const short = (text: string, beats: number) => text.trim().split(/\s+/).map((n) => (n.includes(':') ? n : `${n}:${beats}`)).join(' ');
const chords = (text: string) => text.trim().split(/\s*\|\s*/).map((c) => c.split(/\s+/));

const [G, C, D, Em] = ['G2 D3 B3', 'C3 G3 E4', 'D3 A3 F#4', 'E3 B3 G4'];

export const SONGS: Song[] = [
  {
    title: 'Auld Lang Syne', by: 'Scottish folk tune', beat: 0.62, voice: 3, pickup: 1, round: 0, loops: false, chordBeats: 4,
    melody: line(`
      D4 G4:1.5 G4:.5 G4 B4 A4:1.5 G4:.5 A4 B4 G4:1.5 G4:.5 B4 D5 E5:3
      E5 D5:1.5 B4:.5 B4 G4 A4:1.5 G4:.5 A4 B4 G4:1.5 E4:.5 E4 D4 G4:3
      E5 D5:1.5 B4:.5 B4 G4 A4:1.5 G4:.5 A4 E5 D5:1.5 B4:.5 B4 D5 E5:3
      E5 D5:1.5 B4:.5 B4 G4 A4:1.5 G4:.5 A4 B4 G4:1.5 E4:.5 E4 D4 G4:4`),
    chords: chords(`${G}|${D}|${G}|${C}|${G}|${D}|${Em}|${G}|${G}|${D}|${G}|${C}|${G}|${D}|${Em}|${G}`),
  },
  {
    title: 'Frère Jacques', by: 'French round', beat: 0.5, voice: 1, pickup: 0, round: 8, loops: true, chordBeats: 4,
    melody: line(`
      G4 A4 B4 G4 G4 A4 B4 G4 B4 C5 D5:2 B4 C5 D5:2
      D5:.5 E5:.5 D5:.5 C5:.5 B4 G4 D5:.5 E5:.5 D5:.5 C5:.5 B4 G4 G4 D4 G4:2 G4 D4 G4:2`),
    chords: chords('G2 D3 G3'),
  },
  {
    title: 'Canon in D', by: 'Johann Pachelbel', beat: 0.66, voice: 2, pickup: 0, round: 8, loops: true, chordBeats: 1,
    melody: line(`
      F#5 E5 D5 C#5 B4 A4 B4 C#5
      D5 C#5 B4 A4 G4 F#4 G4 E4
      ${short('D4 F#4 A4 G4 F#4 D4 F#4 E4 D4 B3 D4 A4 G4 B4 A4 G4', 0.5)}
      ${short('F#4 D4 E4 C#5 D5 F#5 A5 A4 B4 G4 A4 F#4 D4 D5 D5:.75 C#5:.25', 0.5)}
      ${short('D5 C#5 D5 D4 C#4 A4 E4 F#4 D4 D5 C#5 B4 C#5 F#5 A5 B5 G5 F#5 E5 G5 F#5 E5 D5 C#5 B4 A4 G4 F#4 E4 G4 F#4 E4', 0.25)}
      ${short('D4 E4 F#4 G4 A4 E4 A4 G4 F#4 B4 A4 G4 A4 G4 F#4 E4 D4 B3 B4 C#5 D5 C#5 B4 A4 G4 F#4 E4 B4 A4 B4 A4 G4', 0.25)}
      F#4:2 F#5:2 G5:2 E5:2 D5:4`),
    chords: chords('D3 A3 F#4|A2 E3 C#4|B2 F#3 D4|F#2 C#3 A3|G2 D3 B3|D3 A3 F#4|G2 D3 B3|A2 E3 C#4'),
  },
  {
    title: 'Ode to Joy', by: 'Ludwig van Beethoven', beat: 0.46, voice: 0, pickup: 0, round: 0, loops: false, chordBeats: 2,
    melody: line(`
      B4 B4 C5 D5 D5 C5 B4 A4 G4 G4 A4 B4 B4:1.5 A4:.5 A4:2
      B4 B4 C5 D5 D5 C5 B4 A4 G4 G4 A4 B4 A4:1.5 G4:.5 G4:2
      A4 A4 B4 G4 A4 B4:.5 C5:.5 B4 G4 A4 B4:.5 C5:.5 B4 A4 G4 A4 D4:2
      B4 B4 C5 D5 D5 C5 B4 A4 G4 G4 A4 B4 A4:1.5 G4:.5 G4:4`),
    chords: chords([G, G, D, D, G, G, D, D, G, G, D, D, Em, Em, D, G, D, G, D, G, D, Em, Em, D, G, G, D, D, Em, C, D, G].join('|')),
  },
];
