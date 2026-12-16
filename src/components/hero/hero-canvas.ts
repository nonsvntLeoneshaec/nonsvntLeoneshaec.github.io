/**
 * Generative hero animation built on three research motifs, about 12 s each, cross-faded:
 *   0. Suppression  — a Mondrian mask (as in continuous flash suppression) hides a grating whose
 *                     contrast rises until it breaks into view, then fades until it is suppressed again
 *                     (the tracking-CFS cycle).
 *   1. Prediction   — particles drift through a flow field, each drawing its predicted path. Now and
 *                     then one is pushed off course, and the prediction error spreads out as a ripple.
 *   2. Repetition   — a steady beat of rings. Repeats grow weaker (repetition suppression) until a
 *                     rare oddball arrives.
 *
 * Safety: nothing flashes (rings and patches change smoothly, far below 3 Hz). Reduced motion gets
 * one still frame. Drawing stops when the canvas is off screen or the tab is hidden.
 * Colors come from CSS custom properties (--hero-1 … --hero-5, --color-accent, --color-text),
 * so the design can change the palette without touching this file.
 */

export const HERO_EVENT = 'hero:event';

export type HeroEventKind = 'ripple' | 'pulse' | 'oddball' | 'breakthrough' | 'suppressed' | 'scene';

export interface HeroEventDetail {
  kind: HeroEventKind;
  /** Position on the canvas, 0–1. */
  x: number;
  y: number;
  /** 0–1 */
  strength: number;
  /** Scene index for kind "scene". */
  scene?: number;
}

export const SCENE_NAMES = ['Suppression', 'Prediction', 'Repetition'] as const;

const SCENE_SECONDS = 12;
const FADE_SECONDS = 2;
const SHUFFLE_SECONDS = 2.6;
const BEAT_SECONDS = 0.8;
const ODDBALL_EVERY = 7;
const HISTORY_LENGTH = 14;

interface Patch {
  x: number; y: number; w: number; h: number;
  tx: number; ty: number; tw: number; th: number;
  color: number;
}

interface Particle {
  x: number; y: number; vx: number; vy: number;
  /** Velocity before the last push: drawn as the (now wrong) prediction. */
  ghost?: { vx: number; vy: number; until: number };
}

interface Ring {
  x: number; y: number; born: number; life: number;
  maxR: number; alpha: number; width: number; color: string; scene: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (k: number) => k * k * (3 - 2 * k);
const easeOut = (k: number) => 1 - (1 - k) ** 3;

export function startHero(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const mask = document.createElement('canvas');
  const mctx = mask.getContext('2d')!;
  const grating = document.createElement('canvas');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const darkScheme = window.matchMedia('(prefers-color-scheme: dark)');

  let w = 0;
  let h = 0;
  let dpr = 1;
  let palette: string[] = [];
  let accent = '#1d4ed8';
  let ink = '#18181b';

  let patches: Patch[] = [];
  let particles: Particle[] = [];
  let rings: Ring[] = [];

  let raf = 0;
  let running = false;
  let onScreen = true;
  let t = 0; // animation clock in seconds (only advances while running)
  let lastFrame = 0;
  let lastShuffle = 0;
  let lastBeat = 0;
  let beatCount = 0;
  const beatHistory: { strength: number; oddball: boolean }[] = [];
  let nextPush = 1;
  let lastScene = -1;

  // tracking-CFS state
  let contrast = 0.1;
  let rising = true;
  let visibility = 0;

  const emit = (detail: HeroEventDetail) =>
    window.dispatchEvent(new CustomEvent<HeroEventDetail>(HERO_EVENT, { detail }));

  function readColors() {
    const cs = getComputedStyle(canvas);
    const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
    palette = [1, 2, 3, 4, 5].map((i) => v(`--hero-${i}`, '#8a8a8a'));
    accent = v('--color-accent', '#1d4ed8');
    ink = v('--color-text', '#18181b');
  }

  /** Where the grating and the beat sit: right of the text on wide screens, upper middle on narrow. */
  function focus() {
    const wide = w >= 720;
    return {
      x: wide ? w * 0.72 : w * 0.5,
      y: wide ? h * 0.5 : h * 0.3,
      r: Math.min(w, h) * (wide ? 0.17 : 0.14),
    };
  }

  function buildPatches() {
    const s = Math.max(w, h);
    const count = Math.max(40, Math.min(130, Math.round((w * h) / 8000)));
    patches = Array.from({ length: count }, () => {
      const pw = rand(0.04, 0.15) * s;
      const ph = rand(0.04, 0.15) * s;
      const x = rand(-pw / 2, w - pw / 2);
      const y = rand(-ph / 2, h - ph / 2);
      return { x, y, w: pw, h: ph, tx: x, ty: y, tw: pw, th: ph, color: Math.floor(rand(0, 5)) };
    });
  }

  function reshuffle(fraction: number) {
    const s = Math.max(w, h);
    for (const p of patches) {
      if (Math.random() > fraction) continue;
      p.tw = rand(0.04, 0.15) * s;
      p.th = rand(0.04, 0.15) * s;
      p.tx = rand(-p.tw / 2, w - p.tw / 2);
      p.ty = rand(-p.th / 2, h - p.th / 2);
    }
  }

  function buildParticles() {
    const count = w < 720 ? 30 : 48;
    particles = Array.from({ length: count }, () => ({
      x: rand(0, w), y: rand(0, h), vx: rand(-20, 20), vy: rand(-20, 20),
    }));
  }

  function buildGrating() {
    const { r } = focus();
    const size = Math.max(2, Math.ceil(r * 2 * dpr));
    grating.width = size;
    grating.height = size;
    const g = grating.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, r * 2, r * 2);
    const cycles = 3.5;
    g.fillStyle = ink;
    for (let x = 0; x < r * 2; x += 1) {
      g.globalAlpha = 0.5 + 0.5 * Math.cos(((x - r) / (r * 2)) * cycles * 2 * Math.PI);
      g.fillRect(x, 0, 1.2, r * 2);
    }
    // Gaussian-like envelope → a Gabor patch
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-in';
    const env = g.createRadialGradient(r, r, 0, r, r, r);
    env.addColorStop(0, 'rgba(0,0,0,1)');
    env.addColorStop(0.5, 'rgba(0,0,0,0.65)');
    env.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = env;
    g.fillRect(0, 0, r * 2, r * 2);
    g.globalCompositeOperation = 'source-over';
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = rect.width;
    h = rect.height;
    for (const c of [canvas, mask]) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    readColors();
    buildPatches();
    buildParticles();
    buildGrating();
    rings = [];
    if (!running) drawStill();
  }

  function sceneWeights(time: number) {
    const local = time % (SCENE_SECONDS * 3);
    const index = Math.floor(local / SCENE_SECONDS);
    const into = local - index * SCENE_SECONDS;
    const weights = [0, 0, 0];
    weights[index] = 1;
    if (into > SCENE_SECONDS - FADE_SECONDS) {
      const k = smooth((into - (SCENE_SECONDS - FADE_SECONDS)) / FADE_SECONDS);
      weights[index] = 1 - k;
      weights[(index + 1) % 3] = k;
    }
    return { weights, index };
  }

  // ---------- Scene 0: suppression ----------
  function updateSuppression(dt: number, active: boolean) {
    const ease = 1 - Math.exp(-dt * 1.8);
    for (const p of patches) {
      p.x += (p.tx - p.x) * ease;
      p.y += (p.ty - p.y) * ease;
      p.w += (p.tw - p.w) * ease;
      p.h += (p.th - p.h) * ease;
    }
    if (t - lastShuffle > SHUFFLE_SECONDS) {
      lastShuffle = t;
      reshuffle(0.35);
    }

    contrast += (rising ? 0.16 : -0.2) * dt;
    const { x, y } = focus();
    if (rising && contrast >= 0.85) {
      rising = false;
      if (active) emit({ kind: 'breakthrough', x: x / w, y: y / h, strength: 1 });
    } else if (!rising && contrast <= 0.2) {
      rising = true;
      if (active) emit({ kind: 'suppressed', x: x / w, y: y / h, strength: 0.5 });
    }
    contrast = Math.min(1, Math.max(0, contrast));
    const target = rising ? 0 : 1;
    visibility += (target - visibility) * (1 - Math.exp(-dt * 2.2));
  }

  function drawSuppression(weight: number) {
    const c = ctx!;
    const { x, y, r } = focus();

    // the grating underneath
    c.save();
    c.globalAlpha = weight * (0.25 + 0.75 * contrast);
    c.translate(x, y);
    c.rotate(t * 0.06);
    c.drawImage(grating, -r, -r, r * 2, r * 2);
    c.restore();

    // the Mondrian mask on top, with a soft hole where the grating breaks through
    mctx.clearRect(0, 0, w, h);
    mctx.globalCompositeOperation = 'source-over';
    for (const p of patches) {
      mctx.globalAlpha = 0.62;
      mctx.fillStyle = palette[p.color];
      mctx.fillRect(p.x, p.y, p.w, p.h);
    }
    if (visibility > 0.01) {
      mctx.globalCompositeOperation = 'destination-out';
      mctx.globalAlpha = 1;
      const hole = mctx.createRadialGradient(x, y, 0, x, y, r * (0.4 + 1.4 * visibility));
      hole.addColorStop(0, `rgba(0,0,0,${0.95 * visibility})`);
      hole.addColorStop(1, 'rgba(0,0,0,0)');
      mctx.fillStyle = hole;
      mctx.fillRect(0, 0, w, h);
      mctx.globalCompositeOperation = 'source-over';
    }
    c.save();
    c.globalAlpha = weight * 0.9;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(mask, 0, 0);
    c.restore();
  }

  // ---------- Scene 1: prediction ----------
  function updatePrediction(dt: number, active: boolean) {
    const speed = Math.min(w, h) * 0.06;
    for (const p of particles) {
      const angle = Math.sin(p.x * 0.004 + t * 0.25) * 1.3 + Math.cos(p.y * 0.005 - t * 0.18) * 1.1;
      const ease = 1 - Math.exp(-dt * 0.8);
      p.vx += (Math.cos(angle) * speed - p.vx) * ease;
      p.vy += (Math.sin(angle) * speed - p.vy) * ease;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < -20) p.x = w + 20;
      if (p.x > w + 20) p.x = -20;
      if (p.y < -20) p.y = h + 20;
      if (p.y > h + 20) p.y = -20;
    }
    if (t >= nextPush) {
      nextPush = t + rand(0.7, 1.4);
      const p = particles[Math.floor(rand(0, particles.length))];
      if (!p) return;
      p.ghost = { vx: p.vx, vy: p.vy, until: t + 1.4 };
      const turn = rand(Math.PI / 3, Math.PI * 0.75) * (Math.random() < 0.5 ? -1 : 1);
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      const vx = p.vx * cos - p.vy * sin;
      const vy = p.vx * sin + p.vy * cos;
      p.vx = vx * 1.8;
      p.vy = vy * 1.8;
      const error = Math.abs(turn) / Math.PI;
      rings.push({
        x: p.x, y: p.y, born: t, life: 1.8, maxR: Math.min(w, h) * (0.08 + 0.12 * error),
        alpha: 0.9, width: 1.6, color: accent, scene: 1,
      });
      if (active) emit({ kind: 'ripple', x: p.x / w, y: p.y / h, strength: 0.4 + 0.6 * error });
    }
  }

  function drawPrediction(weight: number) {
    const c = ctx!;
    const look = 0.9; // seconds ahead
    c.save();
    c.lineCap = 'round';
    for (const [i, p] of particles.entries()) {
      // predicted path
      c.globalAlpha = weight * 0.6;
      c.strokeStyle = palette[i % palette.length];
      c.lineWidth = 1.6;
      c.setLineDash([3, 5]);
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x + p.vx * look, p.y + p.vy * look);
      c.stroke();

      // the old prediction that turned out wrong
      if (p.ghost && p.ghost.until > t) {
        const fade = (p.ghost.until - t) / 1.4;
        c.globalAlpha = weight * 0.7 * fade;
        c.strokeStyle = accent;
        c.setLineDash([2, 4]);
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(p.x + p.ghost.vx * look, p.y + p.ghost.vy * look);
        c.stroke();
      }

      c.setLineDash([]);
      c.globalAlpha = weight * 0.9;
      c.fillStyle = ink;
      c.beginPath();
      c.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // ---------- Scene 2: repetition ----------
  function updateRepetition(active: boolean) {
    if (t - lastBeat < BEAT_SECONDS) return;
    lastBeat = t;
    beatCount += 1;
    const { x, y, r } = focus();
    const position = beatCount % ODDBALL_EVERY;
    if (position === 0) {
      rings.push({ x, y, born: t, life: 2.4, maxR: r * 2.8, alpha: 1, width: 6, color: accent, scene: 2 });
      beatHistory.push({ strength: 1, oddball: true });
      if (active) emit({ kind: 'oddball', x: x / w, y: y / h, strength: 1 });
    } else {
      const strength = 0.9 * 0.8 ** (position - 1); // each repeat a little weaker
      rings.push({
        x, y, born: t, life: 1.9, maxR: r * 1.9, alpha: strength, width: 4,
        color: palette[position % palette.length], scene: 2,
      });
      beatHistory.push({ strength, oddball: false });
      if (active) emit({ kind: 'pulse', x: x / w, y: y / h, strength });
    }
    if (beatHistory.length > HISTORY_LENGTH) beatHistory.shift();
  }

  function drawRepetitionCore(weight: number) {
    const c = ctx!;
    const { x, y, r } = focus();
    const sinceBeat = (t - lastBeat) / BEAT_SECONDS;
    const breath = 1 + 0.08 * Math.exp(-sinceBeat * 4);
    c.save();
    c.globalAlpha = weight * 0.85;
    c.fillStyle = ink;
    c.beginPath();
    c.arc(x, y, r * 0.09 * breath, 0, Math.PI * 2);
    c.fill();

    // a clock face of recent beats: bar length = response strength, so repetition
    // suppression shows as shrinking bars and the oddball as a long accent bar
    c.lineCap = 'round';
    c.lineWidth = Math.max(3, r * 0.05);
    const inner = r * 0.45;
    beatHistory.forEach((beat, i) => {
      const age = beatHistory.length - 1 - i;
      const angle = -Math.PI / 2 - age * ((Math.PI * 2) / HISTORY_LENGTH);
      const len = r * 0.55 * beat.strength;
      c.globalAlpha = weight * (0.25 + 0.75 * (1 - age / HISTORY_LENGTH));
      c.strokeStyle = beat.oddball ? accent : palette[i % palette.length];
      c.beginPath();
      c.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
      c.lineTo(x + Math.cos(angle) * (inner + len), y + Math.sin(angle) * (inner + len));
      c.stroke();
    });
    c.restore();
  }

  function drawRings(weights: number[]) {
    const c = ctx!;
    rings = rings.filter((ring) => t - ring.born < ring.life);
    c.save();
    for (const ring of rings) {
      const k = (t - ring.born) / ring.life;
      c.globalAlpha = weights[ring.scene] * ring.alpha * (1 - k);
      c.strokeStyle = ring.color;
      c.lineWidth = ring.width;
      c.beginPath();
      c.arc(ring.x, ring.y, ring.maxR * easeOut(k), 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }

  // ---------- loop ----------
  function frame(now: number) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    t += dt;

    const { weights, index } = sceneWeights(t);
    if (index !== lastScene) {
      lastScene = index;
      emit({ kind: 'scene', x: 0.5, y: 0.5, strength: 1, scene: index });
    }

    updateSuppression(dt, weights[0] > 0.5);
    if (weights[1] > 0) updatePrediction(dt, weights[1] > 0.5);
    if (weights[2] > 0) updateRepetition(weights[2] > 0.5);

    ctx!.clearRect(0, 0, w, h);
    if (weights[0] > 0.001) drawSuppression(weights[0]);
    if (weights[1] > 0.001) drawPrediction(weights[1]);
    if (weights[2] > 0.001) drawRepetitionCore(weights[2]);
    drawRings(weights);

    raf = requestAnimationFrame(frame);
  }

  /** One calm frame: the suppression scene mid-breakthrough. Used for reduced motion and before start. */
  function drawStill() {
    if (w === 0) return;
    ctx!.clearRect(0, 0, w, h);
    const saved = { contrast, visibility };
    contrast = 0.8;
    visibility = 0.55;
    drawSuppression(1);
    contrast = saved.contrast;
    visibility = saved.visibility;
  }

  function shouldRun() {
    return onScreen && document.visibilityState === 'visible' && !reduceMotion.matches;
  }

  function sync() {
    const want = shouldRun();
    if (want && !running) {
      running = true;
      lastFrame = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!want && running) {
      running = false;
      cancelAnimationFrame(raf);
      if (reduceMotion.matches) drawStill();
    }
  }

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(canvas);
  const intersection = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    sync();
  });
  intersection.observe(canvas);
  const onColorScheme = () => {
    readColors();
    buildGrating();
    if (!running) drawStill();
  };
  document.addEventListener('visibilitychange', sync);
  reduceMotion.addEventListener('change', sync);
  darkScheme.addEventListener('change', onColorScheme);

  resize();
  sync();

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    intersection.disconnect();
    document.removeEventListener('visibilitychange', sync);
    reduceMotion.removeEventListener('change', sync);
    darkScheme.removeEventListener('change', onColorScheme);
  };
}
