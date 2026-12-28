/** A tune is nothing but its link: bars and hoppers packed after the #, where no server sees them. No words. */
import { FLOOR, HALF_WIDTH, MAX_LENGTH, lengthOf, type Bar, type Hopper } from './marble-physics';

export interface Tune { mood: number; strict: boolean; hoppers: Hopper[]; bars: Bar[] }

export const MAX_BARS = 40;
export const MAX_HOPPERS = 4;
export const EVERY = [2, 3, 4, 5, 6, 8];
export const MOODS = 4;
export const VOICES = 4;
const PREFIX = 'v1.';
const WIDE = 3 * HALF_WIDTH;
const TALL = 2 * FLOOR;

export function pack(t: Tune) {
  const bytes = new DataView(new ArrayBuffer(3 + t.hoppers.length * 4 + t.bars.length * 8));
  let at = 0;
  const byte = (v: number) => bytes.setUint8(at++, v);
  const word = (v: number) => {
    bytes.setInt16(at, v);
    at += 2;
  };
  byte(t.mood);
  byte(t.strict ? 1 : 0);
  byte(t.hoppers.length);
  for (const h of t.hoppers) {
    word(h.x);
    byte(h.every);
    byte(h.voice);
  }
  for (const b of t.bars) [b.x1, b.y1, b.x2, b.y2].forEach(word);
  let raw = '';
  new Uint8Array(bytes.buffer).forEach((b) => (raw += String.fromCharCode(b)));
  return PREFIX + btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Anyone can write a link by hand, so everything is checked. Returns null for anything odd. */
export function unpack(hash: string): Tune | null {
  const body = hash.replace(/^#/, '');
  if (!body.startsWith(PREFIX) || body.length > 700) return null;
  try {
    const raw = atob(body.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/'));
    const v = new DataView(Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer);
    const [mood, strict, count] = [v.getUint8(0), v.getUint8(1), v.getUint8(2)];
    const rest = v.byteLength - 3 - count * 4;
    if (mood >= MOODS || strict > 1 || count < 1 || count > MAX_HOPPERS || rest < 0 || rest % 8 || rest / 8 > MAX_BARS) return null;
    const hoppers: Hopper[] = [];
    for (let i = 0; i < count; i++) {
      const h = { x: v.getInt16(3 + i * 4), every: v.getUint8(5 + i * 4), voice: v.getUint8(6 + i * 4) };
      if (Math.abs(h.x) > WIDE || !EVERY.includes(h.every) || h.voice >= VOICES) return null;
      hoppers.push(h);
    }
    const bars: Bar[] = [];
    for (let i = 3 + count * 4; i < v.byteLength; i += 8) {
      const b = { x1: v.getInt16(i), y1: v.getInt16(i + 2), x2: v.getInt16(i + 4), y2: v.getInt16(i + 6) };
      const long = lengthOf(b);
      if (Math.abs(b.x1) > WIDE || Math.abs(b.x2) > WIDE || Math.min(b.y1, b.y2) < -100 || Math.max(b.y1, b.y2) > TALL) return null;
      if (long < 10 || long > MAX_LENGTH + 4) return null;
      bars.push(b);
    }
    return { mood, strict: strict === 1, hoppers, bars };
  } catch {
    return null;
  }
}
