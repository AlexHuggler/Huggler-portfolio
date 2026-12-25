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
function outline(text: string): { edges: [Point, Point][]; width: number } {
  const edges: [Point, Point][] = [];
  let left = 0;
  for (const ch of text) {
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
  return { edges, width: left - TRACK };
}

/** The stretches of a horizontal line that lie inside the outline. */
function runs(edges: [Point, Point][], y: number): [from: number, to: number][] {
  const hits: [x: number, turn: number][] = [];
  for (const [[ax, ay], [bx, by]] of edges) {
    if (ay <= y === by <= y) continue;
    hits.push([ax + ((y - ay) / (by - ay)) * (bx - ax), by > ay ? 1 : -1]);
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
  const { edges, width } = outline(text);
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
    const longest = bars.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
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
    })),
    width: w,
    height: h,
    depth: deep * DEEP,
  };
}
