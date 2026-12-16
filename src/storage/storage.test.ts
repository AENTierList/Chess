import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { loadBooks, loadSession, saveSession, saveGame, listGames, saveBook, getCachedSacrifice, putCachedSacrifice } from './repos';
import { idbPut } from './db';
import { createTree, addMove } from '../chess/gameTree';
import { compileBook, lookupBooks } from '../books/bookIndex';
import { Chess } from 'chess.js';
import { sanitizeSettings, DEFAULT_SETTINGS } from '../settings/settings';
import type { SacrificeResult } from '../types';

describe('IndexedDB persistence', () => {
  it('saves and restores the session (reload)', async () => {
    let tree = createTree();
    const r = addMove(tree, tree.rootId, 'e4')!;
    tree = r.tree;
    await saveSession({ tree, currentId: r.nodeId, orientation: 'b', gameId: 'g1', hintsUsed: 2 });
    const s = await loadSession();
    expect(s?.currentId).toBe(r.nodeId);
    expect(s?.tree.nodes[r.nodeId].san).toBe('e4');
    expect(s?.hintsUsed).toBe(2);
    expect(s?.orientation).toBe('b');
  });

  it('stores saved games with hint usage', async () => {
    await saveGame({ id: 'a', name: 'Test', tree: createTree(), hintsUsed: 3, updatedAt: 1 });
    await saveGame({ id: 'b', name: 'Neuer', tree: createTree(), hintsUsed: 0, updatedAt: 2 });
    const games = await listGames();
    expect(games.map((g) => g.id)).toEqual(['b', 'a']);
    expect(games[1].hintsUsed).toBe(3);
  });

  it('seeds the default books once and keeps user changes', async () => {
    const books = await loadBooks();
    expect(books.map((b) => b.id)).toEqual(['main', 'gambit', 'trap']);
    const trap = books.find((b) => b.id === 'trap')!;
    await saveBook({ ...trap, lines: trap.lines.slice(1) });
    const again = await loadBooks();
    expect(again.find((b) => b.id === 'trap')!.lines.length).toBe(trap.lines.length - 1);
  });

  it('updates an existing Main Book once and keeps own lines and weights', async () => {
    const main = (await loadBooks()).find((b) => b.id === 'main')!;
    const line = (id: string, name: string, source: 'default' | 'user') => ({ id, name, color: 'w' as const, pgn: '1. e4 e5 2. Nc3', source });
    await saveBook({ ...main, weights: { k: 7 }, lines: [line('main-1', 'Vienna', 'default'), line('lx', 'Meine', 'user')] });
    await idbPut('meta', undefined, 'mainBookVersion');
    const updated = (await loadBooks()).find((b) => b.id === 'main')!;
    expect(updated.lines.map((l) => l.name)).toEqual(['Hammer Repertoire', 'Hyperaccelerated Dragon', 'Nimzo-Indian', 'Semi-Slav', 'Meine']);
    expect(updated.weights).toEqual({ k: 7 });
    // Later changes by the user are not overwritten again.
    await saveBook({ ...updated, lines: updated.lines.slice(1, 4) });
    expect((await loadBooks()).find((b) => b.id === 'main')!.lines).toHaveLength(3);
    await saveBook(main);
  });

  it('adds new default trap lines to a stored Trap Book once', async () => {
    const trap = (await loadBooks()).find((b) => b.id === 'trap')!;
    const mine = { id: 'tx', name: 'Meine Falle', color: 'w' as const, pgn: '1. e4 e5', source: 'user' as const };
    const before = [...trap.lines.filter((l) => l.name !== 'Lolli Gambit'), mine];
    await saveBook({ ...trap, lines: before });
    await idbPut('meta', undefined, 'trapBookVersion');
    const updated = (await loadBooks()).find((b) => b.id === 'trap')!;
    expect(updated.lines.map((l) => l.name)).toEqual([...before.map((l) => l.name), 'Lolli Gambit']);
    // Deleting it afterwards sticks.
    await saveBook({ ...updated, lines: before });
    expect((await loadBooks()).find((b) => b.id === 'trap')!.lines).toHaveLength(before.length);
    await saveBook(trap);
  });

  it('caches sacrifice analyses', async () => {
    const r = { uci: 'd3h7', classification: 'sound' } as SacrificeResult;
    await putCachedSacrifice('k', r);
    expect((await getCachedSacrifice('k'))?.uci).toBe('d3h7');
  });
});

describe('opening books', () => {
  it('recognises book moves via transpositions', async () => {
    const books = await loadBooks();
    const compiled = books.map((b) => compileBook(b));
    // Nimzo-Indian main line reached through a different move order: 1.c4 e6 2.d4 Nf6 3.Nc3
    const c = new Chess();
    ['c4', 'e6', 'd4', 'Nf6', 'Nc3'].forEach((m) => c.move(m));
    const moves = lookupBooks(compiled, books, c.fen());
    expect(moves.map((m) => m.san)).toContain('Bb4');
    expect(moves[0].books.some((b) => b.lines.includes('Nimzo-Indian'))).toBe(true);
  });

  it('applies manual weights (0 hides a move)', async () => {
    const books = await loadBooks();
    const c = new Chess();
    const key = c.fen().split(' ').slice(0, 4).join(' ');
    const main = books.find((b) => b.id === 'main')!;
    const weighted = books.map((b) => (b.id === 'main' ? { ...main, weights: { [`${key}|e2e4`]: 0 } } : b)).filter((b) => b.id === 'main');
    const moves = lookupBooks(weighted.map((b) => compileBook(b)), weighted, c.fen());
    expect(moves.some((m) => m.uci === 'e2e4')).toBe(false);
    const unweighted = [main];
    expect(lookupBooks(unweighted.map((b) => compileBook(b)), unweighted, c.fen()).some((m) => m.uci === 'e2e4')).toBe(true);
  });

  it('only offers book moves for the side the opening is played for', async () => {
    const main = (await loadBooks()).filter((b) => b.id === 'main');
    const compiled = main.map((b) => compileBook(b));
    const at = (...moves: string[]) => {
      const c = new Chess();
      moves.forEach((m) => c.move(m));
      return lookupBooks(compiled, main, c.fen()).map((m) => m.uci);
    };
    // Start position, White to move: the Hammer Repertoire (White) gives 1.e4 only;
    // Nimzo-Indian and Semi-Slav are Black repertoires, so 1.d4 is not offered.
    expect(at()).toEqual(['e2e4']);
    // After 1.e4 Black is to move: the Hyperaccelerated Dragon (Black) offers 1...c5, while
    // 1...e5 only appears in the White Hammer Repertoire and is therefore not a book move.
    expect(at('e4')).toContain('c7c5');
    expect(at('e4')).not.toContain('e7e5');
    // After 1.e4 e5 White is to move again: 2.Nf3, and no longer the Vienna's 2.Nc3.
    expect(at('e4', 'e5')).toEqual(['g1f3']);
    expect(at('e4', 'c5', 'Nf3')).toEqual(['g7g6', 'b8c6']);
    expect(at('d4').sort()).toEqual(['d7d5', 'g8f6']);
  });
});

describe('opening books for both sides (co-analysis)', () => {
  it("adds the opponent's moves without changing the normal lookup", async () => {
    const main = (await loadBooks()).filter((b) => b.id === 'main');
    const at = (both: boolean, ...moves: string[]) => {
      const c = new Chess();
      moves.forEach((m) => c.move(m));
      return lookupBooks(main.map((b) => compileBook(b, both)), main, c.fen()).map((m) => m.san);
    };
    expect(at(false)).toEqual(['e4']);
    expect(at(true)).toEqual(expect.arrayContaining(['e4', 'd4'])); // 1.d4 from the Black repertoires
    expect(at(false, 'e4')).toEqual(['c5']);
    expect(at(true, 'e4')).toEqual(expect.arrayContaining(['c5', 'e5', 'c6', 'e6', 'd6']));
  });
});

describe('settings', () => {
  it('clamps invalid values and keeps defaults', () => {
    const s = sanitizeSettings({ multipv: 99, hashMb: -5, arrowPriority: ['tactical'] as any, arrowPriorityRev: 2, engineFlavor: 'x' as any });
    expect(s.multipv).toBe(10);
    expect(s.hashMb).toBe(1);
    expect(s.engineFlavor).toBe('auto');
    expect(s.arrowPriority[0]).toBe('trap'); // the old "tactical" became "trap"
    expect(s.arrowPriority).toHaveLength(DEFAULT_SETTINGS.arrowPriority.length);
    expect(DEFAULT_SETTINGS.multipv).toBe(5);
  });

  it('migrates a priority list saved under the old default (best before book)', () => {
    const old = sanitizeSettings({ arrowPriority: ['brilliant', 'sacrifice', 'best', 'tactical', 'book', 'candidate'] as any });
    expect(old.arrowPriority.indexOf('book')).toBeLessThan(old.arrowPriority.indexOf('best'));
    expect(old.arrowPriorityRev).toBe(2);
  });
});
