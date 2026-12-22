/**
 * The renderer, in plain WebGL2. Three passes: the solid scene, then a fog pass that marches through drifting
 * noise and scatters every light in it, then the fireflies on top.
 */
import { LAMPS, STRIDE, cat, firefly, island, pillar, walker, type Vec3 } from './night-mesh';
import { CLUE_SD, FLIES, HALF, N } from './night-world';

const LIGHTS = LAMPS.length + 2;
const MAX_CATS = 5;

const SCENE_VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_normal; layout(location=2) in vec3 a_col; layout(location=3) in vec2 a_extra;
uniform mat4 u_vp, u_model; uniform float u_time;
out vec3 v_pos, v_normal, v_col; out float v_glow;
void main(){
  vec4 p = u_model * vec4(a_pos, 1.);
  p.x += sin(u_time*1.3 + p.x*.6 + p.z*.4) * a_extra.y * .13;
  p.z += cos(u_time*1.1 + p.z*.7) * a_extra.y * .07;
  v_pos = p.xyz; v_normal = mat3(u_model) * a_normal; v_col = a_col; v_glow = a_extra.x;
  gl_Position = u_vp * p;
}`;

const SCENE_FS = `#version 300 es
precision highp float;
in vec3 v_pos, v_normal, v_col; in float v_glow;
uniform vec3 u_cam, u_focus, u_skyTop, u_skyLow, u_sunDir, u_sunCol; uniform float u_time, u_seeThrough;
uniform vec3 u_lpos[${LIGHTS}], u_lcol[${LIGHTS}];
out vec4 o;
void main(){
  // leaves and walls between the camera and the walker melt away
  if (u_seeThrough > .5 && v_glow > -.1) {
    vec3 toFocus = u_focus - u_cam; float len = length(toFocus); vec3 dir = toFocus / len;
    float along = dot(v_pos - u_cam, dir);
    float off = length(v_pos - u_cam - dir*along);
    if (along < len - .8 && v_pos.y > u_focus.y - .9) {
      float keep = smoothstep(1.1, 2.7, off);
      if (keep < fract(52.98*fract(dot(floor(gl_FragCoord.xy), vec2(.0671, .00584))))) discard;
    }
  }
  vec3 n = normalize(v_normal), view = normalize(u_cam - v_pos), col;
  if (v_glow < -.5) {
    float calm = exp(-distance(u_cam, v_pos)*.02); // far ripples would only shimmer
    n = normalize(vec3((.05*sin(v_pos.x*1.3 + u_time) + .04*sin(v_pos.z*2.1 - u_time*1.3))*calm, 1., .05*cos(v_pos.z*1.1 + v_pos.x*.4 + u_time*.8)*calm));
    float f = pow(1. - max(dot(n, view), 0.), 4.);
    col = mix(v_col*(u_skyTop*3. + .2*u_sunCol), mix(u_skyTop, u_skyLow, .35), .12 + .75*f);
    col += u_sunCol * pow(max(dot(reflect(-u_sunDir, n), view), 0.), 90.) * 2.;
  } else {
    vec3 light = mix(u_skyLow*.6, u_skyTop + u_skyLow*.5, n.y*.5 + .5) * 1.5;
    light += u_sunCol * max(dot(n, u_sunDir), 0.);
    for (int i = 0; i < ${LIGHTS}; i++) {
      vec3 d = u_lpos[i] - v_pos; float r2 = dot(d, d);
      light += u_lcol[i] * (max(dot(n, d/sqrt(r2 + .001)), 0.)*.85 + .15) / (1. + .16*r2);
    }
    // a cool rim, so shapes stand out from the fog
    light += u_skyTop * pow(1. - max(dot(n, view), 0.), 3.) * .7;
    // the walker's feet darken the ground a little
    float foot = length((v_pos - u_focus).xz); if (v_pos.y < u_focus.y - .85) light *= 1. - .55*smoothstep(.75, .2, foot);
    col = v_col*light + v_col*max(v_glow, 0.)*2.6;
  }
  o = vec4(sqrt(clamp(col*.25, 0., 1.)), 1.);
}`;

const QUAD_VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.-1., 0., 1.); }`;

const FOG_FS = `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler2D u_color, u_depth, u_belief; uniform sampler3D u_noise;
uniform vec2 u_res; uniform vec3 u_cam, u_right, u_up, u_fwd; uniform vec2 u_tan, u_clip;
uniform vec3 u_skyTop, u_skyLow, u_sunDir, u_sunCol, u_fogCol; uniform float u_time, u_fog, u_day, u_glow;
uniform vec3 u_lpos[${LIGHTS}], u_lcol[${LIGHTS}];
uniform vec4 u_clue; uniform float u_clueAge;
out vec4 o;
const int STEPS = 22;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
void main(){
  vec2 uv = gl_FragCoord.xy/u_res, q = uv*2. - 1.;
  vec3 rd = normalize(u_fwd + u_right*q.x*u_tan.x + u_up*q.y*u_tan.y);
  float z = texture(u_depth, uv).r;
  float dist = 2.*u_clip.x*u_clip.y/(u_clip.y + u_clip.x - (z*2. - 1.)*(u_clip.y - u_clip.x)) / dot(rd, u_fwd);
  vec3 c = texture(u_color, uv).rgb; vec3 col = c*c*4.;
  bool sky = z >= 1.;
  if (sky) {
    float h = max(rd.y, 0.);
    col = mix(u_skyLow, u_skyTop, pow(h, .45));
    float s = max(dot(rd, u_sunDir), 0.);
    col += u_sunCol*(smoothstep(.9988, .9993, s)*2.2 + pow(s, 60.)*.35 + pow(s, 8.)*.12);
    vec2 g = vec2(atan(rd.x, rd.z)*90., rd.y*110.), cell = floor(g);
    float star = step(.985, hash(cell))*smoothstep(.16, .03, length(fract(g) - .3 - .4*vec2(hash(cell + 7.), hash(cell + 3.))));
    col += (1. - u_day)*star*smoothstep(.05, .4, h)*(.3 + .7*hash(cell + 1.));
    dist = 170.;
  }
  vec3 hit = u_cam + rd*dist;

  // march through the fog, short steps near the camera and long ones far away
  float reach = min(dist, 95.), trans = 1., jitter = fract(52.9829*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  vec3 glow = vec3(0.); float last = 0.;
  vec3 wind = vec3(u_time*.028, -u_time*.004, u_time*.017);
  for (int i = 0; i < STEPS; i++) {
    float f = (float(i) + jitter)/float(STEPS), t = reach*f*f, dt = max(t - last, .001); last = t;
    vec3 p = u_cam + rd*t;
    vec2 map = texture(u_belief, (p.xz + ${HALF}.)/${2 * HALF}.).rg;
    float above = max(p.y - map.g*16. + 2., 0.);
    float n = texture(u_noise, p*vec3(.021, .05, .021) + wind).r*.62 + texture(u_noise, p*vec3(.083, .17, .083) + wind*2.6).r*.38;
    float d = u_fog*(exp(-above*.2)*1.45 + .12)*(.42 + 2.1*smoothstep(.4, .66, n));
    float step_ = exp(-d*dt);
    vec3 s = u_fogCol*(.35 + 1.1*n) + u_sunCol*(.10 + .5*pow(max(dot(rd, u_sunDir), 0.), 6.));
    for (int k = 0; k < ${LIGHTS}; k++) { vec3 l = u_lpos[k] - p; s += u_lcol[k]*.15/(1. + .5*dot(l, l)); }
    // where the fireflies think the cat is, the fog itself glows
    s += vec3(.17, .25, .02)*map.r*map.r*u_glow*exp(-above*.24);
    glow += trans*(1. - step_)*s;
    trans *= step_;
  }
  col = col*trans + glow;
  if (!sky) {
    float far = exp(-dist*.016);
    col += vec3(.5, .7, .16)*texture(u_belief, (hit.xz + ${HALF}.)/${2 * HALF}.).r*u_glow*.09*far;
    // the meow: a wave of light over every place that fits it (same formula as fits() in night-world.ts)
    if (u_clueAge < 4.) {
      vec2 v = hit.xz - u_clue.xy; float r = max(length(v), 1.);
      float a = atan(v.x, v.y) - u_clue.z; a = atan(sin(a), cos(a))/${CLUE_SD[0].toFixed(3)};
      float e = log(u_clue.w/r)/${CLUE_SD[1].toFixed(3)};
      float front = u_clueAge*34.;
      float wave = exp(-pow((r - front)/3.2, 2.))*exp(-.5*a*a)*1.3;
      float stay = exp(-.5*(a*a + e*e))*smoothstep(0., 6., front - r)*(1. - smoothstep(1.6, 4., u_clueAge));
      col += vec3(1., .56, .16)*(wave*(1. - smoothstep(1.5, 2.6, u_clueAge)) + stay*.55)*far*.36;
    }
  }
  col = 1. - exp(-col*mix(1.8, 1.05, u_day));
  col = pow(col, vec3(.4545));
  col = mix(col, col*col*(3. - 2.*col), mix(.95, .4, u_day));
  col = mix(vec3(dot(col, vec3(.3, .6, .1))), col, 1.22);
  vec2 w = uv - .5; col *= 1. - dot(w, w)*.55;
  o = vec4(col + (hash(gl_FragCoord.xy + u_time) - .5)/200., 1.);
}`;

const FLY_VS = `#version 300 es
layout(location=0) in vec4 a_fly;
uniform mat4 u_vp; uniform vec3 u_cam; uniform float u_px, u_time;
out float v_a; out vec4 v_clip;
void main(){
  gl_Position = u_vp*vec4(a_fly.xyz, 1.); v_clip = gl_Position;
  float d = distance(a_fly.xyz, u_cam);
  gl_PointSize = clamp(u_px*.62/d, u_px*.0065, u_px*.12);
  v_a = (.72 + .28*sin(u_time*1.4 + a_fly.w*40.)) * exp(-d*.0125) * smoothstep(1., 3.5, d);
}`;
const FLY_FS = `#version 300 es
precision highp float;
in float v_a; in vec4 v_clip; uniform sampler2D u_depth; uniform float u_fade; out vec4 o;
void main(){
  float r = length(gl_PointCoord*2. - 1.); if (r > 1.) discard;
  float seen = texture(u_depth, v_clip.xy/v_clip.w*.5 + .5).r >= v_clip.z/v_clip.w*.5 + .5 ? 1. : .22;
  float core = smoothstep(.3, .08, r), halo = pow(1. - r, 2.6);
  o = vec4((vec3(1., .97, .62)*core + vec3(.8, .88, .22)*halo*.62)*v_a*seen*u_fade, 1.);
}`;

type M4 = Float32Array;
const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export interface Frame {
  time: number;
  day: number; // 0 deep night … 1 morning
  cam: Vec3;
  look: Vec3;
  focus: Vec3;
  seeThrough: boolean;
  walker: { x: number; y: number; z: number; turn: number; lean: number } | null;
  lantern: Vec3;
  cats: { x: number; y: number; z: number; turn: number; size: number; kind: number }[];
  catLight: Vec3 | null;
  clue: { x: number; z: number; bearing: number; dist: number; age: number } | null;
  flies: Float32Array; // x, y, z, phase
  flyFade: number;
  dark: number; // 0 … 1: how much of the light is switched off, for the firefly's own flight
  pillars: { x: number; y: number; z: number; tall: number; next: boolean }[];
  bug: { x: number; y: number; z: number; turn: number } | null;
  glow: number;
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export class Renderer {
  private gl: WebGL2RenderingContext;
  private canvas: HTMLCanvasElement;
  private scene: WebGLProgram;
  private fog: WebGLProgram;
  private fly: WebGLProgram;
  private land: { vao: WebGLVertexArrayObject; count: number };
  private person: { vao: WebGLVertexArrayObject; count: number };
  private catModels: { vao: WebGLVertexArrayObject; count: number }[];
  private bug: { vao: WebGLVertexArrayObject; count: number };
  private posts: { vao: WebGLVertexArrayObject; count: number }[];
  private color: WebGLTexture;
  private depth: WebGLTexture;
  private belief: WebGLTexture;
  private noise: WebGLTexture;
  private target: WebGLFramebuffer;
  private flyVao: WebGLVertexArrayObject;
  private flyBuffer: WebGLBuffer;
  private empty: WebGLVertexArrayObject;
  private where = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private w = 0;
  private h = 0;
  scale = 1;
  tanX = 1;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.canvas = canvas;
    this.scene = this.program(SCENE_VS, SCENE_FS);
    this.fog = this.program(QUAD_VS, FOG_FS);
    this.fly = this.program(FLY_VS, FLY_FS);
    this.land = this.model(island());
    this.person = this.model(walker());
    this.catModels = ([
      [[0.85, 0.45, 0.13], [0.95, 0.85, 0.7]], [[0.12, 0.12, 0.14], [0.85, 0.85, 0.85]], [[0.8, 0.78, 0.74], [0.98, 0.96, 0.93]],
      [[0.42, 0.42, 0.46], [0.8, 0.8, 0.82]], [[0.45, 0.28, 0.16], [0.9, 0.75, 0.55]],
    ] as [Vec3, Vec3][]).map(([fur, chest]) => this.model(cat(fur, chest)));
    this.bug = this.model(firefly());
    this.posts = [this.model(pillar([1, 0.72, 0.2])), this.model(pillar([0.45, 0.75, 1]))];
    this.color = this.texture(gl.TEXTURE_2D, gl.LINEAR);
    this.depth = this.texture(gl.TEXTURE_2D, gl.NEAREST);
    this.belief = this.texture(gl.TEXTURE_2D, gl.LINEAR);
    this.noise = this.makeNoise();
    this.target = gl.createFramebuffer()!;
    this.empty = gl.createVertexArray()!;
    this.flyVao = gl.createVertexArray()!;
    this.flyBuffer = gl.createBuffer()!;
    gl.bindVertexArray(this.flyVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, FLIES * 16, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  }

  private program(vs: string, fs: string) {
    const { gl } = this;
    const p = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    this.where.set(p, new Map());
    return p;
  }

  private at(p: WebGLProgram, name: string) {
    const known = this.where.get(p)!;
    if (!known.has(name)) known.set(name, this.gl.getUniformLocation(p, name));
    return known.get(name)!;
  }

  private model(data: Float32Array) {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    [[3, 0], [3, 3], [3, 6], [2, 9]].forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
    });
    return { vao, count: data.length / STRIDE };
  }

  private texture(kind: number, filter: number) {
    const { gl } = this;
    const t = gl.createTexture()!;
    gl.bindTexture(kind, t);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, filter);
    const wrap = kind === gl.TEXTURE_3D ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, wrap);
    if (kind === gl.TEXTURE_3D) gl.texParameteri(kind, gl.TEXTURE_WRAP_R, wrap);
    return t;
  }

  /** Smooth noise that tiles in all three directions: two octaves in a 32³ block. */
  private makeNoise() {
    const { gl } = this;
    const size = 32;
    const grid = (n: number) => Float32Array.from({ length: n ** 3 }, () => Math.random());
    const [a, b] = [grid(8), grid(16)];
    const read = (g: Float32Array, n: number, x: number, y: number, z: number) => {
      const f = (v: number) => {
        const s = (v / size) * n;
        const i = Math.floor(s);
        const t = s - i;
        return [i % n, (i + 1) % n, t * t * (3 - 2 * t)];
      };
      const [[x0, x1, u], [y0, y1, v], [z0, z1, w]] = [f(x), f(y), f(z)];
      const g3 = (i: number, j: number, k: number) => g[(k * n + j) * n + i];
      const row = (j: number, k: number) => g3(x0, j, k) + (g3(x1, j, k) - g3(x0, j, k)) * u;
      const sheet = (k: number) => row(y0, k) + (row(y1, k) - row(y0, k)) * v;
      return sheet(z0) + (sheet(z1) - sheet(z0)) * w;
    };
    const data = new Uint8Array(size ** 3);
    for (let i = 0; i < data.length; i++) {
      const [x, y, z] = [i % size, Math.floor(i / size) % size, Math.floor(i / size / size)];
      data[i] = 255 * (read(a, 8, x, y, z) * 0.65 + read(b, 16, x, y, z) * 0.35);
    }
    const t = this.texture(gl.TEXTURE_3D, gl.LINEAR);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, size, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    return t;
  }

  /** Two bytes per cell: how likely the cat is there, and how high the ground is. */
  setBelief(data: Uint8Array) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.belief);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, N, N, 0, gl.RG, gl.UNSIGNED_BYTE, data);
  }

  private resize() {
    const { gl, canvas } = this;
    // never more than about 0.9 megapixels: fog is soft, and phones have to keep up
    const area = canvas.clientWidth * canvas.clientHeight;
    const k = Math.min(devicePixelRatio || 1, Math.sqrt(900_000 / Math.max(1, area))) * this.scale;
    const w = Math.max(2, Math.round(canvas.clientWidth * k));
    const h = Math.max(2, Math.round(canvas.clientHeight * k));
    if (w === this.w && h === this.h) return;
    [this.w, this.h] = [w, h];
    canvas.width = w;
    canvas.height = h;
    gl.bindTexture(gl.TEXTURE_2D, this.color);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.color, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
  }

  render(f: Frame) {
    this.resize();
    const { gl, w, h } = this;
    const [near, far] = [0.15, 420];
    const aspect = w / h;
    const tanY = Math.tan((aspect < 1 ? 66 : 52) * (Math.PI / 360));
    const tanX = (this.tanX = tanY * aspect);

    const fwd = norm([f.look[0] - f.cam[0], f.look[1] - f.cam[1], f.look[2] - f.cam[2]]);
    const right = norm([-fwd[2], 0, fwd[0]]);
    const up: Vec3 = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
    const [a, b] = [-(far + near) / (far - near), (-2 * far * near) / (far - near)];
    const [tx, ty, tz] = [-dot3(right, f.cam), -dot3(up, f.cam), dot3(fwd, f.cam)];
    const vp: M4 = new Float32Array([
      right[0] / tanX, up[0] / tanY, -fwd[0] * a, fwd[0],
      right[1] / tanX, up[1] / tanY, -fwd[1] * a, fwd[1],
      right[2] / tanX, up[2] / tanY, -fwd[2] * a, fwd[2],
      tx / tanX, ty / tanY, tz * a + b, -tz,
    ]);

    // blue night → peach dawn → clear morning
    const dawn = Math.min(1, f.day * 1.6);
    const noon = Math.max(0, f.day * 2 - 1);
    const dim = 1 - 0.72 * f.dark;
    const pick = (n: Vec3, d: Vec3, m: Vec3) => lerp3(lerp3(n, d, dawn), m, noon).map((v) => v * dim) as Vec3;
    const skyTop = pick([0.012, 0.024, 0.062], [0.2, 0.25, 0.42], [0.28, 0.45, 0.72]);
    const skyLow = pick([0.035, 0.06, 0.105], [0.75, 0.42, 0.3], [0.85, 0.72, 0.58]);
    const fogCol = pick([0.034, 0.06, 0.106], [0.5, 0.36, 0.34], [0.75, 0.68, 0.62]);
    const sunCol = pick([0.12, 0.17, 0.29], [0.85, 0.45, 0.22], [1.15, 0.9, 0.62]);
    const sunDir = norm(lerp3([-0.5, 0.55, 0.62], [0.7, 0.32, 0.6], dawn));
    const density = (0.115 * (1 - f.day) ** 1.5 + 0.005) * (1 - 0.8 * f.dark);
    const lamp = (1 - noon * 0.8) * (1 - f.dark);

    const lpos = new Float32Array(LIGHTS * 3);
    const lcol = new Float32Array(LIGHTS * 3);
    const flicker = 1 + 0.04 * Math.sin(f.time * 7) + 0.03 * Math.sin(f.time * 11.3);
    const light = (i: number, p: Vec3, c: Vec3, k: number) => {
      lpos.set(p, i * 3);
      lcol.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
    };
    LAMPS.forEach((p, i) => light(i, p, [1, 0.55, 0.2], 1.9 * lamp));
    light(LAMPS.length, f.lantern, [1, 0.6, 0.26], f.bug ? 1.5 : f.walker ? 2.3 * flicker * lamp : 0);
    light(LAMPS.length + 1, f.catLight ?? [0, -50, 0], [1, 0.8, 0.4], f.catLight ? 1.5 : 0);

    const common = (p: WebGLProgram) => {
      gl.useProgram(p);
      gl.uniform3fv(this.at(p, 'u_cam'), f.cam);
      gl.uniform1f(this.at(p, 'u_time'), f.time);
      gl.uniform3fv(this.at(p, 'u_skyTop'), skyTop);
      gl.uniform3fv(this.at(p, 'u_skyLow'), skyLow);
      gl.uniform3fv(this.at(p, 'u_sunDir'), sunDir);
      gl.uniform3fv(this.at(p, 'u_sunCol'), sunCol);
      gl.uniform3fv(this.at(p, 'u_lpos'), lpos);
      gl.uniform3fv(this.at(p, 'u_lcol'), lcol);
    };

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const s = this.scene;
    common(s);
    gl.uniformMatrix4fv(this.at(s, 'u_vp'), false, vp);
    gl.uniform3fv(this.at(s, 'u_focus'), f.focus);
    const draw = (m: { vao: WebGLVertexArrayObject; count: number }, x: number, y: number, z: number, turn: number, size: number, lean = 0, tall = size) => {
      const [c, n] = [Math.cos(turn) * size, Math.sin(turn) * size];
      gl.uniformMatrix4fv(this.at(s, 'u_model'), false, new Float32Array([
        c, 0, -n, 0, Math.sin(turn) * lean * size, tall, Math.cos(turn) * lean * size, 0, n, 0, c, 0, x, y, z, 1,
      ]));
      gl.bindVertexArray(m.vao);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
    };
    gl.uniform1f(this.at(s, 'u_seeThrough'), f.seeThrough ? 1 : 0);
    draw(this.land, 0, 0, 0, 0, 1);
    gl.uniform1f(this.at(s, 'u_seeThrough'), 0);
    if (f.walker) draw(this.person, f.walker.x, f.walker.y, f.walker.z, f.walker.turn, 1, f.walker.lean);
    for (const k of f.cats) draw(this.catModels[k.kind % MAX_CATS], k.x, k.y, k.z, k.turn, k.size);

    gl.depthRange(0, 0.02); // the pillars and the firefly show through the trees
    for (const p of f.pillars) if (p.tall > 0.02) draw(this.posts[p.next ? 1 : 0], p.x, p.y, p.z, 0, 1, 0, p.tall);
    if (f.bug) draw(this.bug, f.bug.x, f.bug.y, f.bug.z, f.bug.turn, 1.5);
    gl.depthRange(0, 1);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    const g = this.fog;
    common(g);
    [this.color, this.depth, this.belief].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_3D, this.noise);
    gl.activeTexture(gl.TEXTURE0);
    ['u_color', 'u_depth', 'u_belief', 'u_noise'].forEach((name, i) => gl.uniform1i(this.at(g, name), i));
    gl.uniform2f(this.at(g, 'u_res'), w, h);
    gl.uniform3fv(this.at(g, 'u_right'), right);
    gl.uniform3fv(this.at(g, 'u_up'), up);
    gl.uniform3fv(this.at(g, 'u_fwd'), fwd);
    gl.uniform2f(this.at(g, 'u_tan'), tanX, tanY);
    gl.uniform2f(this.at(g, 'u_clip'), near, far);
    gl.uniform3fv(this.at(g, 'u_fogCol'), fogCol);
    gl.uniform1f(this.at(g, 'u_fog'), density);
    gl.uniform1f(this.at(g, 'u_day'), f.day);
    gl.uniform1f(this.at(g, 'u_glow'), f.glow);
    gl.uniform4f(this.at(g, 'u_clue'), f.clue?.x ?? 0, f.clue?.z ?? 0, f.clue?.bearing ?? 0, f.clue?.dist ?? 1);
    gl.uniform1f(this.at(g, 'u_clueAge'), f.clue?.age ?? 99);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (f.flyFade > 0) {
      const p = this.fly;
      gl.useProgram(p);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.activeTexture(gl.TEXTURE1);
      gl.uniform1i(this.at(p, 'u_depth'), 1);
      gl.uniformMatrix4fv(this.at(p, 'u_vp'), false, vp);
      gl.uniform3fv(this.at(p, 'u_cam'), f.cam);
      gl.uniform1f(this.at(p, 'u_time'), f.time);
      gl.uniform1f(this.at(p, 'u_px'), h);
      gl.uniform1f(this.at(p, 'u_fade'), f.flyFade);
      gl.bindVertexArray(this.flyVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.flyBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, f.flies);
      gl.drawArrays(gl.POINTS, 0, FLIES);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  /** Waits for the GPU, for timing in development. */
  finish() {
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
}
