/** The map: land as coloured dots, currents as drifting strokes, bottles as lines and points. */
import { CELL, COLS, ROWS } from './ocean-map';
import { flow, isLand, landAt, wrap, type Spot } from './drift';
import type { Palette } from './shore-view';

const TAU = Math.PI * 2;
const TOP = 74;
const BOTTOM = -60;
const MOTES = 620;

export interface Swarm { x: Float32Array; end: Float32Array; stride: number; count: number; days: Uint16Array; ashore: Uint8Array; every: number }

export class SeaMap {
  w = 0;
  h = 0;
  scale = 1; // pixels per degree
  lon = 160; // the middle of the view
  lift = 0;
  private strip: HTMLCanvasElement | null = null;
  private motes = Array.from({ length: MOTES }, () => ({ lon: 0, lat: 0, age: Math.random() * 5, u: 0, v: 0 }));

  constructor() {
    for (const m of this.motes) this.reborn(m);
  }

  private reborn(m: { lon: number; lat: number }) {
    do {
      m.lon = Math.random() * 360 - 180;
      m.lat = BOTTOM + Math.random() * (TOP - BOTTOM);
    } while (landAt(m.lon, m.lat));
  }

  resize(w: number, h: number, dpr: number, p: Palette) {
    this.w = w;
    this.h = h;
    this.scale = Math.max(w / 360, Math.min(h * 0.66, 470) / (TOP - BOTTOM));
    // the dots take their colours from large overlapping patches, like the front page
    let s = 2024;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const patches = Array.from({ length: 70 }, () => ({ x: r() * 250, y: r() * 90, w: 8 + r() * 20, h: 6 + r() * 14, c: Math.floor(r() * 5) }));
    const strip = (this.strip = document.createElement('canvas'));
    const k = this.scale * dpr;
    strip.width = Math.round(360 * k);
    strip.height = Math.round((TOP - BOTTOM) * k);
    const ctx = strip.getContext('2d')!;
    const size = strip.width / COLS;
    for (let j = 0; j < ROWS; j++) {
      const lat = 90 - CELL / 2 - j * CELL;
      if (lat > TOP || lat < BOTTOM) continue;
      for (let i = 0; i < COLS; i++) {
        if (!isLand(i, j)) continue;
        const patch = patches.find((q) => i >= q.x && i < q.x + q.w && j >= q.y && j < q.y + q.h);
        ctx.globalAlpha = patch ? (p.dark ? 0.75 : 0.8) : 0.32;
        ctx.fillStyle = patch ? p.hero[patch.c] : p.text;
        ctx.beginPath();
        ctx.arc((i + 0.5) * size, (TOP - lat) * k, size * 0.33, 0, TAU);
        ctx.fill();
      }
    }
  }

  private get top() {
    return Math.max(this.h * 0.12, this.h * 0.45 - ((TOP - BOTTOM) * this.scale) / 2) - this.lift;
  }

  /** Moves the map up so that a place is not hidden by the panel below, or back down without one. */
  clear(p: Spot | null, dt: number) {
    const y = p ? this.project(p)[1] + this.lift : 0;
    this.lift += (Math.max(0, y - this.h * (this.w < 640 ? 0.2 : 0.36)) - this.lift) * Math.min(1, dt * 4);
  }

  project({ lon, lat }: Spot): [number, number] {
    return [this.w / 2 + wrap(wrap(lon) - this.lon) * this.scale, this.top + (TOP - lat) * this.scale];
  }

  at(x: number, y: number): Spot {
    return { lon: wrap(wrap(this.lon + (x - this.w / 2) / this.scale)), lat: Math.max(BOTTOM, Math.min(TOP, TOP - (y - this.top) / this.scale)) };
  }

  /** Eases the view so that a place stays comfortably on screen. */
  follow(p: Spot, dt: number, always = false) {
    const off = wrap(p.lon - this.lon);
    const room = (this.w / this.scale) * 0.32;
    const want = always ? off : Math.abs(off) > room ? off - Math.sign(off) * room : 0;
    this.lon = wrap(this.lon + want * Math.min(1, dt * 2.5));
  }

  draw(ctx: CanvasRenderingContext2D, dt: number, p: Palette) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.globalAlpha = p.dark ? 0.1 : 0.07;
    ctx.fillStyle = p.hero[0];
    ctx.fillRect(0, 0, this.w, this.h);

    ctx.strokeStyle = p.hero[0];
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.4;
    for (const m of this.motes) {
      m.age += dt;
      if (m.age > 5) {
        m.age = 0;
        this.reborn(m);
      }
      const [u, v] = flow(m.lon, m.lat);
      m.lon = wrap(m.lon + u * dt * 14);
      m.lat += v * dt * 14;
      if (landAt(m.lon, m.lat) || m.lat > TOP || m.lat < BOTTOM) {
        m.age = 0;
        this.reborn(m);
        continue;
      }
      const [x, y] = this.project(m);
      if (x < -20 || x > this.w + 20) continue;
      const long = 9 * this.scale;
      ctx.globalAlpha = Math.sin((m.age / 5) * Math.PI) * 0.55;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - u * long, y + v * long);
      ctx.stroke();
    }

    if (this.strip) {
      const width = 360 * this.scale;
      const height = (TOP - BOTTOM) * this.scale;
      ctx.globalAlpha = 1;
      let x = this.w / 2 - (this.lon + 180) * this.scale;
      while (x > 0) x -= width;
      for (; x < this.w; x += width) ctx.drawImage(this.strip, x, this.top, width, height);
    }
  }

  /** `upTo` is a position along the path, counted in points and fractions. */
  path(ctx: CanvasRenderingContext2D, path: Spot[], upTo: number, color: string, alpha = 1, width = 3): Spot {
    const end = Math.max(0, Math.min(path.length - 1, upTo));
    const i = Math.floor(end);
    const a = path[i];
    const b = path[Math.min(path.length - 1, i + 1)];
    const tip = { lon: wrap(a.lon + wrap(b.lon - a.lon) * (end - i)), lat: a.lat + (b.lat - a.lat) * (end - i) };
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    let last: number | null = null;
    for (let k = 0; k <= i + 1; k++) {
      const [x, y] = this.project(k <= i ? path[k] : tip);
      if (last === null || Math.abs(x - last) > 90 * this.scale) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      last = x;
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    return tip;
  }

  rings(ctx: CanvasRenderingContext2D, p: Spot, color: string, t: number, moving = true) {
    const [x, y] = this.project(p);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const g = moving ? (t * 0.4 + k / 3) % 1 : (k + 1) / 4;
      ctx.globalAlpha = (1 - g) * 0.9;
      ctx.beginPath();
      ctx.arc(x, y, 5 + g * 26, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, TAU);
    ctx.fill();
  }

  /** Everything within `radius` km of a place; it looks wider near the poles, as it should on this map. */
  circle(ctx: CanvasRenderingContext2D, c: Spot, radius: number, color: string) {
    const r = Math.PI / 180;
    const d = radius / 6371;
    const [cx] = this.project(c);
    ctx.beginPath();
    for (let k = 0; k <= 72; k++) {
      const b = (k / 72) * TAU;
      const lat = Math.asin(Math.sin(c.lat * r) * Math.cos(d) + Math.cos(c.lat * r) * Math.sin(d) * Math.cos(b));
      const dl = Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(c.lat * r), Math.cos(d) - Math.sin(c.lat * r) * Math.sin(lat));
      const [x, y] = [cx + (dl / r) * this.scale, this.top + (TOP - lat / r) * this.scale];
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  swarm(ctx: CanvasRenderingContext2D, s: Swarm, day: number, colors: string[]) {
    const size = Math.max(2.2, this.scale * 0.95);
    for (let n = 0; n < s.count; n++) {
      const home = s.ashore[n] === 1 && day >= s.days[n];
      if (home) {
        const [x, y] = this.project({ lon: s.end[n * 2], lat: s.end[n * 2 + 1] });
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = colors[n % colors.length];
        ctx.beginPath();
        ctx.arc(x, y, size, 0, TAU);
        ctx.fill();
        continue;
      }
      const f = Math.min(day, s.days[n]) / s.every;
      const i = Math.min(s.stride - 2, Math.floor(f));
      const o = (n * s.stride + i) * 2;
      const g = Math.min(1, f - i);
      const lon = s.x[o] + wrap(s.x[o + 2] - s.x[o]) * g;
      const [x, y] = this.project({ lon, lat: s.x[o + 1] + (s.x[o + 3] - s.x[o + 1]) * g });
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = colors[n % colors.length];
      ctx.fillRect(x - size * 0.6, y - size * 0.6, size * 1.2, size * 1.2);
    }
    ctx.globalAlpha = 1;
  }

}
