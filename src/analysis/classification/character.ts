import { Chess, type Move } from 'chess.js';
import { materialBalance } from '../../chess/position';
import { qsearch } from '../material';
import type { Color } from '../../types';

/**
 * Character of a played move ("offensiv", "defensiv", "positionell", …), derived
 * deterministically from the position: checks, material won or given up after the
 * opponent's best capture sequence (quiescence search), new threats and parried threats.
 * It describes WHAT the move does, not how good it is – quality comes from Stockfish.
 */
export type MoveCharacterKind = 'mate' | 'sacrifice' | 'offensive' | 'exchange' | 'defensive' | 'positional';

export interface MoveCharacter {
  kind: MoveCharacterKind;
  label: string;
  detail: string;
}

export const CHARACTER_LABELS: Record<MoveCharacterKind, string> = {
  mate: 'Matt',
  sacrifice: 'Opfer',
  offensive: 'Offensiv',
  exchange: 'Abtausch',
  defensive: 'Defensiv',
  positional: 'Positionell',
};

const BIG = 1000;
const Q = 6;

/** Material the side NOT to move could win if it were its turn (0 if the flip is illegal). */
function threatOf(c: Chess): number {
  const p = c.fen().split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  let f: Chess;
  try {
    f = new Chess(p.join(' '));
  } catch {
    return 0; // side to move is in check – flipping is illegal
  }
  const side = f.turn();
  const gain = qsearch(f, -BIG - 1, BIG + 1, 4) - materialBalance(f, side);
  return gain >= BIG / 2 ? 0 : Math.max(0, gain);
}

const round = (x: number) => Math.round(x * 10) / 10;
const fmt = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1)).replace('.', ',');
const pawnText = (x: number) => (x === 1 ? '1 Bauerneinheit' : `${fmt(x)} Bauerneinheiten`);

/** Classifies the move `uci` (or verbose move) played in `fenBefore`. Returns null if illegal. */
export function moveCharacter(fenBefore: string, uci: string): MoveCharacter | null {
  const c = new Chess(fenBefore);
  const me: Color = c.turn();
  const wasInCheck = c.inCheck();
  const before = materialBalance(c, me);
  // Threat the opponent had before our move (what they could win if it were their turn).
  const oppThreatBefore = wasInCheck ? 0 : threatOf(c);

  let m: Move;
  try {
    m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
  } catch {
    return null;
  }
  const make = (kind: MoveCharacterKind, detail: string): MoveCharacter => ({ kind, label: CHARACTER_LABELS[kind], detail });

  if (c.isCheckmate()) return make('mate', 'setzt matt');
  const givesCheck = c.inCheck();
  // Our material after the opponent's best capture sequence, relative to before the move.
  const after = -qsearch(c, -BIG - 1, BIG + 1, Q);
  const net = round(after - before); // >0 material won, <0 material given
  const ourThreat = givesCheck ? 0 : round(threatOf(c));
  const immediateGain = round(materialBalance(c, me) - before); // captured value (+ promotion)

  // In check, losing material can be forced – that is not a voluntary sacrifice.
  if (net <= -1 && !wasInCheck) {
    return make('sacrifice', `gibt ${pawnText(-net)} Material${givesCheck ? ' mit Schach' : ''}`);
  }
  if (net >= 1) return make('offensive', `gewinnt ${pawnText(net)}${givesCheck ? ' mit Schach' : ''}`);
  if (m.captured && immediateGain > 0) return make('exchange', `tauscht Material ab${givesCheck ? ' mit Schach' : ''}`);
  if (givesCheck) return make('offensive', 'gibt Schach');
  if (wasInCheck) return make('defensive', m.piece === 'k' ? 'König weicht dem Schach aus' : 'pariert das Schach');
  // A parried threat counts as defensive unless the move creates a bigger threat of its own.
  const parried = oppThreatBefore >= 1 && -net < oppThreatBefore - 0.5;
  if (parried && oppThreatBefore >= ourThreat) {
    return make('defensive', `verhindert Materialverlust (${pawnText(round(oppThreatBefore))})`);
  }
  if (ourThreat >= 1) return make('offensive', `droht ${pawnText(ourThreat)} zu gewinnen`);
  if (m.isKingsideCastle() || m.isQueensideCastle()) return make('defensive', 'Rochade – bringt den König in Sicherheit');
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === (me === 'w' ? '1' : '8')) return make('positional', 'entwickelt eine Figur');
  if (m.piece === 'p') return make('positional', m.promotion ? 'wandelt um' : 'Bauernzug');
  return make('positional', 'verbessert die Stellung');
}
