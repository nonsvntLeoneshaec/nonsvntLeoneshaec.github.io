/** A bottle is nothing but its link: everything sits after the # and never reaches a server. No DOM here. */
import type { Spot } from './drift';

export const MAX_TEXT = 240;
export const MAX_NAME = 40;
const MAX_STOPS = 12;

export interface Letter {
  text: string;
  from: string;
  glass: number; // 1 … 5, a colour of the site
  seed: number;
  start: Spot; // the beach it was thrown from
  until: string; // YYYY-MM-DD, or ''
  stops: Spot[]; // beaches of the earlier legs, oldest first
}

const PREFIX = 'v1.';
const tenth = (v: number) => Math.round(v * 100) / 100;
/** Characters, not UTF-16 halves, so an emoji is never cut in two. */
export const clip = (s: string, n: number) => [...s].slice(0, n).join('');

export function seal(l: Letter) {
  const flat = [l.text, l.from, l.glass, l.seed, tenth(l.start.lon), tenth(l.start.lat), l.until, l.stops.slice(-MAX_STOPS).flatMap((s) => [tenth(s.lon), tenth(s.lat)])];
  const bytes = new TextEncoder().encode(JSON.stringify(flat));
  let raw = '';
  bytes.forEach((b) => (raw += String.fromCharCode(b)));
  return PREFIX + btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Anyone can write a link by hand, so everything is checked. Returns null for anything odd. */
export function unseal(hash: string): Letter | null {
  const body = hash.replace(/^#/, '');
  if (!body.startsWith(PREFIX) || body.length > 6000) return null;
  try {
    const raw = atob(body.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/'));
    const flat: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
    if (!Array.isArray(flat) || flat.length !== 8) return null;
    const [text, from, glass, seed, lon, lat, until, stops] = flat;
    const spot = (x: unknown, y: unknown) => typeof x === 'number' && typeof y === 'number' && Math.abs(x) <= 180 && Math.abs(y) <= 90;
    if (typeof text !== 'string' || typeof from !== 'string' || !text.trim()) return null;
    if (![1, 2, 3, 4, 5].includes(glass) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !spot(lon, lat)) return null;
    if (typeof until !== 'string' || (until !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(until))) return null;
    if (!Array.isArray(stops) || stops.length % 2 || stops.length > MAX_STOPS * 2) return null;
    const legs: Spot[] = [];
    for (let i = 0; i < stops.length; i += 2) {
      if (!spot(stops[i], stops[i + 1])) return null;
      legs.push({ lon: stops[i], lat: stops[i + 1] });
    }
    return { text: clip(text, MAX_TEXT), from: clip(from, MAX_NAME), glass, seed, start: { lon, lat }, until, stops: legs };
  } catch {
    return null;
  }
}

/** Every message hums a tune of its own: letters choose the notes, spaces are breaths. −1 is a rest. */
export function tune(text: string) {
  const notes: number[] = [];
  let at = 5;
  for (const c of clip(text, MAX_TEXT)) {
    if (/\s/.test(c)) {
      if (notes.at(-1) !== -1) notes.push(-1);
    } else {
      at = Math.max(0, Math.min(11, at + ((c.codePointAt(0)! * 7) % 5) - 2));
      notes.push(at);
    }
    if (notes.length >= 28) break;
  }
  return notes;
}
