import { Chess } from 'chess.js';
import { addMove, pathTo, type GameTree } from '../chess/gameTree';
import { START_FEN, checkFen, moveToUci } from '../chess/position';
import type { Color } from '../types';
import { fromPlacement } from './protocol';

const placementOf = (fen: string) => fen.split(' ')[0];
export const START_PLACEMENT = placementOf(START_FEN);

export type SyncResult =
  /** the game continues at `nodeId` (possibly in a changed tree) */
  | { kind: 'node'; tree: GameTree; nodeId: string }
  /** the pieces were set up for a new game */
  | { kind: 'newGame' }
  /** pieces in the air, or a position the game cannot reach */
  | { kind: 'none' };

/** Legal move from `fen` that leads exactly to `target`. */
function moveTo(fen: string, target: string): string | null {
  const m = new Chess(fen).moves({ verbose: true }).find((x) => placementOf(x.after) === target);
  return m ? moveToUci(m) : null;
}

/** Two moves in a row (both players moved before the board settled). */
function twoMovesTo(fen: string, target: string): [string, string] | null {
  const a = fromPlacement(placementOf(fen));
  const b = fromPlacement(target);
  const changed = new Set(a.flatMap((p, i) => (p !== b[i] ? [i] : [])));
  if (changed.size > 8) return null;
  const index = (sq: string) => (8 - Number(sq[1])) * 8 + sq.charCodeAt(0) - 97;
  for (const m of new Chess(fen).moves({ verbose: true })) {
    if (!changed.has(index(m.from))) continue;
    const second = moveTo(m.after, target);
    if (second) return [moveToUci(m), second];
  }
  return null;
}

/**
 * Works out what happened on the real board. `baseId` is the node the board last agreed with
 * (the app may meanwhile show another move), `currentId` the node shown in the app.
 */
export function syncBoard(tree: GameTree, baseId: string, currentId: string, target: string): SyncResult {
  const base = tree.nodes[baseId] ? baseId : currentId;
  const at = (id: string) => placementOf(tree.nodes[id].fen) === target;
  const node = (nodeId: string, t = tree): SyncResult => ({ kind: 'node', tree: t, nodeId });

  if (at(currentId)) return node(currentId);
  if (at(base)) return node(base);

  for (const from of new Set([base, currentId])) {
    const uci = moveTo(tree.nodes[from].fen, target);
    const r = uci && addMove(tree, from, uci);
    if (r) return node(r.nodeId, r.tree);
  }

  // Set up again after a game: new game. After only a move or two it is a takeback.
  const path = pathTo(tree, base);
  if (target === START_PLACEMENT && path.length > 2) return { kind: 'newGame' };

  // Moves taken back on the board.
  const ancestors = [tree.rootId, ...path.map((n) => n.id)].slice(0, -1).reverse();
  const back = ancestors.find(at);
  if (back) return node(back);

  // The last move was still in progress (castling rook first, piece set down one square short):
  // correct it, unless the game already continues after it.
  const last = tree.nodes[base];
  if (last.parent && !last.children.length) {
    const uci = moveTo(tree.nodes[last.parent].fen, target);
    if (uci) {
      const parent = tree.nodes[last.parent];
      const nodes = { ...tree.nodes, [parent.id]: { ...parent, children: parent.children.filter((c) => c !== last.id) } };
      delete nodes[last.id];
      const r = addMove({ ...tree, nodes }, parent.id, uci);
      if (r) return node(r.nodeId, r.tree);
    }
  }

  const two = twoMovesTo(tree.nodes[base].fen, target);
  if (two) {
    const r1 = addMove(tree, base, two[0]);
    const r2 = r1 && addMove(r1.tree, r1.nodeId, two[1]);
    if (r2) return node(r2.nodeId, r2.tree);
  }
  return { kind: 'none' };
}

/** FEN for a position taken over from the board. Castling is assumed where king and rook are at home. */
export function positionFromBoard(placement: string, turn: Color): string | null {
  const s = fromPlacement(placement);
  const castling =
    (s[60] === 'K' ? (s[63] === 'R' ? 'K' : '') + (s[56] === 'R' ? 'Q' : '') : '') + (s[4] === 'k' ? (s[7] === 'r' ? 'k' : '') + (s[0] === 'r' ? 'q' : '') : '');
  const r = checkFen(`${placement} ${turn} ${castling || '-'} - 0 1`);
  if (!r.ok) return null;
  // The side that is not to move must not be in check.
  const other = r.fen.replace(/ [wb] /, turn === 'w' ? ' b ' : ' w ');
  return new Chess(other).inCheck() ? null : r.fen;
}
