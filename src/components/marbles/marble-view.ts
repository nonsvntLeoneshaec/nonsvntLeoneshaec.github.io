/** Draws /marbles/ with the shapes of the front page: dots, rings and see-through patches of colour. */
import { HALF, RADIUS, TOP, type Bar, type Hopper, type Path } from './marble-physics';

const TAU = Math.PI * 2;

export interface Palette { hero: string[]; bg: string; surface: string; text: string; muted: string; line: string; dark: boolean }
export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string) => css.getPropertyValue(name).trim();
  return {
    hero: [1, 2, 3, 4, 5].map((n) => get(`--hero-${n}`)),
    bg: get('--color-bg'), surface: get('--color-surface'), text: get('--color-text'), muted: get('--color-text-muted'), line: get('--color-border-strong'),
    dark: matchMedia('(prefers-color-scheme: dark)').matches,
  };
}

export interface Camera { x: number; y: number; scale: number } // the world point in the middle of the canvas

interface Ring { x: number; y: number; c: number; t: number; size: number }
interface Stain { x: number; y: number; w: number; h: number; c: number; t: number }

export class MarbleView {
  colors = readPalette();
  camera: Camera = { x: 0, y: 500, scale: 0.6 };
  width = 0;
  height = 0;
  calm = false; // reduced motion: nothing travels, bars only light up
  private rings: Ring[] = [];
  private stains: Stain[] = [];
  private struck = new Map<string, { t: number; power: number }>(); // when each bar last rang
  private lastRing = new Map<string, number>();

  constructor(private canvas: HTMLCanvasElement, private ctx: CanvasRenderingContext2D) {}

  fit() {
    const box = this.canvas.getBoundingClientRect();
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.width = box.width;
    this.height = box.height;
    this.canvas.width = Math.round(box.width * ratio);
    this.canvas.height = Math.round(box.height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  px(x: number, y: number) {
    const { camera: c } = this;
    return { x: (x - c.x) * c.scale + this.width / 2, y: (y - c.y) * c.scale + this.height / 2 };
  }
  world(x: number, y: number) {
    const { camera: c } = this;
    return { x: (x - this.width / 2) / c.scale + c.x, y: (y - this.height / 2) / c.scale + c.y };
  }

  forget() {
    this.rings = [];
    this.stains = [];
    this.struck.clear();
    this.lastRing.clear();
  }

  /** A landing. Rings and patches of one bar keep their distance in time, so nothing flickers. */
  strike(key: string, x: number, y: number, c: number, power: number, t: number) {
    const last = this.lastRing.get(key) ?? -9;
    if (t - last < 0.42 && t >= last) return;
    this.lastRing.set(key, t);
    this.struck.set(key, { t, power });
    if (this.calm) return;
    this.rings.push({ x, y, c, t, size: 34 + power * 70 });
    const k = (Math.sin(x * 12.9 + y * 4.1) + 1) / 2;
    this.stains.push({ x: x + (k - 0.5) * 60, y: y + (0.5 - k) * 40, w: 70 + k * 120 * power + 40 * power, h: 60 + (1 - k) * 110 * power, c, t });
    if (this.stains.length > 36) this.stains.shift();
  }

  background(t: number) {
    const { ctx, colors, camera, width: w, height: h } = this;
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, w, h);
    this.stains = this.stains.filter((s) => t - s.t < 8 && t >= s.t - 1);
    for (const s of this.stains) {
      const age = Math.max(0, t - s.t);
      const p = this.px(s.x, s.y);
      ctx.globalAlpha = Math.min(1, age / 0.5) * (1 - age / 8) * (colors.dark ? 0.2 : 0.15);
      ctx.fillStyle = colors.hero[s.c];
      ctx.fillRect(p.x - (s.w * camera.scale) / 2, p.y - (s.h * camera.scale) / 2, s.w * camera.scale, s.h * camera.scale);
    }
    // the dot field is pinned to the world, so a tower scrolls past it
    const step = 18;
    const shift = ((((h / 2 - camera.y * camera.scale) % step) + step) % step) - step;
    ctx.globalAlpha = colors.dark ? 0.17 : 0.14;
    ctx.fillStyle = colors.text;
    ctx.beginPath();
    for (let y = shift; y < h + step; y += step) {
      for (let x = (w / 2) % step; x < w; x += step) {
        ctx.moveTo(x + 1, y);
        ctx.arc(x, y, 1, 0, TAU);
      }
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  dots(place: (i: number) => { x: number; y: number } | null, strength: (i: number) => number) {
    const { ctx, colors, camera } = this;
    const r = Math.max(1, 2.6 * camera.scale);
    ctx.fillStyle = colors.text;
    for (let i = 0; i < 1200; i++) {
      const at = place(i);
      if (!at) break;
      const p = this.px(at.x, at.y);
      if (p.y < -5 || p.y > this.height + 5) continue;
      ctx.globalAlpha = Math.max(0, strength(i));
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Where a marble let go now would travel. */
  trail(path: Path, strong: boolean) {
    const every = 11; // steps between dots
    const count = Math.floor(Math.min(path.data.length / 4 - 1, 1500) / every);
    this.dots((i) => (i < count ? { x: path.data[(i + 1) * every * 4], y: path.data[(i + 1) * every * 4 + 1] } : null), (i) => (strong ? 0.62 : 0.34) * (1 - i / count) ** 0.7);
  }

  bar(key: string, b: Bar, c: number, t: number, look: 'full' | 'waiting' | 'picked') {
    const { ctx, colors, camera } = this;
    const a = this.px(b.x1, b.y1);
    const z = this.px(b.x2, b.y2);
    const hit = this.struck.get(key);
    const age = hit && t >= hit.t ? t - hit.t : 9;
    const glow = hit ? Math.min(1, age / 0.06) * Math.exp(-age * 2.6) * hit.power : 0;
    const thick = Math.max(4, HALF * 2 * camera.scale);
    const long = Math.hypot(z.x - a.x, z.y - a.y) || 1;
    const sway = this.calm ? 0 : Math.sin(age * 44) * Math.exp(-age * 5) * (hit?.power ?? 0) * 7 * camera.scale;
    const mid = { x: (a.x + z.x) / 2 - ((z.y - a.y) / long) * sway * 2, y: (a.y + z.y) / 2 + ((z.x - a.x) / long) * sway * 2 };
    const draw = () => {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(mid.x, mid.y, z.x, z.y);
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    ctx.strokeStyle = colors.hero[c];
    if (glow > 0.02) {
      ctx.globalAlpha = glow * 0.4;
      ctx.lineWidth = thick + 16 * camera.scale + 8;
      draw();
    }
    if (look === 'picked') {
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = thick + 12;
      draw();
    }
    ctx.globalAlpha = look === 'waiting' ? 0.32 : 1;
    ctx.lineWidth = thick;
    draw();
    ctx.globalAlpha = 1;
    if (look === 'picked') {
      for (const e of [a, z]) {
        ctx.fillStyle = colors.bg;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 7, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  ripples(t: number) {
    const { ctx, colors, camera } = this;
    this.rings = this.rings.filter((r) => t - r.t < 1.1 && t >= r.t - 1);
    ctx.lineWidth = 2;
    for (const r of this.rings) {
      const u = Math.max(0, (t - r.t) / 1.1);
      const p = this.px(r.x, r.y);
      ctx.strokeStyle = colors.hero[r.c];
      for (const lag of [0, 0.22]) {
        const v = (u - lag) / (1 - lag);
        if (v <= 0) continue;
        ctx.globalAlpha = (1 - v) ** 2 * (lag ? 0.4 : 0.75);
        ctx.beginPath();
        ctx.arc(p.x, p.y, (8 + r.size * (1 - (1 - v) ** 2.4)) * camera.scale + 2, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** `past(k)`: where the marble was k steps of 0.028 s ago. */
  marble(past: (k: number) => { x: number; y: number }, c: number, fade: number) {
    if (this.calm) return;
    const { ctx, colors, camera } = this;
    const color = c < 0 ? colors.text : colors.hero[c];
    const r = Math.max(4, RADIUS * camera.scale);
    ctx.fillStyle = color;
    for (let k = 9; k > 0; k--) {
      const q = past(k);
      const p = this.px(q.x, q.y);
      ctx.globalAlpha = fade * 0.3 * (1 - k / 10);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * (1 - k * 0.075), 0, TAU);
      ctx.fill();
    }
    const q = past(0);
    const p = this.px(q.x, q.y);
    ctx.globalAlpha = fade;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = colors.bg;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = fade * 0.8;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x - r * 0.32, p.y - r * 0.34, r * 0.26, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** Dots around the opening count the beats to the next marble. */
  hopper(h: Hopper, beat: number, picked: boolean) {
    const { ctx, colors } = this;
    const p = this.px(h.x, TOP);
    const R = Math.max(17, 27 * this.camera.scale);
    const now = ((beat % h.every) + h.every) % h.every;
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.bg;
    ctx.strokeStyle = colors.text;
    ctx.lineWidth = picked ? 3.5 : 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, R, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colors.text;
    const grow = this.calm ? 1 : 0.35 + (0.65 * now) / h.every; // the next marble, coming up
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(4, RADIUS * this.camera.scale) * grow, 0, TAU);
    ctx.fill();
    for (let i = 0; i < h.every; i++) {
      const a = -Math.PI / 2 + (i / h.every) * TAU;
      ctx.globalAlpha = this.calm || i <= now ? 1 : 0.28;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * (R + 8), p.y + Math.sin(a) * (R + 8), 2.6, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
