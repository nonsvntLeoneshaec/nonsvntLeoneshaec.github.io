/** Everything on the island, modelled in code: low-poly shapes baked into one triangle list per model. */
import { HOUSES, PLANTS, height, noise, seeded, smooth } from './night-world';

export type Vec3 = [number, number, number];
/** Floats per vertex: position 3, normal 3, colour 3, glow, sway. */
export const STRIDE = 11;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

class Mesh {
  data: number[] = [];
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private c = 1;
  private s = 0;
  private k = 1;

  /** Everything added next is turned, scaled and moved here. */
  at(x: number, y: number, z: number, turn = 0, scale = 1) {
    [this.ox, this.oy, this.oz, this.c, this.s, this.k] = [x, y, z, Math.cos(turn), Math.sin(turn), scale];
    return this;
  }

  private put(p: Vec3, n: Vec3, col: Vec3, glow: number, sway: number) {
    const { c, s, k } = this;
    this.data.push(
      this.ox + (p[0] * c + p[2] * s) * k, this.oy + p[1] * k, this.oz + (p[2] * c - p[0] * s) * k,
      n[0] * c + n[2] * s, n[1], n[2] * c - n[0] * s, ...col, glow, sway,
    );
  }

  tri(a: Vec3, b: Vec3, c: Vec3, col: Vec3, glow = 0, sway: Vec3 = [0, 0, 0], normals?: [Vec3, Vec3, Vec3]) {
    const n = unit(cross(sub(b, a), sub(c, a)));
    const [na, nb, nc] = normals ?? [n, n, n];
    this.put(a, na, col, glow, sway[0]);
    this.put(b, nb, col, glow, sway[1]);
    this.put(c, nc, col, glow, sway[2]);
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: Vec3, glow = 0) {
    this.tri(a, b, c, col, glow);
    this.tri(a, c, d, col, glow);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, col: Vec3, glow = 0) {
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2];
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, glow);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, glow);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, glow);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, glow);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col, glow);
  }

  /** A tube from a to b; radius 0 at one end makes a cone. */
  tube(a: Vec3, b: Vec3, ra: number, rb: number, seg: number, col: Vec3, glow = 0, sway = 0) {
    const axis = unit(sub(b, a));
    const u = unit(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(axis, u);
    const slope = (ra - rb) / Math.hypot(...sub(b, a));
    const ring = (i: number) => {
      const t = (i / seg) * Math.PI * 2;
      const dir = u.map((q, k) => q * Math.cos(t) + v[k] * Math.sin(t)) as Vec3;
      return {
        a: a.map((q, k) => q + dir[k] * ra) as Vec3,
        b: b.map((q, k) => q + dir[k] * rb) as Vec3,
        n: unit(dir.map((q, k) => q + axis[k] * slope) as Vec3),
      };
    };
    for (let i = 0; i < seg; i++) {
      const p = ring(i);
      const q = ring(i + 1);
      this.tri(p.a, q.a, q.b, col, glow, [0, 0, sway], [p.n, q.n, q.n]);
      this.tri(p.a, q.b, p.b, col, glow, [0, sway, sway], [p.n, q.n, p.n]);
      if (ra > 0) this.tri(a, q.a, p.a, col, glow);
    }
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, seg: number, col: Vec3, glow = 0, sway = 0) {
    const rings = Math.max(4, Math.round(seg * 0.7));
    const at = (i: number, j: number) => {
      const t = (i / seg) * Math.PI * 2;
      const f = (j / rings) * Math.PI;
      const n: Vec3 = [Math.sin(f) * Math.cos(t), Math.cos(f), Math.sin(f) * Math.sin(t)];
      return { p: [x + n[0] * rx, y + n[1] * ry, z + n[2] * rz] as Vec3, n: unit([n[0] / rx, n[1] / ry, n[2] / rz]) };
    };
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < seg; i++) {
        const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        this.tri(a.p, b.p, c.p, col, glow, [sway, sway, sway], [a.n, b.n, c.n]);
        this.tri(a.p, c.p, d.p, col, glow, [sway, sway, sway], [a.n, c.n, d.n]);
      }
    }
  }

  done() {
    return new Float32Array(this.data);
  }
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

/** Where each house's lamp hangs, for the renderer's lights. */
export const LAMPS: Vec3[] = HOUSES.map((h) => {
  const [x, z] = [1.75, 3.0];
  return [h.x + x * Math.cos(h.turn) + z * Math.sin(h.turn), h.y + 2.15, h.z + z * Math.cos(h.turn) - x * Math.sin(h.turn)];
});

function ground(m: Mesh) {
  const step = 1.3;
  const span = 88;
  const grass: Vec3 = [0.13, 0.25, 0.1];
  const moss: Vec3 = [0.24, 0.31, 0.1];
  const sand: Vec3 = [0.5, 0.42, 0.28];
  const dirt: Vec3 = [0.36, 0.27, 0.17];
  // glow −0.25 marks the ground, which never melts away in front of the camera
  const colour = (x: number, z: number, y: number) => {
    let c = mix(grass, moss, noise(x * 0.16, z * 0.16));
    // paths from the middle of the island to every door
    for (const h of HOUSES) {
      const l = h.x * h.x + h.z * h.z;
      const t = Math.max(0, Math.min(0.93, (x * h.x + z * h.z) / l));
      const bend = Math.sin(t * 6 + h.turn * 3) * 2.2 * Math.sin(t * Math.PI);
      const d = Math.hypot(x - h.x * t - (h.z / Math.sqrt(l)) * bend, z - h.z * t + (h.x / Math.sqrt(l)) * bend);
      c = mix(c, dirt, 1 - smooth(0.7, 1.9, d + noise(x, z) * 0.6));
    }
    c = mix(sand, c, smooth(-0.4, 0.9, y));
    // shade under trees and rocks
    for (const p of PLANTS) {
      const d = Math.abs(p.x - x) + Math.abs(p.z - z);
      if (d < 3.4 * p.size) c = shade(c, 0.45 + 0.55 * smooth(0.6, 3.4, d / p.size));
    }
    return shade(c, 0.85 + 0.3 * noise(x * 1.7, z * 1.7));
  };
  const normal = (x: number, z: number): Vec3 =>
    unit([height(x - 0.6, z) - height(x + 0.6, z), 1.2, height(x, z - 0.6) - height(x, z + 0.6)]);
  const n = Math.ceil((span * 2) / step);
  const grid = Array.from({ length: n + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => {
    const x = i * step - span;
    const z = j * step - span;
    const y = height(x, z);
    return { p: [x, y, z] as Vec3, n: normal(x, z), c: colour(x, z, y) };
  }));
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]];
      if (Math.max(a.p[1], b.p[1], c.p[1], d.p[1]) < -2.2) continue; // under water, never seen
      m.tri(a.p, c.p, b.p, mix(a.c, c.c, 0.5), -0.25, [0, 0, 0], [a.n, c.n, b.n]);
      m.tri(a.p, d.p, c.p, mix(a.c, d.c, 0.5), -0.25, [0, 0, 0], [a.n, d.n, c.n]);
    }
  }
  // glow −1 marks water for the shader
  m.quad([-400, -0.9, 400], [400, -0.9, 400], [400, -0.9, -400], [-400, -0.9, -400], [0.03, 0.08, 0.13], -1);
}

function grass(m: Mesh) {
  const rand = seeded(5);
  for (let i = 0; i < 15000; i++) {
    const r = Math.sqrt(rand()) * 55;
    const t = rand() * Math.PI * 2;
    const x = r * Math.cos(t);
    const z = r * Math.sin(t);
    const y = height(x, z);
    if (y < 0.7 || noise(x * 0.2 + 7, z * 0.2) < 0.34) continue;
    if (HOUSES.some((h) => Math.hypot(h.x - x, h.z - z) < 4)) continue;
    const tall = 0.22 + rand() * 0.38;
    const lean = rand() * 6.3;
    const [dx, dz] = [Math.cos(lean) * 0.05, Math.sin(lean) * 0.05];
    const tint = mix([0.16, 0.32, 0.1], [0.4, 0.44, 0.17], rand());
    const up: Vec3 = [0, 1, 0];
    m.tri([x - dx, y - 0.03, z - dz], [x + dx, y - 0.03, z + dz], [x + dz * 3, y + tall, z - dx * 3], tint, 0, [0, 0, 0.8], [up, up, up]);
  }
}

function plants(m: Mesh) {
  for (const p of PLANTS) {
    const y = height(p.x, p.z);
    m.at(p.x, y, p.z, p.turn, p.size);
    const tone = 0.8 + 0.4 * noise(p.x, p.z);
    if (p.kind === 'pine') {
      m.tube([0, -0.3, 0], [0, 1.5, 0], 0.24, 0.17, 6, [0.24, 0.15, 0.09]);
      for (let i = 0; i < 4; i++) {
        const base = 1 + i * 1.15;
        m.tube([0, base, 0], [0.04, base + 2, 0], 1.75 - i * 0.37, 0, 9, shade([0.08, 0.22 + i * 0.022, 0.13], tone), 0, 0.12 + i * 0.12);
      }
    } else if (p.kind === 'round') {
      m.tube([0, -0.3, 0], [0.1, 2.1, 0], 0.25, 0.14, 6, [0.3, 0.2, 0.13]);
      m.ball(0, 3, 0, 1.35, 1.2, 1.35, 9, shade([0.2, 0.32, 0.1], tone), 0, 0.3);
      m.ball(0.85, 2.5, 0.35, 0.85, 0.75, 0.85, 8, shade([0.23, 0.35, 0.12], tone), 0, 0.3);
      m.ball(-0.7, 2.6, -0.5, 0.95, 0.8, 0.9, 8, shade([0.17, 0.29, 0.1], tone), 0, 0.3);
    } else {
      m.ball(0, 0.1, 0, 0.95, 0.65, 0.8, 7, shade([0.3, 0.31, 0.33], tone));
      m.ball(0.7, 0, 0.4, 0.45, 0.35, 0.4, 6, shade([0.35, 0.35, 0.36], tone));
    }
  }
  m.at(0, 0, 0);
}

function houses(m: Mesh) {
  const walls: Vec3[] = [[0.72, 0.62, 0.48], [0.62, 0.66, 0.62], [0.74, 0.55, 0.44], [0.66, 0.62, 0.7], [0.7, 0.66, 0.5]];
  const roofs: Vec3[] = [[0.42, 0.13, 0.1], [0.16, 0.22, 0.36], [0.3, 0.2, 0.13], [0.14, 0.28, 0.27], [0.4, 0.2, 0.1]];
  HOUSES.forEach((h, i) => {
    m.at(h.x, h.y, h.z, h.turn);
    const wood: Vec3 = [0.22, 0.14, 0.09];
    const lit: Vec3 = [1, 0.62, 0.25];
    m.box(0, -0.6, 0, 5, 0.9, 4.2, [0.3, 0.3, 0.31]);
    m.box(0, 0.3, 0, 4.6, 2.4, 3.8, walls[i]);
    for (const x of [-2.3, 2.3]) for (const z of [-1.9, 1.9]) m.box(x, 0.3, z, 0.2, 2.4, 0.2, wood);
    // gables and an overhanging roof
    for (const [x, flip] of [[2.3, false], [-2.3, true]] as const) {
      const [a, b, c]: Vec3[] = [[x, 2.7, 1.9], [x, 2.7, -1.9], [x, 4.5, 0]];
      if (flip) m.tri(b, a, c, walls[i]);
      else m.tri(a, b, c, walls[i]);
    }
    for (const side of [1, -1]) {
      const [e0, e1]: Vec3[] = [[-2.75, 2.35, 2.35 * side], [2.75, 2.35, 2.35 * side]];
      const [r0, r1]: Vec3[] = [[-2.75, 4.62, 0], [2.75, 4.62, 0]];
      const under = (v: Vec3): Vec3 => [v[0], v[1] - 0.16, v[2]];
      if (side > 0) {
        m.quad(e0, e1, r1, r0, roofs[i]);
        m.quad(under(e0), under(e1), e1, e0, wood);
        m.quad(under(r0), under(r1), under(e1), under(e0), wood);
      } else {
        m.quad(e1, e0, r0, r1, roofs[i]);
        m.quad(under(e1), under(e0), e0, e1, wood);
        m.quad(under(r1), under(r0), under(e0), under(e1), wood);
      }
    }
    m.box(-1.3, 3.5, -0.7, 0.6, 1.8, 0.6, [0.36, 0.25, 0.22]);
    m.box(0.55, 0.3, 1.93, 0.95, 1.75, 0.1, wood);
    m.ball(0.88, 1.15, 2.02, 0.06, 0.06, 0.06, 5, [0.8, 0.6, 0.2]);
    m.box(0.55, 0, 2.3, 1.5, 0.28, 0.8, [0.33, 0.33, 0.34]);
    for (const [x, z, w, d] of [[-1.15, 1.92, 1.05, 0.08], [1.3, -1.92, 1, 0.08], [-1.1, -1.92, 1, 0.08], [2.32, 0, 0.08, 1.1], [-2.32, 0.1, 0.08, 1]]) {
      m.box(x, 1.15, z, w, 0.95, d, lit, 0.85);
      const flat = d < w;
      m.box(x, 1.58, z, flat ? w : d + 0.06, 0.07, flat ? d + 0.06 : d, wood);
      m.box(x, 1.15, z, flat ? 0.07 : w + 0.06, 0.95, flat ? d + 0.06 : 0.07, wood);
    }
    // the lamp by the door
    m.tube([1.75, 0, 3], [1.75, 2.5, 3], 0.07, 0.05, 6, [0.1, 0.1, 0.11]);
    m.box(1.75, 1.98, 3, 0.26, 0.34, 0.26, [1, 0.7, 0.32], 1);
    m.tube([1.75, 2.32, 3], [1.75, 2.6, 3], 0.25, 0, 6, [0.1, 0.1, 0.11]);
    // a bit of fence
    for (let k = 0; k < 6; k++) m.box(-3.6, 0, -2.2 + k * 0.95, 0.12, 0.95, 0.12, [0.4, 0.3, 0.2]);
    m.box(-3.6, 0.62, 0.17, 0.07, 0.1, 4.9, [0.4, 0.3, 0.2]);
    m.box(-3.6, 0.3, 0.17, 0.07, 0.1, 4.9, [0.4, 0.3, 0.2]);
  });
  m.at(0, 0, 0);
}

export function island() {
  const m = new Mesh();
  ground(m);
  grass(m);
  plants(m);
  houses(m);
  return m.done();
}

/** The walker: hooded coat, scarf, lantern held out on the right. Faces +z. */
export function walker() {
  const m = new Mesh();
  const coat: Vec3 = [0.62, 0.2, 0.13];
  m.tube([0, 0.22, 0], [0, 1.18, 0], 0.4, 0.2, 12, coat);
  m.tube([0, 0.2, 0], [0, 0.32, 0], 0.41, 0.4, 12, [0.4, 0.12, 0.08]);
  for (const x of [-0.14, 0.14]) m.ball(x, 0.09, 0.04, 0.11, 0.1, 0.17, 7, [0.1, 0.08, 0.07]);
  m.ball(0, 1.17, 0, 0.23, 0.1, 0.23, 10, [0.85, 0.72, 0.45]);
  m.tube([0.05, 1.15, -0.18], [0.16, 0.78, -0.42], 0.08, 0.05, 6, [0.85, 0.72, 0.45]);
  m.ball(0, 1.42, 0.04, 0.21, 0.22, 0.2, 10, [0.85, 0.62, 0.48]);
  m.ball(0, 1.46, -0.03, 0.26, 0.26, 0.24, 10, coat);
  m.tube([0, 1.62, -0.06], [0, 1.86, -0.24], 0.15, 0, 8, coat);
  // −x is the walker's right-hand side when facing +z
  m.tube([-0.2, 1.05, 0], [-0.46, 0.98, 0.34], 0.09, 0.07, 7, coat);
  m.tube([0.2, 1.05, 0], [0.32, 0.66, 0.06], 0.09, 0.07, 7, coat);
  m.ball(-0.47, 0.98, 0.37, 0.07, 0.07, 0.07, 6, [0.85, 0.62, 0.48]);
  m.tube([-0.47, 0.96, 0.4], [-0.47, 0.8, 0.4], 0.012, 0.012, 4, [0.1, 0.1, 0.1]);
  m.tube([-0.47, 0.74, 0.4], [-0.47, 0.84, 0.4], 0.12, 0, 7, [0.12, 0.1, 0.08]);
  m.ball(-0.47, 0.63, 0.4, 0.085, 0.12, 0.085, 8, [1, 0.72, 0.32], 1);
  m.tube([-0.47, 0.46, 0.4], [-0.47, 0.53, 0.4], 0.12, 0.12, 7, [0.12, 0.1, 0.08]);
  return m.done();
}
export const LANTERN: Vec3 = [-0.47, 0.66, 0.42];

/** A firefly, facing +z. About a metre long, so it can be seen from above. */
export function firefly() {
  const m = new Mesh();
  const shell: Vec3 = [0.16, 0.12, 0.1];
  m.ball(0, 0, -0.22, 0.2, 0.18, 0.32, 10, [0.85, 1, 0.3], 1);
  m.ball(0, 0.02, 0.14, 0.17, 0.16, 0.2, 9, shell);
  m.ball(0, 0.03, 0.38, 0.12, 0.11, 0.11, 8, [0.6, 0.2, 0.1]);
  for (const x of [-1, 1]) {
    m.ball(x * 0.34, 0.2, 0, 0.34, 0.02, 0.15, 9, [0.7, 0.8, 0.85], 0.25, 0.5);
    m.tube([x * 0.05, 0.1, 0.45], [x * 0.16, 0.24, 0.62], 0.012, 0.008, 4, shell);
  }
  return m.done();
}

/** A pillar of light, one metre tall. The renderer stretches it. */
export function pillar(col: Vec3) {
  const m = new Mesh();
  m.tube([0, 0, 0], [0, 1, 0], 0.42, 0.42, 14, col, 0.2);
  m.tube([0, 0.995, 0], [0, 1, 0], 0.42, 0, 14, col, 0.45);
  return m.done();
}

/** A sitting cat, facing +z. */
export function cat(fur: Vec3, chest: Vec3) {
  const m = new Mesh();
  const dark = shade(fur, 0.7);
  m.ball(0, 0.27, -0.1, 0.23, 0.27, 0.27, 12, fur);
  m.ball(0, 0.44, 0.04, 0.16, 0.24, 0.16, 11, fur);
  m.ball(0, 0.4, 0.13, 0.1, 0.18, 0.1, 9, chest);
  for (const x of [-0.08, 0.08]) {
    m.tube([x, 0.4, 0.13], [x, 0.04, 0.2], 0.06, 0.045, 7, fur);
    m.ball(x, 0.04, 0.23, 0.055, 0.04, 0.08, 7, chest);
    m.ball(x * 2.3, 0.09, 0.06, 0.07, 0.08, 0.15, 7, dark);
  }
  m.ball(0, 0.75, 0.1, 0.185, 0.16, 0.165, 12, fur);
  m.ball(0, 0.7, 0.23, 0.08, 0.06, 0.06, 8, chest);
  m.ball(0, 0.73, 0.285, 0.02, 0.015, 0.015, 5, [0.8, 0.35, 0.35]);
  for (const x of [-1, 1]) {
    m.tube([x * 0.11, 0.84, 0.08], [x * 0.15, 1.04, 0.07], 0.07, 0, 5, fur);
    m.tube([x * 0.11, 0.85, 0.11], [x * 0.14, 0.99, 0.1], 0.04, 0, 5, [0.8, 0.45, 0.42]);
    m.ball(x * 0.075, 0.78, 0.235, 0.036, 0.042, 0.025, 7, [0.75, 0.95, 0.35], 0.8);
    m.ball(x * 0.075, 0.78, 0.258, 0.012, 0.034, 0.01, 5, [0.01, 0.01, 0.01]);
    for (const y of [0.69, 0.72]) m.tube([x * 0.07, y, 0.26], [x * 0.24, y + (y - 0.7) * 1.5, 0.25], 0.004, 0.002, 3, [0.9, 0.9, 0.9]);
  }
  let from: Vec3 = [0, 0.1, -0.33];
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    const to: Vec3 = [0.36 * Math.sin(t * 2.4), 0.1 + 0.42 * t * t, -0.33 - 0.2 * Math.sin(t * 3)];
    m.tube(from, to, 0.055 - i * 0.002, 0.053 - i * 0.002, 7, i > 6 ? chest : fur, 0, t * 0.3);
    from = to;
  }
  return m.done();
}
