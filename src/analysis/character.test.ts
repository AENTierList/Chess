import { describe, expect, it } from 'vitest';
import { moveCharacter } from './classification/character';
import { describeEval } from './classification/verbal';
import { START_FEN } from '../chess/position';

const kind = (fen: string, uci: string) => moveCharacter(fen, uci)?.kind;

describe('move character', () => {
  it('development and pawn moves are positional', () => {
    expect(kind(START_FEN, 'g1f3')).toBe('positional');
    expect(moveCharacter(START_FEN, 'g1f3')?.detail).toBe('entwickelt eine Figur');
    expect(kind(START_FEN, 'e2e4')).toBe('positional');
  });

  it('Greek gift Bxh7+ is a sacrifice', () => {
    const GREEK = 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 4 7';
    expect(kind(GREEK, 'd3h7')).toBe('sacrifice');
  });

  it('winning a hanging piece is offensive', () => {
    // Black knight on e5 is unprotected, White's knight on f3 takes it.
    const fen = 'rnbqkb1r/pppp1ppp/8/4n3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 1';
    const c = moveCharacter(fen, 'f3e5');
    expect(c?.kind).toBe('offensive');
    expect(c?.detail).toContain('gewinnt 3');
  });

  it('a check is offensive, escaping it defensive', () => {
    expect(kind('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8')).toBe('offensive');
    expect(kind('R3k3/8/8/8/8/8/8/4K3 b - - 0 1', 'e8e7')).toBe('defensive');
  });

  it('saving an attacked piece is defensive', () => {
    // White knight on d4 is attacked by the e5 pawn and moves away.
    const fen = '4k3/8/8/4p3/3N4/8/8/4K3 w - - 0 1';
    expect(kind(fen, 'd4f3')).toBe('defensive');
  });

  it('equal recapture is an exchange, castling is defensive, mate is mate', () => {
    expect(kind('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4d5')).not.toBe('exchange'); // pawn wins a free pawn
    expect(kind('4k3/2p5/3p4/8/3Q4/8/8/3RK3 b - - 0 1', 'c7c5')).toBeDefined();
    expect(kind('r3k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')).toBe('defensive');
    expect(kind('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toBe('mate');
    expect(kind('4k3/8/2n5/3q4/4N3/8/8/3QK3 w - - 0 1', 'd1d5')).toBe('offensive');
    expect(kind('4k3/4r3/8/8/8/8/4R3/4K3 w - - 0 1', 'e2e7')).toBe('exchange');
  });

  it('rejects illegal moves', () => {
    expect(moveCharacter(START_FEN, 'e2e5')).toBeNull();
  });
});

describe('verbal evaluation', () => {
  it('names the side and uses the bottom perspective for the number', () => {
    expect(describeEval({ type: 'cp', value: 10 }, 'w')).toEqual({ score: '+0.10', verdict: 'Stellung ist ausgeglichen' });
    expect(describeEval({ type: 'cp', value: 50 }, 'b')).toEqual({ score: '-0.50', verdict: 'Leicht besser für Weiß' });
    expect(describeEval({ type: 'cp', value: -450 }, 'w').verdict).toBe('Erheblich besser für Schwarz');
    expect(describeEval({ type: 'cp', value: 900 }, 'w').verdict).toBe('Weiß steht auf Gewinn');
    expect(describeEval({ type: 'mate', value: -12 }, 'b')).toEqual({ score: 'M12', verdict: 'Schwarz setzt in 12 Zügen matt' });
    expect(describeEval({ type: 'mate', value: 1 }, 'w').verdict).toBe('Weiß setzt in 1 Zug matt');
  });
});
