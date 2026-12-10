import { Chess, validateFen, type Square, type Move } from 'chess.js';
import type { Color } from '../types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Transposition key: piece placement, side to move, castling rights and en-passant square.
 * chess.js (>=1.0) only writes an en-passant square when a legal en-passant capture exists,
 * so two move orders reaching the same position produce the same key.
 */
export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function sideToMove(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

export function checkFen(fen: string): { ok: true; fen: string } | { ok: false; error: string } {
  const trimmed = fen.trim().replace(/\s+/g, ' ');
  const parts = trimmed.split(' ');
  // Accept FENs without move counters.
  const full = parts.length === 4 ? `${trimmed} 0 1` : parts.length === 5 ? `${trimmed} 1` : trimmed;
  const v = validateFen(full);
  if (!v.ok) return { ok: false, error: v.error ?? 'Ungültige FEN' };
  try {
    const c = new Chess(full);
    return { ok: true, fen: c.fen() };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export function parseUci(uci: string): { from: Square; to: Square; promotion?: string } {
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

export function moveToUci(m: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${m.from}${m.to}${m.promotion ?? ''}`;
}

/** Plays a UCI move on a copy of the position. Returns null if illegal. */
export function playUci(fen: string, uci: string): { fen: string; move: Move } | null {
  const c = new Chess(fen);
  try {
    const move = c.move(parseUci(uci));
    return { fen: c.fen(), move };
  } catch {
    return null;
  }
}

/** Converts a UCI line to SAN, stopping at the first illegal move. */
export function uciLineToSan(fen: string, line: string[], max = line.length): string[] {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const uci of line.slice(0, max)) {
    try {
      out.push(c.move(parseUci(uci)).san);
    } catch {
      break;
    }
  }
  return out;
}

/** Formats SAN moves with move numbers, e.g. "12... Nf3 13. Qd2". */
export function formatSanLine(fen: string, sans: string[]): string {
  const parts = fen.split(' ');
  let moveNo = parseInt(parts[5] ?? '1', 10) || 1;
  let white = parts[1] !== 'b';
  const out: string[] = [];
  sans.forEach((san, i) => {
    if (white) out.push(`${moveNo}. ${san}`);
    else {
      out.push(i === 0 ? `${moveNo}... ${san}` : san);
      moveNo++;
    }
    white = !white;
  });
  return out.join(' ');
}

export function materialOf(c: Chess, color: Color): number {
  let sum = 0;
  for (const row of c.board()) for (const sq of row) if (sq && sq.color === color) sum += PIECE_VALUE[sq.type];
  return sum;
}

export function materialBalance(c: Chess, color: Color): number {
  return materialOf(c, color) - materialOf(c, color === 'w' ? 'b' : 'w');
}

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

/** a1 is dark, h1 light, a8 light, h8 dark (file index 0-7 + rank number 1-8 even = light). */
export function isLightSquare(sq: string): boolean {
  return (sq.charCodeAt(0) - 97 + parseInt(sq[1], 10)) % 2 === 0;
}

export function squareToXY(sq: string, orientation: Color): { x: number; y: number } {
  const file = sq.charCodeAt(0) - 97;
  const rank = parseInt(sq[1], 10) - 1;
  return orientation === 'w' ? { x: file, y: 7 - rank } : { x: 7 - file, y: rank };
}

export function xyToSquare(x: number, y: number, orientation: Color): Square | null {
  if (x < 0 || x > 7 || y < 0 || y > 7) return null;
  const file = orientation === 'w' ? x : 7 - x;
  const rank = orientation === 'w' ? 7 - y : y;
  return `${FILES[file]}${rank + 1}` as Square;
}
