import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { addMove, createTree, deleteNode, mainLineFrom, pathTo, promoteNode } from './gameTree';
import { parseGame, parsePgn, toPgn } from './pgn';
import { START_FEN, checkFen, positionKey, uciLineToSan, formatSanLine, squareToXY, xyToSquare } from './position';

describe('legal moves and special rules', () => {
  it('generates 20 legal moves from the start position', () => {
    expect(new Chess().moves().length).toBe(20);
  });

  it('supports castling on both sides', () => {
    const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
    let t = createTree(fen);
    const ks = addMove(t, t.rootId, 'e1g1');
    expect(ks?.tree.nodes[ks.nodeId].san).toBe('O-O');
    const qs = addMove(t, t.rootId, 'O-O-O');
    expect(qs?.tree.nodes[qs.nodeId].fen.split(' ')[0]).toBe('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/2KR3R');
    t = qs!.tree;
    expect(t.nodes[qs!.nodeId].fen.split(' ')[2]).toBe('kq');
  });

  it('rejects castling through check', () => {
    const t = createTree('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1');
    expect(addMove(t, t.rootId, 'e1g1')).toBeNull();
  });

  it('supports en passant', () => {
    let t = createTree();
    let cur = t.rootId;
    for (const m of ['e2e4', 'a7a6', 'e4e5', 'd7d5']) {
      const r = addMove(t, cur, m)!;
      t = r.tree;
      cur = r.nodeId;
    }
    expect(t.nodes[cur].fen.split(' ')[3]).toBe('d6');
    const ep = addMove(t, cur, 'e5d6')!;
    expect(ep.tree.nodes[ep.nodeId].san).toBe('exd6');
    expect(ep.tree.nodes[ep.nodeId].fen.split(' ')[0]).toBe('rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR');
    expect(pathTo(ep.tree, ep.nodeId).map((n) => n.san)).toEqual(['e4', 'a6', 'e5', 'd5', 'exd6']);
  });

  it('supports promotion including underpromotion', () => {
    const t = createTree('8/P6k/8/8/8/8/8/K7 w - - 0 1');
    expect(addMove(t, t.rootId, 'a7a8n')!.tree.nodes).toBeTruthy();
    const r = addMove(t, t.rootId, 'a7a8q')!;
    expect(r.tree.nodes[r.nodeId].san).toBe('a8=Q');
  });

  it('does not create duplicate variations and supports promote/delete', () => {
    let t = createTree();
    const a = addMove(t, t.rootId, 'e4')!;
    t = a.tree;
    const b = addMove(t, t.rootId, 'd4')!;
    t = b.tree;
    expect(addMove(t, t.rootId, 'e2e4')!.nodeId).toBe(a.nodeId);
    expect(t.nodes[t.rootId].children).toEqual([a.nodeId, b.nodeId]);
    t = promoteNode(t, b.nodeId);
    expect(t.nodes[t.rootId].children[0]).toBe(b.nodeId);
    t = deleteNode(t, a.nodeId);
    expect(t.nodes[a.nodeId]).toBeUndefined();
  });
});

describe('FEN', () => {
  it('validates and normalizes FEN', () => {
    expect(checkFen(START_FEN).ok).toBe(true);
    const r = checkFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
    expect(r.ok && r.fen.endsWith('0 1')).toBe(true);
    expect(checkFen('not a fen').ok).toBe(false);
    expect(checkFen('8/8/8/8/8/8/8/8 w - - 0 1').ok).toBe(false);
  });

  it('produces identical keys for transpositions', () => {
    const a = new Chess();
    ['Nf3', 'Nf6', 'd4', 'd5'].forEach((m) => a.move(m));
    const b = new Chess();
    ['d4', 'd5', 'Nf3', 'Nf6'].forEach((m) => b.move(m));
    expect(positionKey(a.fen())).toBe(positionKey(b.fen()));
  });

  it('converts UCI lines to SAN with numbering', () => {
    const sans = uciLineToSan(START_FEN, ['e2e4', 'e7e5', 'g1f3']);
    expect(formatSanLine(START_FEN, sans)).toBe('1. e4 e5 2. Nf3');
    const fenB = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(formatSanLine(fenB, ['e5', 'Nf3'])).toBe('1... e5 2. Nf3');
  });

  it('maps squares and coordinates in both orientations', () => {
    expect(squareToXY('a1', 'w')).toEqual({ x: 0, y: 7 });
    expect(squareToXY('a1', 'b')).toEqual({ x: 7, y: 0 });
    expect(xyToSquare(4, 4, 'w')).toBe('e4');
    expect(xyToSquare(3, 3, 'b')).toBe('e4');
  });
});

describe('PGN', () => {
  it('imports a game with headers, comments, NAGs and variations', () => {
    const pgn = `[Event "Test"]
[White "A"]
[Black "B"]
[Result "1-0"]

1. e4 {Königsbauer} e5 (1... c5 2. Nf3 (2. c3 d5) d6) 2. Nf3!? $1 Nc6 3. Bb5 a6 1-0`;
    const [g] = parsePgn(pgn);
    expect(g.errors).toEqual([]);
    expect(g.tree.headers.White).toBe('A');
    const main = mainLineFrom(g.tree, g.tree.rootId).map((n) => n.san);
    expect(main).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    const e4 = g.tree.nodes[g.tree.nodes[g.tree.rootId].children[0]];
    expect(e4.comment).toBe('Königsbauer');
    expect(e4.children.map((id) => g.tree.nodes[id].san)).toEqual(['e5', 'c5']);
  });

  it('round-trips PGN export with variations', () => {
    const src = '1. e4 e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 Nc6 *';
    const a = parseGame(src);
    const out = toPgn(a.tree);
    const b = parseGame(out);
    expect(b.errors).toEqual([]);
    expect(Object.keys(b.tree.nodes).length).toBe(Object.keys(a.tree.nodes).length);
    expect(out).toContain('(1... c5 2. Nf3 (2. c3 d5) 2... d6)');
  });

  it('imports PGN with a FEN header', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const g = parseGame(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. O-O O-O-O *`);
    expect(g.errors).toEqual([]);
    expect(toPgn(g.tree)).toContain(`[FEN "${fen}"]`);
  });

  it('reports illegal moves', () => {
    const g = parseGame('1. e4 e5 2. Ke3 Nc6 *');
    expect(g.errors.length).toBe(1);
    expect(mainLineFrom(g.tree, g.tree.rootId).length).toBe(2);
  });

  it('splits multi-game files', () => {
    expect(parsePgn('[Event "a"]\n\n1. e4 *\n\n[Event "b"]\n\n1. d4 *').length).toBe(2);
  });
});

describe('board colours', () => {
  it('a1 and h8 are dark, h1 and a8 are light', async () => {
    const { isLightSquare } = await import('./position');
    expect(isLightSquare('a1')).toBe(false);
    expect(isLightSquare('h8')).toBe(false);
    expect(isLightSquare('h1')).toBe(true);
    expect(isLightSquare('a8')).toBe(true);
    expect(isLightSquare('d1')).toBe(true); // white queen on her own colour
    expect(isLightSquare('d8')).toBe(false); // black queen on her own colour
  });
});
