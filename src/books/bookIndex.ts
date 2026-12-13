import { positionKey } from '../chess/position';
import type { BookMoveInfo } from '../types';
import { compileLine, type CompiledLine } from './compileLine';
import precompiled from './compiled.json';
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

// Playing through the large default repertoires takes seconds, so they are compiled at build
// time (scripts/build-books.mjs, same order as DEFAULT_BOOKS). Everything else, such as lines
// added by the user, is compiled here once per text.
const cache = new Map<string, CompiledLine>();
DEFAULT_BOOKS.flatMap((b) => b.lines).forEach((l, i) => {
  cache.set(l.pgn, (precompiled as unknown as CompiledLine[])[i]);
});

function compiledLine(line: BookLine): CompiledLine {
  let c = cache.get(line.pgn);
  if (!c) cache.set(line.pgn, (c = compileLine(line.pgn)));
  return c;
}

/**
 * By default only the moves of the side a line is played for are book moves; the opponent's
 * moves just lead there. With `bothSides` (co-analysis) the opponent's moves count as well.
 */
export function compileBook(book: Book, bothSides = false): CompiledBook {
  const positions = new Map<string, Map<string, CompiledEntry>>();
  const errors: CompiledBook['errors'] = [];
  for (const line of book.lines) {
    const c = compiledLine(line);
    for (const message of c.errors) errors.push({ line: line.name, message });
    for (const [key, uci, san, count] of c.moves) {
      if (!bothSides && key.split(' ')[1] !== line.color) continue;
      let moves = positions.get(key);
      if (!moves) positions.set(key, (moves = new Map()));
      let entry = moves.get(uci);
      if (!entry) moves.set(uci, (entry = { uci, san, count: 0, lines: new Set() }));
      entry.count += count;
      entry.lines.add(line.name);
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
