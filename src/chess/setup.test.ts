import { describe, expect, it } from 'vitest';
import { buildSetupFen, possibleCastling, setupFromFen } from './setup';
import { START_FEN } from './position';

const fenOf = (s: Parameters<typeof buildSetupFen>[0]) => {
  const r = buildSetupFen(s);
  return r.ok ? r.fen : r.error;
};

describe('position setup', () => {
  it('round-trips positions from both sides', () => {
    for (const fen of [START_FEN, '1r1q1rk1/1p1bppbp/p1np1np1/2p5/P1B1P3/2NPBN1P/1PPQ1PP1/R3R1K1 b - - 0 1'])
      for (const c of ['w', 'b'] as const) expect(fenOf(setupFromFen(fen, c))).toBe(fen);
  });

  it('drops castling rights when king or rook has moved', () => {
    const s = setupFromFen(START_FEN, 'w');
    s.cells = [...s.cells];
    s.cells[63] = null;
    expect(possibleCastling(s.cells, 'w')).toBe('Qkq');
    expect(fenOf(s)).toContain(' w Qkq ');
  });

  it('allows en passant after a highlighted double pawn step', () => {
    // Black has just played d7-d5, White pawn on e5
    const s = setupFromFen('4k3/8/8/3pP3/8/8/8/4K3 w - - 0 1', 'w');
    expect(fenOf({ ...s, lastMove: [11, 27] })).toContain(' d6 ');
    expect(fenOf(s)).toContain(' - - ');
  });

  it('explains impossible positions', () => {
    const s = setupFromFen(START_FEN, 'w');
    expect(fenOf({ ...s, cells: s.cells.map((p) => (p === 'bK' ? null : p)) })).toBe('Schwarz hat keinen König.');
    expect(fenOf({ ...setupFromFen('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1', 'w'), turn: 'w' })).toMatch(/Schwarz steht im Schach/);
    expect(buildSetupFen({ ...setupFromFen('8/8/8/3k4/8/8/8/K7 w - - 0 1', 'w'), cells: Array(64).fill(null).map((_, i) => (i === 0 ? 'wK' : i === 1 ? 'bK' : null)) }).ok).toBe(false);
  });
});
