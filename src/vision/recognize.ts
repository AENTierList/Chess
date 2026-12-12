// Reads a chess position from a screenshot. Pure pixel code, no dependencies: everything
// runs on the device and no image ever leaves it.
//
// 1. findBoard: searches the 8x8 light/dark pattern (top-left square is always light).
// 2. Every square is reduced to a small silhouette of its piece. Pieces are grey/white
//    (hardly any colour), board squares are clearly coloured, so saturation separates them.
// 3. The silhouette is compared with the six known shapes; brightness gives the colour.
// 4. Two tinted squares = last move, which tells whose turn it is.
import { SHAPES } from './shapes';

export interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface BoardRect {
  x: number;
  y: number;
  size: number;
  /** contrast of the light/dark pattern relative to its noise */
  score: number;
}

export interface RecognizedCell {
  /** e.g. "wK", "bP" or null for an empty square */
  piece: string | null;
  /** true when the square should be checked by the user */
  uncertain: boolean;
}

export interface Recognition {
  rect: BoardRect;
  /** 64 squares in screen order, starting top-left */
  cells: RecognizedCell[];
  /** screen indices of the squares tinted as "last move" */
  highlighted: number[];
  /** side that made the last move, if the tinted squares show it */
  lastMover: 'w' | 'b' | null;
  /** guess for the colour at the bottom of the screen */
  bottomGuess: 'w' | 'b';
}

export const GRID = 24;
const MIN_SCORE = 1.2;
const MAX_PIECE_SATURATION = 24;
const MIN_COVER = 0.06;
const MIN_MATCH = 0.8;
const MIN_LEAD = 0.05;

function luminance(p: Pixels): Float32Array {
  const out = new Float32Array(p.width * p.height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = 0.3 * p.data[j] + 0.59 * p.data[j + 1] + 0.11 * p.data[j + 2];
  return out;
}

function shrink(src: Float32Array, w: number, h: number, f: number) {
  const W = Math.floor(w / f);
  const H = Math.floor(h / f);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) sum += src[(y * f + dy) * w + x * f + dx];
      out[y * W + x] = sum / (f * f);
    }
  return { data: out, w: W, h: H };
}

/** Light/dark contrast, sampled near the top-right and bottom-left corner of every square (free of pieces and coordinates). */
function patternScore(l: Float32Array, w: number, h: number, x0: number, y0: number, size: number, inset: number): number {
  const c = size / 8;
  let nL = 0, sL = 0, qL = 0, nD = 0, sD = 0, qD = 0;
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      for (let k = 0; k < 2; k++) {
        const x = Math.round(x0 + (f + (k ? inset : 1 - inset)) * c - 0.5);
        const y = Math.round(y0 + (r + (k ? 1 - inset : inset)) * c - 0.5);
        if (x < 0 || y < 0 || x >= w || y >= h) return -1;
        const v = l[y * w + x];
        if ((r + f) % 2 === 0) { nL++; sL += v; qL += v * v; } else { nD++; sD += v; qD += v * v; }
      }
    }
  const mL = sL / nL;
  const mD = sD / nD;
  const sd = Math.sqrt(Math.max(0, qL / nL - mL * mL)) + Math.sqrt(Math.max(0, qD / nD - mD * mD));
  return (mL - mD) / (sd + 6);
}

export function findBoard(p: Pixels): BoardRect | null {
  const full = luminance(p);
  const f = Math.max(1, Math.round(Math.min(p.width, p.height) / 150));
  const s = shrink(full, p.width, p.height, f);
  const max = Math.min(s.w, s.h);
  let best: BoardRect = { x: 0, y: 0, size: max, score: -1 };
  for (let size = max; size >= Math.max(40, max * 0.3); size -= Math.max(0.5, size * 0.018)) {
    const step = Math.max(0.5, size / 42);
    for (let y = 0; y <= s.h - size + 0.5; y += step)
      for (let x = 0; x <= s.w - size + 0.5; x += step) {
        const score = patternScore(s.data, s.w, s.h, x, y, size, 0.14);
        if (score > best.score) best = { x, y, size, score };
      }
  }
  if (best.score <= 0) return null;

  // Refine on the original pixels: move the seven inner grid lines of each axis to where the
  // light/dark step is sharpest.
  let x = best.x * f, y = best.y * f, c = (best.size * f) / 8;
  const fit = (start: number, cross: number, horizontal: boolean) => {
    const at = (along: number, across: number) => {
      const px = Math.round(horizontal ? along : across);
      const py = Math.round(horizontal ? across : along);
      return px < 0 || py < 0 || px >= p.width || py >= p.height ? 0 : full[py * p.width + px];
    };
    const cell = c;
    let top = { start, cell, v: -Infinity };
    for (let dc = -0.04 * cell; dc <= 0.04 * cell; dc += Math.max(0.1, cell * 0.002))
      for (let ds = -0.22 * cell; ds <= 0.22 * cell; ds += Math.max(0.5, cell * 0.006)) {
        let v = 0;
        for (let k = 1; k < 8; k++) {
          const line = start + ds + k * (cell + dc);
          for (let r = 0; r < 8; r++)
            for (const t of [0.3, 0.5, 0.7]) {
              const q = cross + (r + t) * cell;
              // even (k + r): a light square starts at this line
              v += (at(line + 1, q) - at(line - 2, q)) * ((k + r) % 2 === 0 ? 1 : -1);
            }
        }
        if (v > top.v) top = { start: start + ds, cell: cell + dc, v };
      }
    return top;
  };
  const fx = fit(x, y, true);
  const fy = fit(y, x, false);
  c = (fx.cell + fy.cell) / 2;
  // keep the board centre of each axis when averaging the two cell sizes
  x = fx.start + 4 * (fx.cell - c);
  y = fy.start + 4 * (fy.cell - c);
  const inner = (v: number, limit: number) => Math.max(0, Math.min(v, limit - 8 * c));
  const size = 8 * c;
  const score = patternScore(full, p.width, p.height, inner(x, p.width), inner(y, p.height), Math.min(size, p.width, p.height), 0.08);
  return score >= MIN_SCORE ? { x, y, size, score } : null;
}

interface CellInfo {
  mask: Float32Array;
  cover: number;
  lum: number;
  bg: [number, number, number];
}

/** Silhouette (share of nearly colourless pixels per grid point), brightness and background colour of a square. */
export function readCell(p: Pixels, x0: number, y0: number, c: number): CellInfo {
  const mask = new Float32Array(GRID * GRID);
  const count = new Float32Array(GRID * GRID);
  let n = 0, grey = 0, lum = 0, bn = 0;
  const bg: [number, number, number] = [0, 0, 0];
  const pad = c * 0.03;
  for (let y = Math.ceil(y0 + pad); y < y0 + c - pad; y++)
    for (let x = Math.ceil(x0 + pad); x < x0 + c - pad; x++) {
      if (x < 0 || y < 0 || x >= p.width || y >= p.height) continue;
      const j = (y * p.width + x) * 4;
      const r = p.data[j], g = p.data[j + 1], b = p.data[j + 2];
      const i = Math.min(GRID - 1, Math.floor(((y - y0) / c) * GRID)) * GRID + Math.min(GRID - 1, Math.floor(((x - x0) / c) * GRID));
      n++;
      count[i]++;
      if (Math.max(r, g, b) - Math.min(r, g, b) <= MAX_PIECE_SATURATION) {
        mask[i]++;
        grey++;
        lum += 0.3 * r + 0.59 * g + 0.11 * b;
      } else {
        bg[0] += r;
        bg[1] += g;
        bg[2] += b;
        bn++;
      }
    }
  for (let i = 0; i < mask.length; i++) mask[i] = count[i] ? mask[i] / count[i] : 0;
  return { mask, cover: n ? grey / n : 0, lum: grey ? lum / grey : 0, bg: bn ? [bg[0] / bn, bg[1] / bn, bg[2] / bn] : [0, 0, 0] };
}

/** Overlap (0..1) of a silhouette with a known shape; small offsets are tolerated. */
function similarity(mask: Float32Array, shape: Float32Array): number {
  let best = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      let inter = 0, union = 0;
      for (let y = 0; y < GRID; y++)
        for (let x = 0; x < GRID; x++) {
          const a = mask[y * GRID + x];
          const yy = y + dy, xx = x + dx;
          const b = yy < 0 || xx < 0 || yy >= GRID || xx >= GRID ? 0 : shape[yy * GRID + xx];
          inter += Math.min(a, b);
          union += Math.max(a, b);
        }
      if (union) best = Math.max(best, inter / union);
    }
  return best;
}

let shapes: [string, Float32Array][] | null = null;
function knownShapes() {
  shapes ??= Object.entries(SHAPES).map(([k, hex]) => [k, Float32Array.from(hex, (ch) => parseInt(ch, 16) / 15)]);
  return shapes;
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

export function recognize(p: Pixels): Recognition | null {
  const rect = findBoard(p);
  if (!rect) return null;
  const c = rect.size / 8;
  const infos = Array.from({ length: 64 }, (_, i) => readCell(p, rect.x + (i % 8) * c, rect.y + Math.floor(i / 8) * c, c));

  const cells = infos.map(({ mask, cover, lum }): RecognizedCell => {
    if (cover < MIN_COVER) return { piece: null, uncertain: cover > MIN_COVER / 2 };
    const ranked = knownShapes().map(([k, s]) => ({ k, v: similarity(mask, s) })).sort((a, b) => b.v - a.v);
    const [a, b] = ranked;
    if (a.v < 0.45) return { piece: null, uncertain: true };
    return { piece: (lum > 150 ? 'w' : 'b') + a.k, uncertain: a.v < MIN_MATCH || a.v - b.v < MIN_LEAD || (lum > 130 && lum < 180) };
  });

  // Last move: squares whose background differs clearly from the others of the same shade.
  const shade = (i: number) => (Math.floor(i / 8) + (i % 8)) % 2;
  const mid = [0, 1].map((s) => [0, 1, 2].map((ch) => median(infos.filter((_, i) => shade(i) === s).map((x) => x.bg[ch]))));
  const highlighted = infos.flatMap((x, i) => {
    const m = mid[shade(i)];
    return Math.hypot(x.bg[0] - m[0], x.bg[1] - m[1], x.bg[2] - m[2]) > 30 ? [i] : [];
  });
  const movers = new Set(highlighted.map((i) => cells[i].piece?.[0]).filter(Boolean));
  const lastMover = highlighted.length === 2 && movers.size === 1 ? ([...movers][0] as 'w' | 'b') : null;

  const row = (col: string) => {
    const r = cells.flatMap((x, i) => (x.piece?.[0] === col ? [Math.floor(i / 8)] : []));
    return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 3.5;
  };
  return { rect, cells, highlighted, lastMover, bottomGuess: row('w') >= row('b') ? 'w' : 'b' };
}
