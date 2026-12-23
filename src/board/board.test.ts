import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { addMove, createTree, pathTo } from '../chess/gameTree';
import { decodeBattery, decodeBoard, encodeBoard, fromHex, fromPlacement, toPlacement } from './protocol';
import { START_PLACEMENT, positionFromBoard, syncBoard } from './sync';

const pl = (fen: string) => fen.split(' ')[0];
const play = (...sans: string[]) => {
  let tree = createTree();
  let id = tree.rootId;
  for (const s of sans) {
    const r = addMove(tree, id, s)!;
    tree = r.tree;
    id = r.nodeId;
  }
  return { tree, id };
};
const after = (...sans: string[]) => {
  const { tree, id } = play(...sans);
  return pl(tree.nodes[id].fen);
};
const moves = (r: ReturnType<typeof syncBoard>) => (r.kind === 'node' ? pathTo(r.tree, r.nodeId).map((n) => n.san) : r.kind);

describe('Chessnut protocol', () => {
  it("decodes a report like the maker's own sample code", () => {
    // Bytes built by hand from the documentation: h8 is the low nibble of byte 2.
    const d = new Uint8Array(36);
    d.set([0x58, 0x23, 0x31, 0x85], 2); // h8 r, g8 n | f8 b, e8 k | d8 q, c8 b | b8 n, a8 r
    expect(toPlacement(decodeBoard(d)!)).toBe('rnbqkbnr/8/8/8/8/8/8/8');
  });
  it('round-trips and rejects damaged reports', () => {
    const p = 'r3k2r/pp1n1ppp/2p5/8/3P4/8/PPP2PPP/R1BQK1NR';
    expect(toPlacement(decodeBoard(encodeBoard(fromPlacement(p)))!)).toBe(p);
    expect(decodeBoard(new Uint8Array(10))).toBeNull();
    expect(decodeBoard(new Uint8Array(36).fill(0xff))).toBeNull();
  });
  it('reads the battery', () => {
    expect(decodeBattery(fromHex('2a02d000'))).toEqual({ percent: 80, charging: true });
    expect(decodeBattery(fromHex('012400'))).toBeNull();
  });
});

describe('board sync', () => {
  it('recognises every kind of move in a whole game', () => {
    const c = new Chess();
    const sans = ['e4', 'd5', 'e5', 'f5', 'exf6', 'Nc6', 'fxg7', 'Bf5', 'gxh8=N', 'Qd7', 'Nf3', 'O-O-O', 'Be2', 'e6', 'O-O'];
    let tree = createTree();
    let id = tree.rootId;
    for (const s of sans) {
      c.move(s);
      const r = syncBoard(tree, id, id, pl(c.fen()));
      if (r.kind !== 'node') throw new Error(s);
      ({ tree, nodeId: id } = r);
    }
    expect(pathTo(tree, id).map((n) => n.san)).toEqual(sans);
    expect(tree.nodes[id].fen).toBe(c.fen());
  });
  it('ignores pieces in the air', () => {
    const { tree, id } = play('e4');
    expect(syncBoard(tree, id, id, 'rnbqkbnr/ppp1pppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR').kind).toBe('none');
  });
  it('corrects castling that starts with the rook', () => {
    const line = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];
    const { tree, id } = play(...line);
    const rook = syncBoard(tree, id, id, after(...line, 'Rf1'));
    expect(moves(rook)).toEqual([...line, 'Rf1']);
    if (rook.kind !== 'node') throw new Error();
    const r = syncBoard(rook.tree, rook.nodeId, rook.nodeId, after(...line, 'O-O'));
    expect(moves(r)).toEqual([...line, 'O-O']);
    if (r.kind === 'node') expect(r.tree.nodes[id].children).toHaveLength(1);
  });
  it('follows takebacks and two quick moves', () => {
    const { tree, id } = play('e4', 'e5', 'Nf3');
    expect(moves(syncBoard(tree, id, id, after('e4')))).toEqual(['e4']);
    expect(moves(syncBoard(tree, id, id, after('e4', 'e5', 'Nf3', 'Nc6', 'Bb5')))).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
  });
  it('keeps following the board while the app shows an earlier move', () => {
    const { tree, id } = play('e4', 'e5', 'Nf3');
    expect(moves(syncBoard(tree, id, tree.rootId, after('e4', 'e5', 'Nf3', 'Nc6')))).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });
  it('starts a new game when the pieces are set up again', () => {
    const { tree, id } = play('e4', 'e5', 'Nf3');
    expect(syncBoard(tree, id, id, START_PLACEMENT).kind).toBe('newGame');
    const one = play('e4');
    expect(moves(syncBoard(one.tree, one.id, one.id, START_PLACEMENT))).toEqual([]);
  });
  it('takes over a position from the board', () => {
    expect(positionFromBoard('r3k2r/8/8/8/8/8/8/4K2R', 'w')).toBe('r3k2r/8/8/8/8/8/8/4K2R w Kkq - 0 1');
    expect(positionFromBoard('4k3/8/8/8/8/8/8/8', 'w')).toBeNull();
    expect(positionFromBoard('4k3/8/8/8/8/8/8/K3R3', 'w')).toBeNull(); // black already in check
  });
});
