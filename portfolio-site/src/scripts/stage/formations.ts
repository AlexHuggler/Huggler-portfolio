/**
 * Formations: where each of the 5,040 bars stands in each scene.
 *
 * Every scene is a unit chart. A bar stands for something you can count (one
 * account, one line of SQL, twenty call records), the counts come from
 * src/data/stage.ts, and bars a scene doesn't need are scaled to nothing
 * rather than left lying around, so what you see is the number.
 */
import { axisAngle, noise2, prng, qmul, smoothstep, type Quat, type Vec3 } from "./math";
import { ROW, figure, type Slab } from "./numerals";

/** 7! bars. Divides evenly by almost everything the scenes need. */
export const BARS = 5040;
export const TEX_W = 256; // stored() in shaders.ts knows it too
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
  /** Hours of work saved a month, and how many make a working day. */
  hours: number;
  workday: number;
  code: CodeLine[];
}

export const SCENES = [
  "tower", "three", "forecasts", "field", "wall", "tiers", "code", "finish", "tests",
  // The home page's story, in order. A bar keeps its number all the way through.
  "flat", "money", "crowd", "found", "accounts", "days", "free", "yours", "name",
] as const;
export type SceneName = (typeof SCENES)[number];
/** Scenes that spell out a figure in bars. */
export type FigureScene = "money" | "accounts" | "yours" | "name";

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
  flat: { target: [0, 0, 0], az: 0, el: 0, w: 20, h: 6, r: 14 },
  money: { target: [0, 0, 0], az: -20, el: 9, w: 20, h: 6, r: 14 },
  crowd: { target: [0, 0, 0], az: -16, el: 17, w: 31, h: 11, r: 30 },
  found: { target: [0, 0, 0], az: -10, el: 20, w: 33, h: 12, r: 30 },
  accounts: { target: [0, 0, 0], az: -20, el: 13, w: 24, h: 7, r: 26 },
  days: { target: [0, 0, 0], az: -24, el: 24, w: 26, h: 10, r: 16 },
  free: { target: [0, 0, 0], az: -14, el: 30, w: 26, h: 10, r: 16 },
  yours: { target: [0, 0, 0], az: -20, el: 9, w: 20, h: 6, r: 14 },
  name: { target: [0, 0, 0], az: -13, el: 8, w: 20, h: 3, r: 14 },
};

/** Where the line of light that searches the crowd starts and stops, from left to right. */
export const SWEEP = [-25, 34] as const;

const QX90 = axisAngle([1, 0, 0], Math.PI / 2);
const QY90 = axisAngle([0, 1, 0], Math.PI / 2);
const QZ90 = axisAngle([0, 0, 1], Math.PI / 2);
const Q0: Quat = [0, 0, 0, 1];

interface Put {
  q?: Quat;
  len?: number;
  scale?: number;
  metal?: number;
  /** 1 = open to the light, 0 = buried. Below 0, the bar has something to hide: it gives itself away near the pointer. */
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
  tallies: Tallies;
}
/**
 * For the two moves that count something: how far along the move each bar
 * stands up, or is gone, in order. So a caption can count what is on screen.
 */
export type Tallies = Partial<Record<SceneName, number[]>>;

/** Builds every scene, giving the page a turn between them. */
export async function buildFormations(d: StageData): Promise<FormationTexture> {
  const height = ROWS * TEXELS * SCENES.length;
  const data = new Float32Array(TEX_W * height * 4);

  const put = (scene: number, i: number, x: number, y: number, z: number, o: Put = {}) => {
    const { q = Q0, len = 1, scale = 1, metal = METAL.plain, ao = 1, order = 0.5 } = o;
    const line = TEX_W * 4;
    let at = (scene * ROWS + Math.floor(i / TEX_W)) * TEXELS * line + (i % TEX_W) * 4;
    data[at] = x;
    data[at + 1] = y;
    data[at + 2] = z;
    data[at + 3] = len;
    at += line;
    for (let k = 0; k < 4; k++) data[at + k] = q[k];
    at += line;
    data[at] = metal;
    data[at + 1] = ao;
    data[at + 2] = order;
    data[at + 3] = scale;
  };

  const views = { ...VIEWS };
  const tallies: Tallies = {};
  let standing: number[] = [];
  const scenes: (() => unknown)[] = [
    () => ribbons(put, d),
    () => (standing = field(put, d)),
    () => tests(put, d, standing),
    () => wall(put, d),
    () => tiers(put, d),
    () => code(put, d),
    () => finish(put),
  ];
  // Everything is worked out while the page waits, so do it in small pieces.
  const breathe = () => new Promise((r) => setTimeout(r));
  for (const build of scenes) {
    build();
    await breathe();
  }
  for (const _part of story(put, d, views, tallies)) await breathe();
  return { data, width: TEX_W, height, rows: ROWS, views, tallies };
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
 * The home page, told by one set of bars. The figure at the top falls apart
 * into a crowd of plates that all look alike; the ones worth a second look
 * stand up, and gather into the count of them; some of those stack up as hours
 * of work, and the hours clear away. Every bar has one place in the crowd, and
 * the figures are cut so that nobody has to travel further than they must.
 *
 * It pauses (yields) between its parts, so a slow phone never freezes.
 */
function* story(put: PutFn, d: StageData, views: Record<SceneName, View>, tallies: Tallies) {
  const [FLAT, MONEY, CROWD, FOUND, ACCOUNTS, DAYS, FREE, YOURS, NAME] = [9, 10, 11, 12, 13, 14, 15, 16, 17];
  const rand = prng(17);
  const wobble = () => (rand() - 0.5) * 2;
  const gone = { scale: 0, order: 0.1 };

  // The crowd: rows of plates, all the same, as far as you can see.
  const across = 60;
  const back = BARS / across;
  const spot = (i: number) => ({
    x: ((i % across) - (across - 1) / 2) * 1.1,
    z: (Math.floor(i / across) - (back - 1) / 2) * 0.46,
  });
  // The ones to be found are in loose groups, and near enough to the middle to be seen.
  const n = noise2(23);
  const rank = Array.from({ length: BARS }, (_, i) => {
    const [c, r] = [i % across, Math.floor(i / across)];
    const k = n(c * 0.17, r * 0.075) * 0.5 + n(c * 0.6 + 40, r * 0.25) * 0.3 + rand() * 0.5;
    return { i, k: k - 0.7 * smoothstep(19, 31, Math.abs(spot(i).x)) };
  }).sort((a, b) => b.k - a.k);
  const flagged = rank.slice(0, d.surfaced).map((r) => r.i);
  const suspect = new Set(flagged);
  // When the line of light has passed each of them by enough (search() in shaders.ts).
  const [from, to] = SWEEP;
  tallies.found = flagged.map((i) => Math.min(1, (spot(i).x + spot(i).z * 0.12 + 2.5 - from) / (to - from))).sort((a, b) => a - b);
  const lie = (i: number) => axisAngle([0, 1, 0], ((i * 7919) % 97) / 97 * 0.05 - 0.025);

  /** Stand a figure on the floor, centred, and tell the camera how big it is. */
  const cutOut = (name: FigureScene, deep: number) => {
    const f = figure(d.figures[name].text, d.figures[name].bars, deep);
    views[name] = { ...VIEWS[name], target: [0, f.height / 2, 0], box: [f.width / 2, f.height / 2, f.depth / 2] };
    return f;
  };
  const stand = (scenes: number[], i: number, s: Slab, o: Put = {}) => {
    const [x, z] = [s.x + wobble() * 0.012, s.z + wobble() * 0.012];
    const q = qmul(axisAngle([0, 1, 0], wobble() * 0.012), axisAngle([1, 0, 0], wobble() * 0.02));
    for (const scene of scenes) put(scene, i, x, s.y, z, { q, len: s.len, metal: METAL.ink, ...o });
  };
  /**
   * Pair slabs with places in the crowd, left with left and right with right.
   * Within a slice of the figure the top goes furthest from its foot.
   */
  const pair = (slabs: Slab[], places: number[]) => {
    const [a, b] = [[...slabs].sort((p, q) => p.x - q.x), [...places].sort((p, q) => spot(p).x - spot(q).x)];
    const step = 60;
    const out = new Map<number, Slab>();
    for (let from = 0; from < a.length; from += step) {
      const tall = a.slice(from, from + step).sort((p, q) => p.y - q.y || p.x - q.x);
      const far = b.slice(from, from + step).sort((p, q) => Math.abs(spot(p).z) - Math.abs(spot(q).z));
      tall.forEach((s, k) => out.set(far[k], s));
    }
    return out;
  };

  // The figure it opens with, and where its pieces land: the ground around its foot.
  const money = cutOut("money", 3);
  views.flat = { ...views.money, az: 0, el: 0 };
  yield;
  const near = Array.from({ length: BARS }, (_, i) => ({ i, far: Math.hypot(spot(i).x * 0.62, spot(i).z) }))
    .sort((a, b) => a.far - b.far)
    .slice(0, money.slabs.length)
    .map(({ i }) => i);
  const pieces = pair(money.slabs, near);
  yield;
  for (let i = 0; i < BARS; i++) {
    const s = pieces.get(i);
    const order = s ? s.at * 0.5 + (1 - s.up) * 0.3 + rand() * 0.2 : 0;
    if (s) stand([FLAT, MONEY], i, s, { order: s.at * 0.6 + s.up * 0.4 });
    else for (const scene of [FLAT, MONEY]) put(scene, i, 0, -4, 0, gone);

    const { x, z } = spot(i);
    const shy = suspect.has(i) ? -1 : 1;
    // Its neighbours turn over in rings around the place where it fell.
    const ring = Math.min(1, Math.hypot(x * 0.62, z) / 26);
    const flat = { q: lie(i), metal: METAL.plain, ao: 0.8 };
    put(CROWD, i, x, -0.05, z, { ...flat, ao: 0.8 * shy, order: s ? order : 0.12 + ring * 0.78 + rand() * 0.1 });
    if (shy > 0) put(FOUND, i, x, -0.05, z, flat);
    else put(FOUND, i, x, 0.47, z, { q: qmul(axisAngle([0, 1, 0], -Math.PI / 2 + 0.16 + wobble() * 0.12), QZ90), metal: METAL.ink, order: rand() });
  }

  // Everyone who stood up gathers into the count of them. The rest stay where they are.
  yield;
  const accounts = cutOut("accounts", 4);
  yield;
  const counted = pair(accounts.slabs, flagged);
  for (let i = 0; i < BARS; i++) {
    const s = counted.get(i);
    const { x, z } = spot(i);
    if (s) stand([ACCOUNTS], i, s, { order: s.up * 0.62 + s.at * 0.18 + rand() * 0.2 });
    else put(ACCOUNTS, i, x, -0.05, z, { q: lie(i), metal: METAL.plain, ao: 0.8 });
  }

  // Hours of work, stacked by the working day. Then the days are free.
  yield;
  const days = Math.ceil(d.hours / d.workday);
  const wide = 10;
  const rows = Math.ceil(days / wide);
  const size = 1.62;
  const desk = (day: number) => ({ x: ((day % wide) - (wide - 1) / 2) * 2.35, z: (Math.floor(day / wide) - (rows - 1) / 2) * 1.75 });
  const crew = [...counted.entries()].sort((a, b) => a[1].x - b[1].x || a[1].y - b[1].y).map(([i]) => i);
  const picked = crew.filter((_, k) => Math.floor((k * d.hours) / crew.length) !== Math.floor(((k + 1) * d.hours) / crew.length));
  const byDay = Array.from({ length: d.hours }, (_, h) => h).sort(
    (a, b) => desk(Math.floor(a / d.workday)).x - desk(Math.floor(b / d.workday)).x || (a % d.workday) - (b % d.workday),
  );
  const hourOf = new Map(byDay.map((h, k) => [picked[k], h]));
  // A tray under each stack, so an empty day is still a day.
  const trays = new Map<number, number>();
  for (let day = 0; day < days; day++) {
    const { x, z } = desk(day);
    let i = Math.round(z / 0.46 + (back - 1) / 2) * across + Math.round(x / 1.1 + (across - 1) / 2);
    while (suspect.has(i) || trays.has(i)) i++;
    trays.set(i, day);
  }
  tallies.free = [];
  for (let i = 0; i < BARS; i++) {
    const h = hourOf.get(i);
    const day = trays.get(i);
    if (h !== undefined) {
      const { x, z } = desk(Math.floor(h / d.workday));
      const level = h % d.workday;
      const sweep = (x / (wide * 2.35) + 0.5) * 0.7 + (z / (rows * 1.75) + 0.5) * 0.14;
      const y = 0.13 + (level + 0.5) * ROW * size;
      put(DAYS, i, x + wobble() * 0.03, y, z + wobble() * 0.02, {
        q: axisAngle([0, 1, 0], wobble() * 0.03),
        scale: size,
        metal: METAL.ink,
        order: sweep * 0.7 + (level / d.workday) * 0.3,
      });
      const order = sweep * 0.86 + (1 - level / d.workday) * 0.14;
      put(FREE, i, x + 1.2 + rand() * 1.6, y + 2.6 + rand() * 1.4, z + wobble() * 0.8, {
        q: axisAngle([wobble(), wobble(), wobble() + 0.01], 1.5 + rand() * 2),
        scale: 0,
        metal: METAL.ink,
        order,
      });
      tallies.free.push(order * 0.7 + 0.15); // half way through its share of the move (lift() in shaders.ts)
    } else if (day !== undefined) {
      const { x, z } = desk(day);
      for (const scene of [DAYS, FREE]) put(scene, i, x, 0.04, z, { scale: 2, metal: METAL.plain, order: 0.3 });
    } else {
      const { x, z } = spot(i);
      // The floor clears from the far side towards you, before the stacks come down.
      for (const scene of [DAYS, FREE]) put(scene, i, x, -0.05, z, { q: lie(i), scale: 0, order: suspect.has(i) ? rand() * 0.4 : (z / 38.6 + 0.5) * 0.5 });
    }
  }

  tallies.free.sort((a, b) => a - b);

  // The last figure isn't filled in yet: what it counts is up to the reader.
  yield;
  const yours = cutOut("yours", 3);
  yield;
  const text = d.figures.yours.text;
  const same = [...pieces.keys()].sort((a, b) => pieces.get(a)!.at - pieces.get(b)!.at);
  const slots = [...yours.slabs].sort((a, b) => a.at - b.at);
  for (let i = 0; i < BARS; i++) put(YOURS, i, 0, -4, 0, gone);
  slots.forEach((s, k) => {
    const open = text[s.char] === "?";
    stand([YOURS], same[k], s, { metal: open ? METAL.plain : METAL.ink, ao: open ? -1 : 1, order: s.at * 0.5 + s.up * 0.36 + rand() * 0.14 });
  });

  // And who to ask: the same bars once more, now spelling a name.
  yield;
  const name = cutOut("name", 2);
  for (let i = 0; i < BARS; i++) put(NAME, i, 0, -4, 0, gone);
  [...name.slabs]
    .sort((a, b) => a.at - b.at)
    .forEach((s, k) => stand([NAME], same[k], s, { order: s.at * 0.62 + s.up * 0.24 + rand() * 0.14 }));
}
