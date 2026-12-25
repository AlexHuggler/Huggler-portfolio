/**
 * Stage: draws 5,040 bars in one instanced call, plus a shadow pass.
 *
 * It knows nothing about the page. director.ts decides which two scenes to
 * show and how far between them; this file turns that into a picture.
 */
import { BAR, BARS, SCENES, buildFormations, type FormationTexture, type SceneName, type StageData, type Tallies } from "./formations";
import { clamp, lookAt, mix, multiply, normalize, ortho, perspective, smoothstep, type Vec3 } from "./math";
import { BAR_FRAG, BAR_VERT, FLOOR_FRAG, FLOOR_VERT, SHADOW_FRAG, SHADOW_VERT } from "./shaders";

export type RGB = [number, number, number];

/** Lighting and bar colours, in sRGB 0..1 (converted to linear on upload). */
export interface Palette {
  /** What a scene is about, and everything around it. */
  ink: RGB;
  plain: RGB;
  /** Bronze, silver, gold: for the scene about layers with those names. */
  metals: [RGB, RGB, RGB];
  sky: RGB;
  ground: RGB;
  horizon: RGB;
  key: RGB;
  strip: RGB;
  rim: RGB;
  fill: RGB;
  shadow: RGB;
  /** Brightness of each light above, and how dark the floor shadow is. */
  level: Record<"sky" | "ground" | "horizon" | "key" | "strip" | "rim" | "fill" | "shadow", number>;
}

/** Where a scene sits in the viewport, as fractions of its size. */
export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  /**
   * Stand on the bottom of the frame instead of floating in the middle of it.
   * The left edge goes here (0..1 of the window) if the frame has room for that.
   * What it stands on is words, so nothing is drawn below its feet.
   */
  stand?: number;
  /**
   * Where the words it stands on end, while they scroll away together. Bars
   * leaving for the next scene keep below that.
   */
  below?: number;
  /** Words are above it, down to here (0 at the top of the window, 1 at the bottom). Nothing is drawn over them. */
  ceiling?: number;
  /**
   * Seen from the front, covering exactly this much of the window: left, top,
   * width and height as shares of it. That is where the page shows the same
   * figure as type, so one can turn into the other.
   */
  flat?: [left: number, top: number, width: number, height: number];
  /** Fade in between the first two points, and out between the last two. */
  mask: [number, number, number, number];
}

export interface Shot {
  a: SceneName;
  b: SceneName;
  t: number;
  /** Seconds on the ambient clock. */
  time: number;
  /** Pointer in clip space, and how strongly it acts (0..1). */
  pointer: [number, number, number];
  /** Extra camera turn in degrees. */
  yaw: number;
  pitch: number;
  /** A highlight passing over the bars, 0 at the left of the window and 1 at the right. */
  glint: number;
  /** How far the open characters of a figure are filled in, 0 to 1. */
  fill: number;
  frameA: Frame;
  frameB: Frame;
}

/** What the director needs from a stage, wherever it runs. */
export interface Renderer {
  readonly width: number;
  readonly height: number;
  /** False where drawing is too slow for motion and only stills make sense. */
  motion: boolean;
  /** When each bar of a scene that counts something has been counted. */
  readonly tallies: Tallies;
  setPalette(p: Palette): void;
  /** CSS size and pixel ratio. */
  resize(width: number, height: number, ratio: number): void;
  draw(s: Shot): void | Promise<void>;
}

export function context(canvas: HTMLCanvasElement | OffscreenCanvas): WebGL2RenderingContext {
  const gl = (canvas as HTMLCanvasElement).getContext("webgl2", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: "high-performance",
  });
  if (!gl) throw new Error("WebGL 2 is not available");
  return gl;
}

const FOV = 26;
const SHADOW = 2048;
const rad = (d: number) => (d * Math.PI) / 180;
const linear = (c: RGB, k = 1): RGB => c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4) * k) as RGB;

/** Floor height, shadow strength and softness per scene; strength 0 = no floor. */
const FLOORS: Record<SceneName, [number, number, number]> = {
  tower: [-9, 0, 0.004],
  three: [-3.2, 0.8, 0.014],
  forecasts: [-3.2, 0.7, 0.012],
  field: [-0.09, 0, 0.004],
  wall: [-9.4, 0.55, 0.02],
  tiers: [-4.55, 0.85, 0.02],
  code: [-9.4, 0.0, 0.02],
  finish: [-9, 0, 0.004],
  tests: [-7.95, 0.8, 0.02],
  flat: [-0.02, 0, 0.02],
  money: [-0.02, 0.8, 0.02],
  crowd: [-0.09, 0.8, 0.012],
  found: [-0.09, 0.8, 0.012],
  accounts: [-0.09, 0.8, 0.012],
  days: [-0.04, 0.8, 0.014],
  free: [-0.04, 0.8, 0.014],
  yours: [-0.02, 0.8, 0.02],
  name: [-0.02, 0.8, 0.02],
};
/**
 * Moves that mean something, each with its own way of moving (shaders.ts).
 * Between any other two scenes the bars simply fly.
 */
const MOVES: Partial<Record<string, number>> = {
  "flat money": 1, // it was made of bars all along
  "money crowd": 2, // falls apart, and hides
  "crowd found": 3, // is searched
  "found accounts": 4, // is counted
  "accounts days": 5, // stacks up
  "days free": 6, // is gone
};
/** Where a scene's far side fades into the page, in multiples of the camera's distance. */
const HAZE: Partial<Record<SceneName, [number, number]>> = { crowd: [1.06, 1.42], found: [1.08, 1.42], accounts: [1.1, 1.46] };
/** Scenes drawn in metal. All the others are in ink and plain plates. */
const METALLIC = new Set<SceneName>(["tiers"]);
/** Height range over which a scene dissolves into the page at the bottom. */
const DISSOLVE: Partial<Record<SceneName, [number, number]>> = { tower: [-8.6, -4.6], finish: [-8.8, -5.2] };

export class Stage implements Renderer {
  private gl: WebGL2RenderingContext;
  private bars: WebGLProgram;
  private shadow: WebGLProgram;
  private floor: WebGLProgram;
  private u = new Map<WebGLProgram, Map<string, WebGLUniformLocation>>();
  private vao: WebGLVertexArrayObject;
  private floorVao: WebGLVertexArrayObject;
  private count = 0;
  private rows: number;
  private views: FormationTexture["views"];
  private depth: WebGLTexture;
  private target: WebGLFramebuffer;
  private palette: Palette;
  width = 1;
  height = 1;
  motion = true;
  readonly tallies: Tallies;

  /** Compile the shaders off the main thread where the browser can, then build. */
  static async create(gl: WebGL2RenderingContext, data: StageData, palette: Palette): Promise<Stage> {
    const programs = [
      [BAR_VERT, BAR_FRAG],
      [SHADOW_VERT, SHADOW_FRAG],
      [FLOOR_VERT, FLOOR_FRAG],
    ].map(([vert, frag]) => compile(gl, vert, frag));
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    if (parallel) {
      const busy = () => programs.some((p) => !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR));
      while (busy() && !gl.isContextLost()) await new Promise((r) => setTimeout(r, 16));
    }
    for (const p of programs) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "shaders failed to link");
    }
    return new Stage(gl, programs, await buildFormations(data), palette);
  }

  private constructor(gl: WebGL2RenderingContext, programs: WebGLProgram[], f: FormationTexture, palette: Palette) {
    this.gl = gl;
    this.palette = palette;
    [this.bars, this.shadow, this.floor] = programs;

    this.vao = this.mesh(bar());
    this.floorVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.floorVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.rows = f.rows;
    this.views = f.views;
    this.tallies = f.tallies;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, f.width, f.height, 0, gl.RGBA, gl.FLOAT, f.data);
    this.filter(gl.NEAREST);

    gl.activeTexture(gl.TEXTURE1);
    this.depth = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    this.filter(gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.target = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
  }

  setPalette(p: Palette) {
    this.palette = p;
  }

  /** CSS size and pixel ratio. Setting a canvas's size clears it, so only on change. */
  resize(width: number, height: number, ratio: number) {
    this.width = width;
    this.height = height;
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio));
    if (this.gl.canvas.width !== w || this.gl.canvas.height !== h) {
      this.gl.canvas.width = w;
      this.gl.canvas.height = h;
    }
  }

  draw(s: Shot) {
    const { gl } = this;
    const [ia, ib] = [SCENES.indexOf(s.a), SCENES.indexOf(s.b)];
    const t = ia === ib ? 0 : clamp(s.t);
    const e = smoothstep(0, 1, t);
    const aspect = this.width / this.height;
    const A = this.view(s.a, s.frameA, aspect);
    const B = this.view(s.b, s.frameB, aspect);
    const m = (k: "az" | "el" | "dist" | "ox" | "oy" | "r") => mix(A[k], B[k], e);
    const target = A.target.map((v, i) => mix(v, B.target[i], e)) as Vec3;
    const move = MOVES[`${s.a} ${s.b}`] ?? 0;
    // Pull back a little mid-flight so the crossing has room.
    const dist = m("dist") * (1 + (move ? 0.03 : 0.1) * Math.sin(Math.PI * t));
    const az = rad(m("az") + s.yaw);
    const el = rad(clamp(m("el") + s.pitch, 2, 80));
    const eye: Vec3 = [
      target[0] + dist * Math.cos(el) * Math.sin(az),
      target[1] + dist * Math.sin(el),
      target[2] + dist * Math.cos(el) * Math.cos(az),
    ];
    const cam = multiply(perspective(rad(FOV), aspect, dist * 0.1, dist * 4, m("ox"), m("oy")), lookAt(eye, target));

    // The key light turns with the camera, like a studio on a turntable.
    const r = m("r");
    const k = normalize([-0.34, 0.86, 0.38]);
    const toKey: Vec3 = [k[0] * Math.cos(az) + k[2] * Math.sin(az), k[1], -k[0] * Math.sin(az) + k[2] * Math.cos(az)];
    const sunEye = target.map((v, i) => v + toKey[i] * r * 2) as Vec3;
    const sun = multiply(ortho(r, r * 0.2, r * 4), lookAt(sunEye, target));

    const place = (p: WebGLProgram) => {
      gl.uniform1i(this.loc(p, "uData"), 0);
      gl.uniform1i(this.loc(p, "uA"), ia);
      gl.uniform1i(this.loc(p, "uB"), ib);
      gl.uniform1i(this.loc(p, "uRows"), this.rows);
      gl.uniform1i(this.loc(p, "uMove"), move);
      gl.uniform1f(this.loc(p, "uT"), t);
      gl.uniform1f(this.loc(p, "uTime"), s.time);
      gl.uniform1f(this.loc(p, "uAspect"), aspect);
      gl.uniform4f(this.loc(p, "uPointer"), s.pointer[0] * aspect, s.pointer[1], s.pointer[2], 0.46);
      gl.uniform2f(this.loc(p, "uToned"), +!METALLIC.has(s.a), +!METALLIC.has(s.b));
      gl.uniform1f(this.loc(p, "uTorch"), +(s.a === "crowd" || s.b === "crowd"));
      gl.uniform1f(this.loc(p, "uAnswer"), s.a === "yours" || s.b === "yours" ? s.fill : 0);
      gl.uniformMatrix4fv(this.loc(p, "uCam"), false, cam);
      gl.uniformMatrix4fv(this.loc(p, "uSun"), false, sun);
    };

    // 1. Shadows
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.useProgram(this.shadow);
    place(this.shadow);
    gl.bindVertexArray(this.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, BARS);

    // 2. Bars
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.gl.canvas.width, this.gl.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const p = this.palette;
    // Words keep their clear space while bars change sides: room for the text
    // that is arriving closes early, room for the text that is leaving opens late.
    // A scene as wide as the window has to make that room faster.
    const [early, late] = [smoothstep(0, s.frameA.stand === undefined ? 0.6 : 0.3, t), smoothstep(0.4, 1, t)];
    // A scene that has scrolled away needs no room of its own any more.
    const { below } = s.frameA;
    const gone = below !== undefined && s.frameB.stand === undefined && t > 0;
    const mask = s.frameA.mask.map((v, i) => {
      if (gone) return s.frameB.mask[i];
      const next = s.frameB.mask[i];
      const closing = i < 2 ? next > v : next < v;
      return mix(v, next, closing ? early : late);
    });
    const feet = (f: Frame) => (f.stand === undefined ? undefined : 1 - (f.y + f.h / 2));
    const [footA, footB] = [feet(s.frameA), feet(s.frameB)];
    const foot = footB === undefined ? -1 : footA === undefined ? mix(-0.05, footB, smoothstep(0, 0.5, t)) : mix(footA, footB, e);
    gl.useProgram(this.bars);
    place(this.bars);
    // Words above a scene get their clear space before they arrive, and keep it until they have gone.
    const top = (f: Frame) => (f.ceiling === undefined ? undefined : 1 - f.ceiling);
    const [topA, topB] = [top(s.frameA), top(s.frameB)];
    const OPEN = 1.1;
    const head = gone
      ? 1 - below
      : topA === undefined
        ? mix(OPEN, topB ?? OPEN, smoothstep(0.2, 0.55, t))
        : mix(topA, topB ?? OPEN, topB === undefined ? smoothstep(0.5, 0.8, t) : e);
    const room = (p: WebGLProgram, low: number, high: number) => {
      const px = this.gl.canvas.height;
      gl.uniform4f(this.loc(p, "uRoom"), (foot + low) * px, (foot + high) * px, (head - 0.05) * px, (head - 0.01) * px);
    };
    room(this.bars, -0.035, 0.005);
    gl.uniform1i(this.loc(this.bars, "uShadow"), 1);
    gl.uniform3fv(this.loc(this.bars, "uEye"), eye);
    gl.uniform2f(this.loc(this.bars, "uTurn"), Math.cos(az), Math.sin(az));
    gl.uniform3fv(this.loc(this.bars, "uMetal"), p.metals.flatMap((c) => linear(c)));
    gl.uniform3fv(this.loc(this.bars, "uSky"), linear(p.sky, p.level.sky));
    gl.uniform3fv(this.loc(this.bars, "uGround"), linear(p.ground, p.level.ground));
    gl.uniform3fv(this.loc(this.bars, "uHorizon"), linear(p.horizon, p.level.horizon));
    gl.uniform3fv(this.loc(this.bars, "uKey"), linear(p.key, p.level.key));
    gl.uniform3fv(this.loc(this.bars, "uStrip"), linear(p.strip, p.level.strip));
    gl.uniform3fv(this.loc(this.bars, "uRim"), linear(p.rim, p.level.rim));
    gl.uniform3fv(this.loc(this.bars, "uFill"), linear(p.fill, p.level.fill));
    const [da, db] = [DISSOLVE[s.a] ?? [-60, -50], DISSOLVE[s.b] ?? [-60, -50]];
    const [ha, hb] = [HAZE[s.a] ?? [1.12, 2.1], HAZE[s.b] ?? [1.12, 2.1]];
    gl.uniform4f(this.loc(this.bars, "uFade"), dist * mix(ha[0], hb[0], e), dist * mix(ha[1], hb[1], e), mix(da[0], db[0], e), mix(da[1], db[1], e));
    gl.uniform4fv(this.loc(this.bars, "uMask"), mask);
    gl.uniform3fv(this.loc(this.bars, "uPlain"), linear(p.plain));
    gl.uniform3fv(this.loc(this.bars, "uInk"), linear(p.ink));
    gl.uniform1f(this.loc(this.bars, "uGlint"), s.glint);
    gl.uniform1f(this.loc(this.bars, "uWide"), this.gl.canvas.width);
    gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, BARS);

    // 3. Shadow on the floor
    const [fa, fb] = [FLOORS[s.a], FLOORS[s.b]];
    const strength = mix(fa[1], fb[1], e);
    if (strength > 0.01) {
      // Slide the floor only between scenes that both have one.
      const y = fa[1] === 0 ? fb[0] : fb[1] === 0 ? fa[0] : mix(fa[0], fb[0], e);
      gl.useProgram(this.floor);
      gl.uniform1i(this.loc(this.floor, "uShadow"), 1);
      gl.uniformMatrix4fv(this.loc(this.floor, "uCam"), false, cam);
      gl.uniformMatrix4fv(this.loc(this.floor, "uSun"), false, sun);
      gl.uniform4f(this.loc(this.floor, "uFloor"), y, strength * p.level.shadow, r * 1.6, mix(fa[2], fb[2], e));
      gl.uniform3fv(this.loc(this.floor, "uShadowColor"), p.shadow);
      gl.uniform4fv(this.loc(this.floor, "uMask"), mask);
      room(this.floor, -0.06, -0.015);
      gl.uniform1f(this.loc(this.floor, "uWide"), this.gl.canvas.width);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.CULL_FACE);
      gl.depthMask(false);
      gl.bindVertexArray(this.floorVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
    }
  }

  /** Fit a scene into its frame: distance from size, offset from position. */
  private view(name: SceneName, f: Frame, aspect: number) {
    const v = this.views[name];
    const half = Math.tan(rad(FOV) / 2);
    if (f.flat && v.box) {
      // The front of the figure is flat on to us, so its size there is simple.
      const [left, top, width, height] = f.flat;
      const dist = (v.box[0] * 2) / (2 * half * aspect * width) + v.box[2];
      return { ...v, dist, ox: (left + width / 2) * 2 - 1, oy: 1 - (top + height / 2) * 2 };
    }
    let [ox, oy] = [f.x * 2 - 1, 1 - f.y * 2];
    let dist = Math.max(v.h / (2 * half * f.h), v.w / (2 * half * aspect * f.w));
    if (v.box) {
      // Close to the camera, perspective makes one end of a wide thing much
      // bigger than the other, so fit what is really seen.
      const [az, el] = [rad(v.az), rad(v.el)];
      const back: Vec3 = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
      const right: Vec3 = [Math.cos(az), 0, -Math.sin(az)];
      const up: Vec3 = [-Math.sin(el) * Math.sin(az), Math.cos(el), -Math.sin(el) * Math.cos(az)];
      const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => v.box!.map((h, i) => ((k >> i) & 1 ? h : -h)) as Vec3);
      const middle = (a: number[]) => (Math.max(...a) + Math.min(...a)) / 2;
      const span = (a: number[]) => (Math.max(...a) - Math.min(...a)) / 2;
      let [shiftX, shiftY] = [0, 0];
      dist = Math.hypot(...v.box) * 4;
      for (let n = 0; n < 12; n++) {
        const xs = corners.map((c) => dot(c, right) / ((dist - dot(c, back)) * half * aspect));
        const ys = corners.map((c) => dot(c, up) / ((dist - dot(c, back)) * half));
        [shiftX, shiftY] = [middle(xs), middle(ys)];
        if (f.stand !== undefined) {
          const spare = Math.max(0, f.w - span(xs));
          const over = f.stand * 2 - 1 + span(xs) - ox;
          if (over <= spare) shiftX -= Math.max(-spare, over);
          shiftY = Math.min(...ys) + f.h;
        }
        const near = Math.max(...corners.map((c) => dot(c, back)));
        dist = Math.max(near * 1.05, near + (dist - near) * Math.max(span(xs) / f.w, span(ys) / f.h));
      }
      ox -= shiftX;
      oy -= shiftY;
    }
    return { ...v, dist, ox, oy };
  }

  private loc(p: WebGLProgram, name: string) {
    let m = this.u.get(p);
    if (!m) this.u.set(p, (m = new Map()));
    let l = m.get(name);
    if (!l) {
      l = this.gl.getUniformLocation(p, name) as WebGLUniformLocation;
      m.set(name, l);
    }
    return l;
  }

  private filter(f: number) {
    const { gl } = this;
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, f);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }

  private mesh({ vertices, indices }: { vertices: Float32Array; indices: Uint16Array }) {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.count = indices.length;
    return vao;
  }
}

function compile(gl: WebGL2RenderingContext, vert: string, frag: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  return p;
}

/** A box with bevelled edges: 6 faces, 12 edge strips, 8 corners, 44 triangles. */
function bar() {
  const c = 0.014;
  const half = BAR.map((d) => d / 2) as Vec3;
  const verts: number[] = [];
  const idx: number[] = [];
  const poly = (pts: Vec3[], n: Vec3) => {
    const nn = normalize(n);
    const [a, b, d] = pts;
    const e1 = b.map((v, i) => v - a[i]);
    const e2 = d.map((v, i) => v - a[i]);
    const face = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (face[0] * nn[0] + face[1] * nn[1] + face[2] * nn[2] < 0) pts.reverse();
    const base = verts.length / 6;
    for (const p of pts) verts.push(...p, ...nn);
    for (let i = 1; i < pts.length - 1; i++) idx.push(base, base + i, base + i + 1);
  };
  const axis = (i: number, v: number): Vec3 => [0, 1, 2].map((k) => (k === i ? v : 0)) as Vec3;
  for (let i = 0; i < 3; i++) {
    const [j, k] = [(i + 1) % 3, (i + 2) % 3];
    const at = (s: number, a: number, b: number): Vec3 => {
      const p: Vec3 = [0, 0, 0];
      p[i] = s;
      p[j] = a;
      p[k] = b;
      return p;
    };
    const [hi, hj, hk] = [half[i], half[j] - c, half[k] - c];
    for (const s of [-1, 1]) {
      poly([at(s * hi, -hj, -hk), at(s * hi, hj, -hk), at(s * hi, hj, hk), at(s * hi, -hj, hk)], axis(i, s));
      // The edge shared by faces i and j, running along k.
      for (const u of [-1, 1]) {
        const n = axis(i, s);
        n[j] = u;
        poly(
          [
            at(s * hi, u * hj, -hk),
            at(s * hi, u * hj, hk),
            at(s * (hi - c), u * half[j], hk),
            at(s * (hi - c), u * half[j], -hk),
          ],
          n,
        );
      }
    }
  }
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1]) {
        const [a, b, d] = half;
        poly(
          [
            [x * a, y * (b - c), z * (d - c)],
            [x * (a - c), y * b, z * (d - c)],
            [x * (a - c), y * (b - c), z * d],
          ],
          [x, y, z],
        );
      }
  return { vertices: new Float32Array(verts), indices: new Uint16Array(idx) };
}
