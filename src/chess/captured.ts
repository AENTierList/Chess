import { PIECE_VALUE } from './position';
import type { Color } from '../types';

const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const ORDER = ['p', 'n', 'b', 'r', 'q'];

export interface Captured {
  /** piece letters (p, n, b, r, q) each side has taken from the other, weakest first */
  taken: Record<Color, string[]>;
  /** material on the board, White minus Black, in pawn units */
  diff: number;
}

/**
 * Captured pieces read from the position alone (works for loaded and edited positions too).
 * A piece beyond the starting count can only come from a promotion, so it is not counted as
 * a captured pawn.
 */
export function capturedPieces(fen: string): Captured {
  const count: Record<Color, Record<string, number>> = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  let diff = 0;
  for (const ch of fen.split(' ')[0]) {
    const t = ch.toLowerCase();
    if (!(t in START)) continue;
    const c: Color = ch === t ? 'b' : 'w';
    count[c][t]++;
    diff += (c === 'w' ? 1 : -1) * PIECE_VALUE[t];
  }
  const missing = (c: Color) => {
    const promoted = ORDER.filter((t) => t !== 'p').reduce((n, t) => n + Math.max(0, count[c][t] - START[t]), 0);
    return ORDER.flatMap((t) => {
      const n = Math.max(0, START[t] - count[c][t] - (t === 'p' ? promoted : 0));
      return Array<string>(n).fill(t);
    });
  };
  return { taken: { w: missing('b'), b: missing('w') }, diff };
}
