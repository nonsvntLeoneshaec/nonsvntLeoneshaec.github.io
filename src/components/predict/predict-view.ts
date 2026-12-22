/**
 * Drawing for /predict/: a calm lattice of dots that ripples wherever the page guessed wrong, the
 * visitor's trail, and the page's guess about the next quarter second. Also draws the portrait.
 *
 * Safety: ripples swell and fade smoothly and start at most every 0.4 s, so nothing flashes.
 * With reduced motion the lattice stays still; only the trail and the guess follow the pointer.
 */
import type { Point, Sample } from './predict-model';

interface Ripple { x: number; y: number; born: number; strength: number; color: string }
interface Shard { x: number; y: number; vx: number; vy: number; born: number; size: number; angle: number; color: string }

export interface Frame {
  now: number;
  pointer: Point | null;
  trail: Sample[];
  path: Point[];
  spread: number;
  /** 0–1, smoothed */
  surprise: number;
  demo: boolean;
  /** Name tags for the dot and the guess, 0–1 (shown while the visitor is learning the game). */
  labels: number;
}

const GAP = 26;
const RIPPLE_SPEED = 230;
const RIPPLE_LIFE = 2.4;
const TRAIL = 50;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export class PredictView {
  width = 0;
  height = 0;
  /** Pixels per model unit. */
  unit = 1;
  still = false;
  private ctx: CanvasRenderingContext2D;
  private canvas: HTMLCanvasElement;
  private ripples: Ripple[] = [];
  private shards: Shard[] = [];
  private palette: string[] = [];
  private ink = '#18181b';
  private paper = '#fcfcfb';
  private dot = '#d4d4ce';
  private nextColor = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.readColors();
    this.resize();
  }

  readColors() {
    const cs = getComputedStyle(this.canvas);
    const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
    this.palette = [1, 2, 3, 4, 5].map((i) => v(`--hero-${i}`, '#8a8a8a'));
    this.ink = v('--color-text', '#18181b');
    this.paper = v('--color-bg', '#fcfcfb');
    this.dot = v('--color-border-strong', '#d4d4ce');
  }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = box.width;
    this.height = box.height;
    this.unit = Math.max(1, Math.min(box.width, box.height));
    this.canvas.width = Math.round(box.width * dpr);
    this.canvas.height = Math.round(box.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  clear() {
    this.ripples = [];
    this.shards = [];
  }

  /** A wrong guess: a ripple from where you really went, and shards of the broken prediction. */
  miss(sample: Sample, now: number) {
    if (this.still) return;
    const x = sample.x * this.unit;
    const y = sample.y * this.unit;
    const strength = clamp01(sample.surprise);
    const color = this.palette[this.nextColor++ % this.palette.length];
    this.ripples.push({ x, y, born: now, strength, color });
    if (this.ripples.length > 7) this.ripples.shift();
    if (!sample.guess) return;
    const gx = sample.guess.x * this.unit;
    const gy = sample.guess.y * this.unit;
    const away = Math.atan2(gy - y, gx - x);
    for (let i = 0; i < 7; i++) {
      const a = away + (Math.random() - 0.5) * 1.6;
      const v = 40 + Math.random() * 130;
      this.shards.push({
        x: gx, y: gy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, born: now,
        size: 4 + Math.random() * 9, angle: Math.random() * 3,
        color: this.palette[(this.nextColor + i) % this.palette.length],
      });
    }
  }

  draw(f: Frame) {
    const { ctx, width, height, unit } = this;
    ctx.clearRect(0, 0, width, height);
    this.ripples = this.ripples.filter((r) => f.now - r.born < RIPPLE_LIFE);
    this.shards = this.shards.filter((s) => f.now - s.born < 1.3);
    this.drawLattice(f);

    ctx.lineCap = 'butt'; // round caps would show as beads where the see-through segments overlap
    const fade = f.demo ? 0.55 : 1;

    // where you have been, with a hair line to where the page thought you would be
    const trail = f.trail.slice(-TRAIL);
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1];
      const b = trail[i];
      if (Math.hypot(a.x - b.x, a.y - b.y) > 0.6) continue; // re-entered somewhere else
      const k = i / trail.length;
      if (b.guess && b.surprise > 0.3 && i % 2 === 0) {
        ctx.globalAlpha = 0.5 * k * clamp01(b.surprise) * fade;
        ctx.strokeStyle = this.palette[1];
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(b.x * unit, b.y * unit);
        ctx.lineTo(b.guess.x * unit, b.guess.y * unit);
        ctx.stroke();
      }
      ctx.globalAlpha = k * k * fade;
      ctx.strokeStyle = this.ink;
      ctx.lineWidth = 1 + 3.5 * k;
      ctx.beginPath();
      ctx.moveTo(a.x * unit, a.y * unit);
      ctx.lineTo(b.x * unit, b.y * unit);
      ctx.stroke();
    }

    const tip = trail[trail.length - 1];
    if (f.pointer && tip && Math.hypot(tip.x - f.pointer.x, tip.y - f.pointer.y) < 0.6) {
      ctx.globalAlpha = fade;
      ctx.strokeStyle = this.ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(tip.x * unit, tip.y * unit);
      ctx.lineTo(f.pointer.x * unit, f.pointer.y * unit);
      ctx.stroke();
    }

    // the guess: circles that widen as the page gets less sure
    if (f.pointer) {
      f.path.forEach((p, i) => {
        const k = (i + 1) / f.path.length;
        ctx.globalAlpha = (0.42 - 0.3 * k) * fade;
        ctx.fillStyle = this.palette[4];
        ctx.beginPath();
        ctx.arc(p.x * unit, p.y * unit, 3 + Math.min(0.16, f.spread) * unit * k, 0, Math.PI * 2);
        ctx.fill();
      });
      const end = f.path[f.path.length - 1];
      if (end) {
        ctx.globalAlpha = 0.9 * fade;
        ctx.strokeStyle = this.palette[4];
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(end.x * unit, end.y * unit, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = fade;
      ctx.fillStyle = this.ink;
      ctx.beginPath();
      ctx.arc(f.pointer.x * unit, f.pointer.y * unit, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (f.labels > 0 && f.pointer) {
      const end = f.path[f.path.length - 1];
      // the two tags sit on opposite sides, so they do not cover each other
      const guessRight = !end || end.x >= f.pointer.x;
      this.tag('You', f.pointer, this.ink, guessRight ? -1 : 1, f.labels);
      if (end) this.tag("The page's guess", end, this.palette[4], guessRight ? 1 : -1, f.labels);
    }

    for (const s of this.shards) {
      const age = f.now - s.born;
      const drag = (1 - Math.exp(-2.5 * age)) / 2.5;
      ctx.save();
      ctx.globalAlpha = 0.85 * (1 - age / 1.3) * fade;
      ctx.translate(s.x + s.vx * drag, s.y + s.vy * drag);
      ctx.rotate(s.angle + age);
      ctx.fillStyle = s.color;
      ctx.fillRect(-s.size / 2, -s.size / 3, s.size, s.size * 0.66);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  private tag(text: string, at: Point, color: string, side: 1 | -1, alpha: number) {
    const { ctx } = this;
    ctx.font = '700 15px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const w = ctx.measureText(text).width + 20;
    const x = at.x * this.unit + (side > 0 ? 16 : -16 - w);
    const left = Math.min(this.width - w - 4, Math.max(4, x));
    const top = Math.min(this.height - 32, Math.max(4, at.y * this.unit - 13));
    ctx.globalAlpha = 0.9 * alpha;
    ctx.fillStyle = this.paper;
    ctx.fillRect(left, top, w, 26);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(left, top, 4, 26);
    ctx.fillStyle = this.ink; // the palette colors are too light for small text
    ctx.textBaseline = 'middle';
    ctx.fillText(text, left + 11, top + 14);
  }

  private drawLattice(f: Frame) {
    const { ctx, width, height, unit } = this;
    const calm = 1 - clamp01(f.surprise);
    const halo = f.pointer ? 50 + 170 * calm : 0;
    const px = (f.pointer?.x ?? 0) * unit;
    const py = (f.pointer?.y ?? 0) * unit;
    const x0 = (width % GAP) / 2;
    const y0 = (height % GAP) / 2;
    for (let gy = y0; gy <= height; gy += GAP) {
      for (let gx = x0; gx <= width; gx += GAP) {
        let ox = 0;
        let oy = 0;
        let lift = 0;
        let color = this.dot;
        for (const r of this.ripples) {
          const age = f.now - r.born;
          const dx = gx - r.x;
          const dy = gy - r.y;
          const d = Math.hypot(dx, dy) || 1;
          const off = (d - RIPPLE_SPEED * age) / 34;
          if (off > 2.5 || off < -2.5) continue;
          const life = Math.min(1, age * 6) * (1 - age / RIPPLE_LIFE);
          const amp = r.strength * life * Math.exp(-off * off);
          ox += (dx / d) * amp * 15;
          oy += (dy / d) * amp * 15;
          if (amp > lift) {
            lift = amp;
            if (amp > 0.06) color = r.color;
          }
        }
        let size = 2.2 + 6 * lift;
        ctx.globalAlpha = 0.75;
        if (halo && lift < 0.06) {
          const near = 1 - Math.hypot(gx - px, gy - py) / halo;
          if (near > 0) {
            // the better the page knows you, the wider this quiet glow
            color = this.palette[0];
            size += 2.4 * near * calm;
            ctx.globalAlpha = 0.3 + 0.5 * near;
          }
        }
        ctx.fillStyle = color;
        ctx.fillRect(gx + ox - size / 2, gy + oy - size / 2, size, size);
      }
    }
  }
}

/** The keepsake: the whole path, every wrong guess as a ray, and the run's surprise as a barcode. */
export function drawPortrait(canvas: HTMLCanvasElement, samples: Sample[], score: number, name: string, url: string) {
  if (samples.length === 0) return;
  const xs = samples.map((s) => s.x);
  const ys = samples.map((s) => s.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const W = 1200;
  const box = { x: 130, y: 130, w: W - 260, h: 0 };
  // the picture is as tall as the drawing needs, within reason
  box.h = Math.min(960, Math.max(460, (box.w * (maxY - minY)) / Math.max(0.1, maxX - minX)));
  const base = box.y + box.h + 130; // everything below the drawing hangs from here
  const H = base + 410;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const colors = ['#3b82f6', '#34d399', '#fbbf24', '#f43f5e'];
  const heat = (s: number) => colors[Math.min(3, Math.floor(clamp01(s) * 4))];

  ctx.fillStyle = '#111214';
  ctx.fillRect(0, 0, W, H);
  const scale = Math.min(box.w / Math.max(0.1, maxX - minX), box.h / Math.max(0.1, maxY - minY));
  const X = (x: number) => box.x + box.w / 2 + (x - (minX + maxX) / 2) * scale;
  const Y = (y: number) => box.y + box.h / 2 + (y - (minY + maxY) / 2) * scale;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, base);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  for (const s of samples) {
    if (!s.guess || !s.moving) continue;
    const c = heat(s.surprise);
    ctx.globalAlpha = 0.2 + 0.3 * clamp01(s.surprise);
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(X(s.x), Y(s.y));
    ctx.lineTo(X(s.guess.x), Y(s.guess.y));
    ctx.stroke();
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = c;
    const r = 1.5 + 4 * clamp01(s.surprise);
    ctx.fillRect(X(s.guess.x) - r / 2, Y(s.guess.y) - r / 2, r, r);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = '#ecece9';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  samples.forEach((s, i) => {
    const prev = samples[i - 1];
    if (!prev || Math.hypot(s.x - prev.x, s.y - prev.y) > 0.6) ctx.moveTo(X(s.x), Y(s.y));
    else ctx.lineTo(X(s.x), Y(s.y));
  });
  ctx.stroke();
  ctx.restore();

  const bars = 98;
  for (let i = 0; i < bars; i++) {
    const from = Math.floor((i / bars) * samples.length);
    const part = samples.slice(from, Math.max(from + 1, Math.floor(((i + 1) / bars) * samples.length)));
    const mean = part.reduce((a, s) => a + s.surprise, 0) / part.length;
    const h = 6 + 84 * clamp01(mean);
    ctx.fillStyle = heat(mean);
    ctx.fillRect(110 + i * 10, base + 110 - h, 6, h);
  }

  const font = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ecece9';
  ctx.font = `800 150px ${font}`;
  const figure = `${Math.round(score * 100)}%`;
  ctx.fillText(figure, 102, base + 275);
  const after = 102 + ctx.measureText(figure).width + 32;
  ctx.font = `700 46px ${font}`;
  ctx.fillText(name, after, base + 220);
  ctx.fillStyle = '#a1a1aa';
  ctx.font = `400 32px ${font}`;
  ctx.fillText('unpredictable, over 30 seconds', after, base + 270);
  ctx.font = `400 26px ${font}`;
  ctx.fillText(url, 110, base + 345);
}
