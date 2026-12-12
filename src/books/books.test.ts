import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOKS } from './defaultBooks';
import { parseGame } from '../chess/pgn';
import { compileLine } from './compileLine';
import precompiled from './compiled.json';

describe('default opening books', () => {
  it('has the four repertoires in the Main Book', () => {
    expect(DEFAULT_BOOKS[0].lines.map((l) => `${l.name} ${l.color}`)).toEqual(['Hammer Repertoire w', 'Hyperaccelerated Dragon b', 'Nimzo-Indian b', 'Semi-Slav b']);
  });

  it('precompiled lines match the PGN', () => {
    expect(JSON.parse(JSON.stringify(DEFAULT_BOOKS.flatMap((b) => b.lines).map((l) => compileLine(l.pgn, l.color))))).toEqual(precompiled);
  }, 60000);

  for (const book of DEFAULT_BOOKS) {
    for (const line of book.lines) {
      it(`${book.name} / ${line.name} parses without illegal moves`, () => {
        const g = parseGame(line.pgn);
        expect(g.errors).toEqual([]);
        expect(Object.keys(g.tree.nodes).length).toBeGreaterThan(1);
      }, 60000);
    }
  }
});
