/** The beach, built from the shapes of the front page: overlapping colour patches, rings and dots. */
const TAU = Math.PI * 2;

export interface Palette { hero: string[]; bg: string; surface: string; text: string; accent: string; dark: boolean }

export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string) => css.getPropertyValue(name).trim();
  return {
    hero: [1, 2, 3, 4, 5].map((n) => get(`--hero-${n}`)),
    bg: get('--color-bg'), surface: get('--color-surface'), text: get('--color-text'), accent: get('--color-accent'),
    dark: matchMedia('(prefers-color-scheme: dark)').matches,
  };
}

interface Patch { x: number; w: number; h: number; c: number; a: number; phase: number }
const ROWS = 13;
const dice = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};

const rows: Patch[][] = (() => {
  const r = dice(4711);
  return Array.from({ length: ROWS }, (_, k) => {
    const size = 0.05 + 0.13 * (k / ROWS);
    const out: Patch[] = [];
    for (let x = -0.15; x < 1.15; x += size * (0.35 + r() * 0.5)) {
      const u = r();
      out.push({ x, w: size * (0.6 + r() * 0.9), h: 0.7 + r() * 0.9, c: u < 0.62 ? 0 : u < 0.8 ? 4 : u < 0.95 ? 3 : 1, a: 0.2 + r() * 0.35, phase: r() * TAU });
    }
    return out;
  });
})();
const clouds = (() => {
  const r = dice(99);
  return Array.from({ length: 13 }, () => ({ x: r() * 1.3 - 0.15, y: r() * 0.75, w: 0.07 + r() * 0.17, h: 0.05 + r() * 0.12, c: Math.floor(r() * 5), a: 0.07 + r() * 0.13, v: 0.002 + r() * 0.004 }));
})();

/** Where the water ends right now, as a fraction of the height. */
export const waterline = (t: number) => 0.765 + 0.012 * Math.sin(t * 0.55) + 0.006 * Math.sin(t * 0.23 + 1);

export function drawShore(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, p: Palette) {
  const horizon = h * 0.42;
  const sunX = w * 0.72;
  const line = waterline(t) * h;
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, w, h);

  // sky: a warm band at the horizon and slow colour patches for clouds
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, `${p.hero[2]}00`);
  sky.addColorStop(1, p.hero[2]);
  ctx.globalAlpha = p.dark ? 0.16 : 0.3;
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);
  for (const c of clouds) {
    const x = (((c.x + t * c.v + 0.3) % 1.6) + 1.6) % 1.6 - 0.3;
    ctx.globalAlpha = c.a;
    ctx.fillStyle = p.hero[c.c];
    ctx.fillRect(x * w, c.y * horizon, c.w * w, c.h * h);
  }

  // the sun: rings that widen and fade, a disc half under the horizon
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, horizon);
  ctx.clip();
  const R = Math.min(w, h) * 0.13;
  for (let k = 0; k < 7; k++) {
    const g = (k + ((t * 0.12) % 1)) / 7;
    ctx.globalAlpha = (1 - g) * 0.55;
    ctx.strokeStyle = p.hero[k % 2 ? 1 : 2];
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sunX, horizon, R * (1 + g * 2.6), 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.hero[2];
  ctx.beginPath();
  ctx.arc(sunX, horizon, R, 0, TAU);
  ctx.fill();
  ctx.restore();

  // sea: rows of patches, larger and livelier towards the beach
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  ctx.lineTo(w, horizon);
  ctx.lineTo(w, line);
  for (let x = w; x > -12; x -= 12) ctx.lineTo(x, line + Math.sin(x * 0.012 + t * 0.5) * 6 + Math.sin(x * 0.031 - t * 0.35) * 3);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = p.hero[0];
  ctx.globalAlpha = p.dark ? 0.24 : 0.2;
  ctx.fillRect(0, horizon, w, h);
  const deep = h * 0.8 - horizon;
  rows.forEach((row, k) => {
    const near = (k + 0.5) / ROWS;
    const y = horizon + deep * near ** 1.7;
    const tall = deep * (0.03 + 0.13 * near);
    for (const q of row) {
      const x = (q.x + Math.sin(t * 0.18 + q.phase) * 0.012 * (0.4 + near)) * w;
      const bob = Math.sin(t * 0.8 + q.phase + k) * tall * 0.3;
      const mid = Math.abs(x + (q.w * w) / 2 - sunX);
      const lit = mid < R * (0.5 + near * 0.9) && q.phase > 1.8; // the sun's path on the water
      ctx.globalAlpha = q.a * (lit ? 1.5 : 1);
      ctx.fillStyle = p.hero[lit ? (q.phase > 4 ? 1 : 2) : q.c];
      ctx.fillRect(x, y + bob - tall / 2, q.w * w, tall * q.h);
    }
  });
  ctx.restore();

  // foam, then sand as a dot field
  ctx.fillStyle = p.dark ? p.text : '#ffffff';
  for (let x = -20, k = 0; x < w + 20; k++) {
    const len = 16 + ((k * 37) % 41);
    const y = line + Math.sin(x * 0.012 + t * 0.5) * 6 + Math.sin(x * 0.031 - t * 0.35) * 3;
    ctx.globalAlpha = 0.35 + 0.3 * Math.sin(k * 1.7 + t * 0.7) ** 2;
    ctx.fillRect(x, y - 3, len, 5 + (k % 3) * 2);
    x += len * 0.8;
  }
  const step = 18;
  for (let y = Math.floor((h * 0.74) / step) * step; y < h + step; y += step) {
    for (let x = step / 2; x < w; x += step) {
      const edge = line + Math.sin(x * 0.012 + t * 0.5) * 6 + Math.sin(x * 0.031 - t * 0.35) * 3 + 12;
      if (y < edge) continue;
      ctx.globalAlpha = Math.min(0.75, 0.25 + (y - edge) / (h * 0.25));
      ctx.fillStyle = p.hero[2];
      ctx.beginPath();
      ctx.arc(x, y, 1.9, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
