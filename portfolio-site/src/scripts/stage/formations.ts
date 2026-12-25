/**
 * Formations: where each of the 5,040 bars stands in each scene.
 *
 * Every scene is a unit chart. A bar stands for something you can count (one
 * account, one line of SQL, twenty call records), the counts come from
 * src/data/stage.ts, and bars a scene doesn't need are scaled to nothing
 * rather than left lying around, so what you see is the number.
 */
import { axisAngle, noise2, prng, qmul, type Quat, type Vec3 } from "./math";
import { figure, type Figure } from "./numerals";

/** 7! bars. Divides evenly by almost everything the scenes need. */
export const BARS = 5040;
export const TEX_W = 128;
const ROWS = Math.ceil(BARS / TEX_W);
const TEXELS = 3; // position+length, rotation, metal+occlusion+order+scale

/** Bar size: length, thickness, width. A row, cut from sheet metal. */
export const BAR: Vec3 = [1, 0.07, 0.38];

/**
 * What a bar is made of, on a scale the shader interpolates along. Scenes are
 * drawn in two tones: ink for what the scene is about, plain plates for
 * everything around it. The one exception is the scene about the layers that
 * are called Bronze, Silver and Gold, which wears those metals.
 */
export const METAL = { bronze: 0, silver: 1, gold: 2, plain: 1, ink: 2 } as const;

export interface CodeLine {
  /** Which query the line belongs to (0-based). */
  q: number;
  /** Line number inside its query. */
  n: number;
  indent: number;
  chars: number;
  /** The analyzer's finding is about this line. */
  hit: boolean;
}

export interface StageData {
  forecasts: [before: number, after: number];
  surfaced: number;
  accounts: number;
  caught: number;
  rowsPerBar: number;
  bronze: number;
  silver: number;
  gold: number[];
  /** Passing tests, one number per project. */
  tests: number[];
  /** Figures that are built out of what they count. */
  figures: Record<FigureScene, { text: string; bars: number }>;
  code: CodeLine[];
}

export const SCENES = ["tower", "three", "forecasts", "field", "wall", "tiers", "code", "finish", "tests", "loose", "money", "accounts", "hours"] as const;
export type SceneName = (typeof SCENES)[number];
/** Scenes that spell out a number in the bars it counts. */
export type FigureScene = "money" | "accounts" | "hours";

export interface View {
  target: Vec3;
  /** Degrees around the scene and above the horizon. */
  az: number;
  el: number;
  /** Rough size of the scene as the camera sees it; distance is derived from it. */
  w: number;
  h: number;
  /** Radius the shadow map has to cover. */
  r: number;
  /** Half extents. A scene that knows them is fitted to its frame exactly. */
  box?: Vec3;
}

export const VIEWS: Record<SceneName, View> = {
  tower: { target: [0, 0.6, 0], az: 34, el: 13, w: 11, h: 14, r: 14 },
  three: { target: [0, 0.6, 0], az: -38, el: 27, w: 33, h: 18, r: 25 },
  forecasts: { target: [0, 0.4, 0], az: -36, el: 29, w: 44, h: 25, r: 31 },
  field: { target: [2, 0.6, 4], az: 30, el: 15, w: 34, h: 15, r: 34 },
  wall: { target: [0, 0, 0], az: -34, el: 7, w: 25, h: 18, r: 20 },
  tiers: { target: [0, -0.4, 0], az: 38, el: 19, w: 16, h: 12, r: 13 },
  code: { target: [-0.9, 0.5, 0], az: -30, el: 9, w: 23.5, h: 19.5, r: 16 },
  finish: { target: [0, 0.4, 0], az: 34, el: 16, w: 9, h: 20, r: 15 },
  tests: { target: [0, 0, 0], az: 26, el: 10, w: 15.5, h: 18, r: 13 },
  // The figures fill in their own size, below.
  loose: { target: [0, 0, 0], az: -20, el: 9, w: 20, h: 6, r: 14 },
  money: { target: [0, 0, 0], az: -20, el: 9, w: 20, h: 6, r: 14 },
  accounts: { target: [0, 0, 0], az: -24, el: 14, w: 24, h: 7, r: 26 },
  hours: { target: [0, 0, 0], az: 19, el: 9, w: 9, h: 5, r: 9 },
};

const QX90 = axisAngle([1, 0, 0], Math.PI / 2);
const QY90 = axisAngle([0, 1, 0], Math.PI / 2);
const QZ90 = axisAngle([0, 0, 1], Math.PI / 2);
const Q0: Quat = [0, 0, 0, 1];

interface Put {
  q?: Quat;
  len?: number;
  scale?: number;
  metal?: number;
  /** 1 = open to the light, 0 = buried. */
  ao?: number;
  /** 0..1, when in the transition this bar moves. */
  order?: number;
}

export interface FormationTexture {
  data: Float32Array;
  width: number;
  height: number;
  /** Texel rows per scene: scene * stride + row * 3 + texel. */
  rows: number;
  views: Record<SceneName, View>;
}

/** Builds every scene, giving the page a turn between them. */
export async function buildFormations(d: StageData): Promise<FormationTexture> {
  const height = ROWS * TEXELS * SCENES.length;
  const data = new Float32Array(TEX_W * height * 4);

  const put = (scene: number, i: number, x: number, y: number, z: number, o: Put = {}) => {
    const { q = Q0, len = 1, scale = 1, metal = METAL.plain, ao = 1, order = 0.5 } = o;
    const row = scene * ROWS * TEXELS + Math.floor(i / TEX_W) * TEXELS;
    const at = (t: number) => ((row + t) * TEX_W + (i % TEX_W)) * 4;
    data.set([x, y, z, len], at(0));
    data.set(q, at(1));
    data.set([metal, ao, order, scale], at(2));
  };

  const views = { ...VIEWS };
  let standing: number[] = [];
  const scenes = [
    () => ribbons(put, d),
    () => (standing = field(put, d)),
    () => tests(put, d, standing),
    () => wall(put, d),
    () => tiers(put, d),
    () => code(put, d),
    () => finish(put),
    () => figures(put, d, views),
  ];
  for (const build of scenes) {
    build();
    await new Promise((r) => setTimeout(r));
  }
  return { data, width: TEX_W, height, rows: ROWS, views };
}

type PutFn = (scene: number, i: number, x: number, y: number, z: number, o?: Put) => void;

/** Forecast curves, one ribbon each. The shapes are illustrative, not AT&T data. */
function ribbons(put: PutFn, d: StageData) {
  const [before, after] = d.forecasts;
  const steps = 88;
  const dx = 0.45;
  const dz = 1.6;
  const n = noise2(7);
  const curve = (r: number, s: number) => {
    const t = s / steps;
    return 5.4 * n(t * 4.2 + 3, r * 0.21) + 1.1 * Math.sin(t * 9 + r * 0.42) * (0.35 + t) + 0.7 * n(t * 15, r * 0.9 + 9) - 1.8;
  };
  const mid = Math.floor(after / 2);
  for (let i = 0; i < BARS; i++) {
    const r = Math.floor(i / steps);
    const s = i % steps;
    if (r >= after) {
      put(1, i, 0, -4, 0, { scale: 0, order: 0.2 });
      put(2, i, 0, -4, 0, { scale: 0, order: 0.2 });
      continue;
    }
    const x = (s - (steps - 1) / 2) * dx;
    // The last quarter is the forecast itself: in ink, and tapering as it gets less certain.
    const ahead = Math.max(0, (s - steps * 0.74) / (steps * 0.26));
    const at = (row: number, z: number, order: number, height = 1, width = 1.42, scale = 1) => {
      const y = curve(row, s) * height;
      const slope = Math.atan2((curve(row, s + 0.5) - curve(row, s - 0.5)) * height, dx);
      const q = qmul(axisAngle([0, 0, 1], slope), QY90);
      return [x, y, z, { q, len: width * (1 - 0.62 * ahead), metal: ahead > 0 ? METAL.ink : METAL.plain, order, scale }] as const;
    };
    // The first few stand well apart; the full set closes ranks around them.
    const lane = r - mid;
    const spread = Math.abs(lane) <= Math.floor(before / 2) ? 1 : 0;
    put(1, i, ...at(mid + lane * 7, lane * 5.6, s / steps, 0.7, 2.6, spread));
    put(2, i, ...at(r, lane * dz, Math.min(1, (Math.abs(lane) / mid) * 0.72 + (s / steps) * 0.28)));
  }
}

/** A field of accounts. The ones that surfaced stand up out of it; returns which those are. */
function field(put: PutFn, d: StageData): number[] {
  const standing: number[] = [];
  const nx = 48;
  const nz = BARS / nx;
  const n = noise2(23);
  const rand = prng(5);
  const score = Array.from({ length: BARS }, (_, i) => {
    const c = i % nx;
    const r = Math.floor(i / nx);
    return n(c * 0.15, r * 0.06) * 0.72 + n(c * 0.5 + 40, r * 0.21) * 0.28 + rand() * 0.16;
  });
  const cut = [...score].sort((a, b) => b - a)[d.surfaced - 1];
  const top = Math.max(...score);
  for (let i = 0; i < BARS; i++) {
    const c = i % nx;
    const r = Math.floor(i / nx);
    const x = (c - (nx - 1) / 2) * 1.1;
    const z = (r - (nz - 1) / 2) * 0.46;
    const order = (c / nx) * 0.78 + rand() * 0.22;
    if (score[i] >= cut) {
      standing.push(i);
      const k = (score[i] - cut) / (top - cut);
      put(3, i, x, 0.62 + k * 2.6, z, { q: QZ90, metal: METAL.ink, order, len: 1 + k * 0.9 });
    } else {
      put(3, i, x, 0, z, { metal: METAL.plain, ao: 0.8, order });
    }
  }
  return standing;
}

/**
 * One bar per passing test, a turning stack for each project. There are only a
 * hundred or so, so they are seen close up. They are the bars that stood up in
 * the field, which is the scene before this one.
 */
function tests(put: PutFn, d: StageData, standing: number[]) {
  const size = 2.6;
  const rise = 0.32;
  const apart = 5.1;
  const total = d.tests.reduce((a, b) => a + b, 0);
  const tallest = Math.max(...d.tests);
  for (let i = 0; i < BARS; i++) put(8, i, 0, -4, 0, { scale: 0, order: 0.1 });
  let k = 0;
  d.tests.forEach((count, project) => {
    for (let r = 0; r < count; r++) {
      const i = standing[Math.floor((k++ * standing.length) / total)];
      put(8, i, (project - (d.tests.length - 1) / 2) * apart, (r - tallest / 2 + 0.5) * rise, 0, {
        q: axisAngle([0, 1, 0], r * 0.14 + project * 0.8),
        scale: size,
        metal: METAL.ink,
        order: 0.1 + (r / tallest) * 0.8,
      });
    }
  });
}

/** One bar per test account; the caught ones step out of the wall. */
function wall(put: PutFn, d: StageData) {
  const cols = 25;
  const rows = Math.ceil(d.accounts / cols);
  const rand = prng(11);
  const rank = Array.from({ length: d.accounts }, (_, i) => ({ i, k: rand() })).sort((a, b) => a.k - b.k);
  const caught = new Set(rank.slice(0, d.caught).map((a) => a.i));
  for (let i = 0; i < BARS; i++) {
    if (i >= d.accounts) {
      put(4, i, 0, 0, -6, { scale: 0, order: 0.1 });
      continue;
    }
    const c = i % cols;
    const r = Math.floor(i / cols);
    const x = (c - (cols - 1) / 2) * 1.08;
    const y = ((rows - 1) / 2 - r) * 0.45;
    const order = (c / cols) * 0.55 + (r / rows) * 0.25 + rand() * 0.2;
    if (caught.has(i)) {
      put(4, i, x, y, 1.1 + rand() * 1.5, { q: QX90, metal: METAL.ink, order });
    } else {
      put(4, i, x, y, 0, { q: QX90, metal: METAL.plain, ao: 0.85, order });
    }
  }
}

/** Bronze, Silver and Gold at their real row counts, one block above the other, in those metals. */
function tiers(put: PutFn, d: StageData) {
  const bronze = Math.round(d.bronze / d.rowsPerBar);
  const silver = Math.round(d.silver / d.rowsPerBar);
  const [cx, cz] = [10, 25];
  const rand = prng(3);
  const px = 1.03;
  const pz = 0.4;
  const py = 0.115;
  const layers = (n: number) => Math.ceil(n / (cx * cz));
  const slab = (first: number, count: number, y0: number, metal: number, loose: number, from: number) => {
    for (let k = 0; k < count; k++) {
      const layer = Math.floor(k / (cx * cz));
      const c = k % cx;
      const r = Math.floor((k % (cx * cz)) / cx);
      const jitter = () => (rand() - 0.5) * loose;
      put(
        5,
        first + k,
        (c - (cx - 1) / 2) * px + jitter() * 0.5,
        y0 + layer * py + Math.abs(jitter()) * 0.12,
        (r - (cz - 1) / 2) * pz + jitter() * 0.3,
        { q: axisAngle([jitter() * 0.3, 1, jitter() * 0.3], jitter() * 0.6), metal, order: from + (layer / layers(count)) * 0.3 + rand() * 0.1 },
      );
    }
  };
  slab(0, bronze, -4.4, METAL.bronze, 0.22, 0);
  slab(bronze, silver, -0.9, METAL.silver, 0, 0.28);
  let i = bronze + silver;
  let z = 0;
  const groups = d.gold.map((n) => Math.ceil(n / 5));
  const depth = groups.reduce((a, b) => a + b, 0) + (groups.length - 1) * 0.9;
  for (const [g, rows] of groups.entries()) {
    for (let k = 0; k < d.gold[g]; k++, i++) {
      put(5, i, ((k % 5) - 2) * 1.12, 2.9, (z + Math.floor(k / 5) - (depth - 1) / 2) * 0.46, {
        metal: METAL.gold,
        order: 0.72 + rand() * 0.18,
      });
    }
    z += rows + 0.9;
  }
  for (; i < BARS; i++) put(5, i, 0, -4, 0, { scale: 0, order: 0.1 });
}

/** The test queries as code: one bar per line, as long as the line is. */
function code(put: PutFn, d: StageData) {
  const u = 0.105; // units per character
  const lead = 0.5;
  const queries = Math.max(...d.code.map((l) => l.q)) + 1;
  const size = Array.from({ length: queries }, (_, q) => {
    const lines = d.code.filter((l) => l.q === q);
    return { lines: lines.length, w: Math.max(...lines.map((l) => l.indent + l.chars)) * u };
  });
  // The longest query stands on its own; the rest stack beside it.
  const tall = size.reduce((a, s, q) => (s.lines > size[a].lines ? q : a), 0);
  const rest = size.map((_, q) => q).filter((q) => q !== tall);
  const gap = 1.5;
  const stack = rest.reduce((a, q) => a + size[q].lines * lead, 0) + (rest.length - 1) * gap;
  const origin: Vec3[] = [];
  origin[tall] = [-10.2, (size[tall].lines * lead) / 2, -1.2];
  let y = stack / 2;
  for (const q of rest) {
    origin[q] = [-0.4, y, 1.4];
    y -= size[q].lines * lead + gap;
  }
  d.code.forEach((l, i) => {
    const [ox, oy, oz] = origin[l.q];
    const len = Math.max(2, l.chars) * u;
    put(6, i, ox + l.indent * u + len / 2, oy - l.n * lead, oz + (l.hit ? 0.7 : 0), {
      q: QX90,
      len,
      metal: l.hit ? METAL.ink : METAL.plain,
      order: 0.15 + (l.n / 34) * 0.6,
    });
  });
  for (let i = d.code.length; i < BARS; i++) put(6, i, 0, 0, -8, { scale: 0, order: 0.05 });
}

/** The tower, finished: every bar in place, all of it ink. */
function finish(put: PutFn) {
  const layers = BARS / 24;
  for (let i = 0; i < BARS; i++) {
    const slot = i % 24;
    const layer = Math.floor(i / 24);
    const a = ((slot % 3) - 1) * 1.02;
    const b = (Math.floor(slot / 3) - 3.5) * 0.3825;
    const turn = layer % 2 === 1;
    put(7, i, turn ? b : a, (layer - (layers - 1) / 2) * 0.0876 + 0.4, turn ? a : b, {
      q: turn ? QY90 : Q0,
      metal: METAL.ink,
      order: 1 - layer / layers,
    });
  }
}

/**
 * Three figures, each built from exactly what it counts: dollars by the
 * thousand, accounts, hours. The accounts stand in a field of all the others.
 */
function figures(put: PutFn, d: StageData, views: Record<SceneName, View>) {
  const rand = prng(17);
  const build = (scene: FigureScene, deep: number) => {
    const { text, bars } = d.figures[scene];
    const f = figure(text, bars, deep);
    f.slabs.sort((a, b) => a.at - b.at);
    return f;
  };
  /** Stand a figure on the floor, centred, and tell the camera how big it is. */
  const stand = (scene: number, name: FigureScene, f: Figure, metal: number) => {
    f.slabs.forEach((s, i) => {
      const loose = () => (rand() - 0.5) * 2;
      put(scene, i, s.x + loose() * 0.012, s.y, s.z + loose() * 0.012, {
        q: qmul(axisAngle([0, 1, 0], loose() * 0.012), axisAngle([1, 0, 0], loose() * 0.02)),
        len: s.len,
        metal,
        order: s.at * 0.5 + s.up * 0.36 + rand() * 0.14,
      });
    });
    views[name] = { ...VIEWS[name], target: [0, f.height / 2, 0], box: [f.width / 2, f.height / 2, f.depth / 2] };
  };
  const rest = (scene: number, from: number) => {
    for (let i = from; i < BARS; i++) put(scene, i, 0, -4, 0, { scale: 0, order: 0.1 });
  };

  const money = build("money", 3);
  stand(10, "money", money, METAL.ink);
  rest(10, money.slabs.length);

  // Before it is built: the same bars, still plain, blown apart from where they
  // belong. Each one heads for its own letter, so the figure reads early.
  views.loose = views.money;
  money.slabs.forEach((s, i) => {
    const [a, b, c] = [rand() - 0.5, rand() - 0.5, rand() - 0.5];
    put(9, i, s.x * 1.12 + a * 3.4, s.y * 1.35 + b * 2.6 + 0.5, s.z + c * 8, {
      q: axisAngle([a, b, c + 0.01], rand() * 6),
      len: s.len,
      metal: METAL.plain,
    });
  });
  rest(9, money.slabs.length);

  const accounts = build("accounts", 4);
  stand(11, "accounts", accounts, METAL.ink);
  const across = 60;
  let [c, r] = [0, 0];
  for (let i = accounts.slabs.length; i < BARS; ) {
    const x = (c - (across - 1) / 2) * 1.1;
    const z = 11 - r * 0.46;
    if (++c === across) [c, r] = [0, r + 1];
    // Leave the ground under the figure clear, and let the near edge thin out
    // instead of stopping dead.
    if (Math.abs(z) < accounts.depth / 2 + 0.12 && Math.abs(x) < accounts.width / 2 + 0.2) continue;
    if (rand() > (11 - z) / 7) continue;
    put(11, i++, x, -0.05, z, { metal: METAL.plain, ao: 0.8, order: rand() });
  }

  const hours = build("hours", 2);
  stand(12, "hours", hours, METAL.ink);
  rest(12, hours.slabs.length);
}
