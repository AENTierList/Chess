import { describe, expect, it } from 'vitest';
import { capturedPieces } from './captured';

describe('captured pieces', () => {
  it('is empty in the starting position', () => {
    expect(capturedPieces('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toEqual({ taken: { w: [], b: [] }, diff: 0 });
  });
  it('lists what each side took and the material difference', () => {
    // White took a knight and a pawn, Black took a bishop.
    const r = capturedPieces('r1bqkbnr/ppp1pppp/8/8/8/8/PPPPPPPP/RN1QKBNR w KQkq - 0 5');
    expect(r.taken.w).toEqual(['p', 'n']);
    expect(r.taken.b).toEqual(['b']);
    expect(r.diff).toBe(1);
  });
  it('does not count a promoted pawn as captured', () => {
    const r = capturedPieces('QQ2k3/8/8/8/8/8/PPPPPPP1/4K3 w - - 0 40');
    expect(r.taken.b.filter((t) => t === 'p')).toEqual([]); // 7 pawns + 1 extra queen = no pawn lost
  });
});
