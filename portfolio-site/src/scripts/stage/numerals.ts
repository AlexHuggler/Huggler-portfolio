/**
 * Figures built out of bars.
 *
 * Takes the outline of some text in the site's own typeface, slices it into
 * rows and lays bars along each row. The text comes out made of exactly the
 * number of bars asked for, so "$900K" can be 900 bars at $1,000 each.
 */
import font from "./glyphs.json";

type Point = [x: number, y: number];
/** One bar of the figure. Units are bars: a bar is 1 long, rows are ROW apart. */
export interface Slab {
  x: number;
  y: number;
  z: number;
  len: number;
  /** Across the figure, 0 at its left edge and 1 at its right. */
  at: number;
  /** Up the figure, 0 at the bottom and 1 at the top. */
  up: number;
  /** Which character of the text it belongs to. */
  char: number;
}
export interface Figure {
  slabs: Slab[];
  width: number;
  height: number;
  depth: number;
}

export const ROW = 0.0876;
const DEEP = 0.3825;
const TRACK = 30; // letterspacing, in font units: each letter shows a side, so they need air

/** The text's outline as straight edges, in font units, starting at x = 0. */
function outline(text: string): { edges: [Point, Point][]; starts: number[]; width: number } {
  const edges: [Point, Point][] = [];
  const starts: number[] = [];
  let left = 0;
  for (const ch of text) {
    starts.push(left);
    const glyph = (font.glyphs as Record<string, { w: number; d: string }>)[ch];
    if (!glyph) throw new Error(`numerals: no outline for "${ch}" (scripts/generate_numerals.py)`);
    let start: Point = [0, 0];
    let pen: Point = [0, 0];
    const to = (p: Point) => {
      edges.push([
        [pen[0] + left, pen[1]],
        [p[0] + left, p[1]],
      ]);
      pen = p;
    };
    for (const [, op, args] of glyph.d.matchAll(/([MLQZ])([^MLQZ]*)/g)) {
      const [a, b, c, d] = (args.match(/-?\d+/g) ?? []).map(Number);
      if (op === "M") start = pen = [a, b];
      else if (op === "L") to([a, b]);
      else if (op === "Z") to(start);
      else {
        const from = pen;
        for (let k = 1; k <= 8; k++) {
          const t = k / 8;
          const u = 1 - t;
          to([u * u * from[0] + 2 * u * t * a + t * t * c, u * u * from[1] + 2 * u * t * b + t * t * d]);
        }
      }
    }
    left += glyph.w + TRACK;
  }
  return { edges, starts, width: left - TRACK };
}

/**
 * The same outline as ordinary type: an SVG path for each character, y down
 * from the baseline. The page shows it until the bars take over, and to anyone
 * they never load for.
 */
export function drawn(text: string): { paths: string[]; width: number; height: number; drop: number } {
  const { edges, starts, width } = outline(text);
  const ys = edges.flatMap(([a, b]) => [a[1], b[1]]);
  const paths = [...text].map((ch, i) => {
    const { d } = (font.glyphs as Record<string, { d: string }>)[ch];
    return d.replace(/(-?\d+) (-?\d+)/g, (_, x, y) => `${Number(x) + starts[i]} ${-Number(y)}`);
  });
  return { paths, width, height: Math.max(...ys), drop: -Math.min(...ys) };
}

/** The stretches of a horizontal line that lie inside the outline. */
function runs(edges: [Point, Point][], y: number): [from: number, to: number][] {
  const hits: [x: number, turn: number][] = [];
  // Most edges are nowhere near the line, and this runs for hundreds of lines:
  // look at the heights before anything else.
  for (let i = 0; i < edges.length; i++) {
    const [a, b] = [edges[i][0], edges[i][1]];
    if (a[1] <= y === b[1] <= y) continue;
    hits.push([a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), b[1] > a[1] ? 1 : -1]);
  }
  hits.sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let wind = 0;
  let from = 0;
  for (const [x, turn] of hits) {
    if (wind === 0) from = x;
    wind += turn;
    if (wind === 0) out.push([from, x]);
  }
  return out;
}

/** Cut `text` out of exactly `count` bars, `deep` of them front to back. */
export function figure(text: string, count: number, deep: number): Figure {
  const { edges, starts, width } = outline(text);
  const ys = edges.flatMap(([a, b]) => [a[1], b[1]]);
  const [low, high] = [Math.min(...ys), Math.max(...ys)];
  const slice = (rows: number) => {
    const step = font.cap / rows;
    const lines: { y: number; run: [number, number] }[] = [];
    for (let k = Math.floor(low / step); k * step < high; k++) {
      for (const run of runs(edges, (k + 0.5) * step)) lines.push({ y: k + 0.5, run });
    }
    return lines;
  };
  // As many rows as the bars allow, then split the longest until they are all used.
  let [rows, over] = [8, 160];
  while (over - rows > 1) {
    const middle = (rows + over) >> 1;
    if (slice(middle).length * deep <= count) rows = middle;
    else over = middle;
  }
  const unit = (rows * ROW) / font.cap; // bars per font unit
  const bars = slice(rows).flatMap(({ y, run }) =>
    Array.from({ length: deep }, (_, d) => ({ y: y * ROW, z: (d - (deep - 1) / 2) * DEEP, from: run[0] * unit, to: run[1] * unit })),
  );
  while (bars.length < count) {
    let longest = bars[0];
    let most = longest.to - longest.from;
    for (const b of bars) {
      if (b.to - b.from <= most) continue;
      longest = b;
      most = b.to - b.from;
    }
    const middle = (longest.from + longest.to) / 2;
    bars.push({ ...longest, from: middle });
    longest.to = middle;
  }
  const w = width * unit;
  const h = high * unit;
  return {
    slabs: bars.map(({ y, z, from, to }) => ({
      x: (from + to) / 2 - w / 2,
      y,
      z,
      len: Math.max(0.05, to - from - 0.02),
      at: (from + to) / 2 / w,
      up: Math.max(0, y / h),
      char: starts.filter((x) => x * unit <= (from + to) / 2).length - 1,
    })),
    width: w,
    height: h,
    depth: deep * DEEP,
  };
}
