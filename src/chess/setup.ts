import { Chess, type Square } from 'chess.js';
import type { Color } from '../types';
import { checkFen, sideToMove, squareToXY, xyToSquare } from './position';

/** 64 squares in screen order (top-left first); e.g. "wK" or null. `bottom` says which colour sits below. */
export type Cells = (string | null)[];

export interface Setup {
  cells: Cells;
  bottom: Color;
  turn: Color;
  /** castling rights the user allows, as in FEN ("KQkq"); impossible ones are ignored */
  castling: string;
  /** last move shown on the source image (screen indices), used for en passant */
  lastMove?: number[];
}

export const EMPTY_CELLS: Cells = Array(64).fill(null);

export const cellSquare = (i: number, bottom: Color): Square => xyToSquare(i % 8, Math.floor(i / 8), bottom)!;

function cellIndex(sq: string, bottom: Color): number {
  const { x, y } = squareToXY(sq, bottom);
  return y * 8 + x;
}

export function setupFromFen(fen: string, bottom: Color): Setup {
  const cells: Cells = Array(64).fill(null);
  for (const row of new Chess(fen).board()) for (const p of row) if (p) cells[cellIndex(p.square, bottom)] = p.color + p.type.toUpperCase();
  const rights = fen.split(' ')[2];
  return { cells, bottom, turn: sideToMove(fen), castling: rights === '-' ? '' : rights };
}

const CASTLING: [string, string, string][] = [['K', 'e1', 'h1'], ['Q', 'e1', 'a1'], ['k', 'e8', 'h8'], ['q', 'e8', 'a8']];

/** Castling rights that the placement allows (king and rook on their home squares). */
export function possibleCastling(cells: Cells, bottom: Color): string {
  return CASTLING.filter(([flag, king, rook]) => {
    const c = flag === flag.toUpperCase() ? 'w' : 'b';
    return cells[cellIndex(king, bottom)] === `${c}K` && cells[cellIndex(rook, bottom)] === `${c}R`;
  }).map(([flag]) => flag).join('');
}

function enPassant(s: Setup): string {
  if (s.lastMove?.length !== 2) return '-';
  const [a, b] = s.lastMove;
  const to = s.cells[a] ? a : b;
  const from = to === a ? b : a;
  const mover = s.turn === 'w' ? 'b' : 'w';
  if (s.cells[to] !== `${mover}P` || s.cells[from]) return '-';
  const f = cellSquare(from, s.bottom);
  const t = cellSquare(to, s.bottom);
  const [start, skipped, end] = mover === 'w' ? ['2', '3', '4'] : ['7', '6', '5'];
  return f[0] === t[0] && f[1] === start && t[1] === end ? `${f[0]}${skipped}` : '-';
}

/** Turns the edited position into a FEN, or explains (German) why it cannot be analysed. */
export function buildSetupFen(s: Setup): { ok: true; fen: string } | { ok: false; error: string } {
  for (const [c, name] of [['w', 'Weiß'], ['b', 'Schwarz']] as const) {
    const own = s.cells.filter((p) => p?.[0] === c);
    const kings = own.filter((p) => p === `${c}K`).length;
    if (kings !== 1) return { ok: false, error: kings ? `${name} hat mehr als einen König.` : `${name} hat keinen König.` };
    const pawns = own.filter((p) => p === `${c}P`).length;
    if (pawns > 8) return { ok: false, error: `${name} hat mehr als 8 Bauern.` };
    if (own.length > 16) return { ok: false, error: `${name} hat mehr als 16 Figuren.` };
  }
  if (s.cells.some((p, i) => p?.[1] === 'P' && (i < 8 || i >= 56))) return { ok: false, error: 'Auf der ersten und letzten Reihe dürfen keine Bauern stehen.' };

  const ranks: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = '';
    let gap = 0;
    for (const file of 'abcdefgh') {
      const p = s.cells[cellIndex(`${file}${rank}`, s.bottom)];
      if (!p) {
        gap++;
        continue;
      }
      if (gap) row += gap;
      gap = 0;
      row += p[0] === 'w' ? p[1] : p[1].toLowerCase();
    }
    ranks.push(row + (gap || ''));
  }
  const possible = possibleCastling(s.cells, s.bottom);
  const rights = [...'KQkq'].filter((f) => possible.includes(f) && s.castling.includes(f)).join('') || '-';
  const r = checkFen(`${ranks.join('/')} ${s.turn} ${rights} ${enPassant(s)} 0 1`);
  if (!r.ok) return { ok: false, error: 'Diese Stellung ist nicht möglich.' };

  // The side that has just moved must not be in check (also rules out adjacent kings).
  const chess = new Chess(r.fen);
  const other: Color = s.turn === 'w' ? 'b' : 'w';
  const king = chess.findPiece({ type: 'k', color: other })[0];
  if (king && chess.isAttacked(king, s.turn)) {
    const [inCheck, mover] = other === 'w' ? ['Weiß', 'Schwarz'] : ['Schwarz', 'Weiß'];
    return { ok: false, error: `${inCheck} steht im Schach, aber ${mover} ist am Zug. Bitte „Am Zug“ oder die Figuren prüfen.` };
  }
  return { ok: true, fen: r.fen };
}
