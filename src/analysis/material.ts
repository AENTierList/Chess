import { Chess, type Move, type Square } from 'chess.js';
import { PIECE_VALUE, materialBalance, moveToUci } from '../chess/position';
import type { Color } from '../types';

/**
 * Static material analysis used by the sacrifice detector. This is NOT an evaluation
 * function and never replaces Stockfish: it only answers "how much material does a move
 * give up if the opponent plays the best capture sequence?" via a capture-only
 * quiescence search (with full check evasions), alpha-beta pruned and depth limited.
 */

const MATE = 1000;

function mvvLva(m: Move): number {
  const victim = m.captured ? PIECE_VALUE[m.captured] : 0;
  const promo = m.promotion ? PIECE_VALUE[m.promotion] : 0;
  return victim * 10 + promo * 10 - PIECE_VALUE[m.piece];
}

/** Material balance (pawn units) for the side to move after best play of captures. */
export function qsearch(c: Chess, alpha: number, beta: number, depth: number): number {
  const inCheck = c.inCheck();
  const all = c.moves({ verbose: true });
  if (all.length === 0) return inCheck ? -MATE : 0;
  const standPat = materialBalance(c, c.turn());
  if (!inCheck) {
    if (standPat >= beta) return standPat;
    if (standPat > alpha) alpha = standPat;
    if (depth <= 0) return standPat;
  } else if (depth <= -4) {
    return standPat; // hard stop for long checking sequences
  }
  const moves = inCheck ? all : all.filter((m) => m.captured || m.promotion);
  moves.sort((a, b) => mvvLva(b) - mvvLva(a));
  let best = inCheck ? -MATE : standPat;
  for (const m of moves) {
    c.move(m);
    const score = -qsearch(c, -beta, -alpha, depth - 1);
    c.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

export interface MoveFacts {
  uci: string;
  san: string;
  piece: string;
  from: Square;
  to: Square;
  isCapture: boolean;
  givesCheck: boolean;
  givesMate: boolean;
  /** pawn units the mover is down after the opponent's best capture reply (>0 = material given) */
  materialLoss: number;
  /** the moved piece stands attacked but cannot be won profitably (apparent sacrifice) */
  apparentSacrifice: boolean;
  /** material the mover would win next move if the opponent did nothing (threat size) */
  threatGain: number;
  /** destination is within two squares of the enemy king */
  nearKing: boolean;
}

const QDEPTH = 8;

function flipTurn(fen: string): string | null {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  try {
    const c = new Chess(p.join(' '));
    return c.fen();
  } catch {
    return null;
  }
}

function kingSquare(c: Chess, color: Color): Square | null {
  return c.findPiece({ type: 'k', color })[0] ?? null;
}

export function distance(a: string, b: string): number {
  return Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(a.charCodeAt(1) - b.charCodeAt(1)));
}

/** Computes material facts for every legal move of the position. */
export function analyzeMoves(fen: string): MoveFacts[] {
  const c = new Chess(fen);
  const me = c.turn();
  const opp: Color = me === 'w' ? 'b' : 'w';
  const before = materialBalance(c, me);
  const enemyKing = kingSquare(c, opp);
  // Captures already available before the move: a "threat" must exceed this baseline.
  const baselineThreat = Math.max(0, qsearch(new Chess(fen), -MATE - 1, MATE + 1, 4) - before);
  const out: MoveFacts[] = [];
  for (const m of c.moves({ verbose: true })) {
    c.move(m);
    const givesCheck = c.inCheck();
    const givesMate = c.isCheckmate();
    // Opponent to move: their best capture outcome, converted back to our perspective.
    const after = givesMate ? MATE : -qsearch(c, -MATE - 1, MATE + 1, QDEPTH);
    const materialLoss = Math.max(-MATE, Math.min(MATE, before - after));
    const attacked = c.isAttacked(m.to, opp);
    let threatGain = 0;
    if (!givesCheck && !givesMate) {
      const flipped = flipTurn(c.fen());
      if (flipped) {
        const f = new Chess(flipped);
        const now = materialBalance(f, me);
        threatGain = Math.max(0, qsearch(f, -MATE - 1, MATE + 1, 4) - now);
        if (threatGain >= MATE / 2) threatGain = 0; // king "captures" are not real threats
        if (threatGain <= baselineThreat) threatGain = 0;
      }
    }
    c.undo();
    out.push({
      uci: moveToUci(m),
      san: m.san,
      piece: m.piece,
      from: m.from,
      to: m.to,
      isCapture: !!m.captured,
      givesCheck,
      givesMate,
      materialLoss: Math.round(materialLoss * 10) / 10,
      apparentSacrifice: attacked && materialLoss < 1 && m.piece !== 'k',
      threatGain,
      nearKing: enemyKing ? distance(m.to, enemyKing) <= 2 : false,
    });
  }
  return out;
}

/** Kind of sacrifice from the material balance lost and the moved piece. */
export function sacrificeKind(loss: number, piece?: string): 'pawn' | 'exchange' | 'piece' | 'queen' {
  if (loss >= 8) return 'queen';
  if (loss >= 3) return 'piece';
  if (loss >= 1.5 && piece === 'r') return 'exchange';
  if (loss >= 2 && (piece === 'n' || piece === 'b')) return 'piece'; // e.g. Bxh7+ (bishop for pawn)
  if (loss >= 2) return 'exchange';
  return 'pawn';
}
