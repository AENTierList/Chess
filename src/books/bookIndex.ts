import { parseGame, splitGames } from '../chess/pgn';
import { positionKey } from '../chess/position';
import type { BookMoveInfo } from '../types';
import { DEFAULT_BOOKS } from './defaultBooks';

/**
 * Opening books are stored as PGN lines (with variations). For lookups they are compiled
 * into a map positionKey -> moves. Using the position key (not the move sequence) means
 * transpositions are recognised automatically.
 */

export interface BookLine {
  id: string;
  name: string;
  color: 'w' | 'b';
  pgn: string;
  source: 'default' | 'user';
}

export interface Book {
  id: string;
  name: string;
  builtin: boolean;
  lines: BookLine[];
  /** manual weights, key `${positionKey}|${uci}` */
  weights: Record<string, number>;
}

export interface CompiledEntry {
  uci: string;
  san: string;
  /** number of book lines through this edge */
  count: number;
  lines: Set<string>;
}

export interface CompiledBook {
  id: string;
  name: string;
  positions: Map<string, Map<string, CompiledEntry>>;
  errors: { line: string; message: string }[];
}

export function compileBook(book: Book): CompiledBook {
  const positions = new Map<string, Map<string, CompiledEntry>>();
  const errors: CompiledBook['errors'] = [];
  for (const line of book.lines) {
    for (const gameText of splitGames(line.pgn)) {
      const { tree, errors: errs } = parseGame(gameText);
      for (const e of errs) errors.push({ line: line.name, message: `${e.message} nach "${e.context}"` });
      for (const node of Object.values(tree.nodes)) {
        if (node.parent === null) continue;
        const parent = tree.nodes[node.parent];
        // Only the repertoire side's moves are book moves; the opponent's moves just lead there.
        if (parent.fen.split(' ')[1] !== line.color) continue;
        const key = positionKey(parent.fen);
        let moves = positions.get(key);
        if (!moves) positions.set(key, (moves = new Map()));
        let entry = moves.get(node.uci);
        if (!entry) moves.set(node.uci, (entry = { uci: node.uci, san: node.san, count: 0, lines: new Set() }));
        entry.count++;
        entry.lines.add(line.name);
      }
    }
  }
  return { id: book.id, name: book.name, positions, errors };
}

export function weightKey(fen: string, uci: string) {
  return `${positionKey(fen)}|${uci}`;
}

/** Book moves for a position across all enabled books, sorted by weight. */
export function lookupBooks(compiled: CompiledBook[], books: Book[], fen: string): BookMoveInfo[] {
  const key = positionKey(fen);
  const merged = new Map<string, BookMoveInfo>();
  for (const cb of compiled) {
    const moves = cb.positions.get(key);
    if (!moves) continue;
    const book = books.find((b) => b.id === cb.id);
    for (const e of moves.values()) {
      const manual = book?.weights[`${key}|${e.uci}`];
      const w = manual ?? e.count;
      let info = merged.get(e.uci);
      if (!info) merged.set(e.uci, (info = { uci: e.uci, san: e.san, weight: 0, books: [] }));
      info.weight += w;
      info.books.push({ bookId: cb.id, bookName: cb.name, lines: [...e.lines] });
    }
  }
  return [...merged.values()].filter((m) => m.weight > 0).sort((a, b) => b.weight - a.weight);
}

let idc = 0;
export const newLineId = () => `l${Date.now().toString(36)}${(idc++).toString(36)}`;

export function defaultBooks(): Book[] {
  return DEFAULT_BOOKS.map((b) => ({
    id: b.id,
    name: b.name,
    builtin: true,
    weights: {},
    lines: b.lines.map((l, i) => ({ id: `${b.id}-${i}`, name: l.name, color: l.color, pgn: l.pgn, source: 'default' as const })),
  }));
}
