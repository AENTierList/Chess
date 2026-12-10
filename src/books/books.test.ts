import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOKS } from './defaultBooks';
import { parseGame } from '../chess/pgn';

describe('default opening books', () => {
  for (const book of DEFAULT_BOOKS) {
    for (const line of book.lines) {
      it(`${book.name} / ${line.name} parses without illegal moves`, () => {
        const g = parseGame(line.pgn);
        expect(g.errors).toEqual([]);
        expect(Object.keys(g.tree.nodes).length).toBeGreaterThan(1);
      });
    }
  }
});
