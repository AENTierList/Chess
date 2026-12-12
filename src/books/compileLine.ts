import { parseGame, splitGames } from '../chess/pgn';
import { positionKey } from '../chess/position';

/** One book move: [position key, uci, san, how often the line contains it]. */
export type LineMove = [key: string, uci: string, san: string, count: number];

export interface CompiledLine {
  moves: LineMove[];
  errors: string[];
}

/** Plays through a PGN line and collects the moves of the side it is played for. */
export function compileLine(pgn: string, color: 'w' | 'b'): CompiledLine {
  const moves = new Map<string, LineMove>();
  const errors: string[] = [];
  for (const gameText of splitGames(pgn)) {
    const { tree, errors: errs } = parseGame(gameText);
    for (const e of errs) errors.push(`${e.message} nach "${e.context}"`);
    for (const node of Object.values(tree.nodes)) {
      if (node.parent === null) continue;
      const parent = tree.nodes[node.parent];
      // Only the repertoire side's moves are book moves; the opponent's moves just lead there.
      if (parent.fen.split(' ')[1] !== color) continue;
      const key = positionKey(parent.fen);
      const id = `${key}|${node.uci}`;
      const known = moves.get(id);
      if (known) known[3]++;
      else moves.set(id, [key, node.uci, node.san, 1]);
    }
  }
  return { moves: [...moves.values()], errors };
}
