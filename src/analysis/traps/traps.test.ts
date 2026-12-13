import { describe, expect, it } from 'vitest';
import { canHaveTraps, findTraps, judgeTrap, trapCandidates, trapOpacity } from './traps';
import { analyzeMoves } from '../material';
import type { EngineLine } from '../../types';

// White to move; Rg1 attacks the queen on g2, whose only safe square is h3.
const FEN = 'rnb1kb1r/pp2pppp/2p5/8/7Q/1P3N2/P1PPBPqP/R1B1K2R w KQkq - 0 10';
const cp = (value: number) => ({ type: 'cp' as const, value });
/** replies as the engine reports them: scores from the opponent's view */
const replies = (...r: [string, number][]): EngineLine[] => r.map(([m, v], i) => ({ multipv: i + 1, depth: 18, score: cp(-v), pv: [m] }));
const judge = (best: number, ...r: [string, number][]) => judgeTrap(FEN, 'h1g1', cp(best), replies(...r));

describe('trap rules', () => {
  it('accepts a playable move with exactly one good reply', () => {
    const t = judge(40, ['g2h3', 5], ['g7g5', 520])!;
    expect(t).toMatchObject({ san: 'Rg1', replySan: 'Qh3', lossCp: 35, risky: false });
    expect(t.score.value).toBe(5);
    expect(t.wrongScore.value).toBe(520);
  });

  it('rejects moves that are too weak, have two good replies or win anyway', () => {
    expect(judge(90, ['g2h3', 5], ['g7g5', 520])).toBeNull(); // 0.85 weaker than best
    expect(judge(40, ['g2h3', 5], ['g7g5', 90])).toBeNull(); // second reply is fine too
    expect(judge(200, ['g2h3', 150], ['g7g5', 520])).toBeNull(); // winning even after the best reply
    expect(judge(40, ['g2h3', 5])).toBeNull(); // only one legal reply
  });

  it('rejects traps whose only good reply is simply a capture', () => {
    expect(judge(40, ['g2g1', 5], ['g7g5', 520])).toBeNull();
    expect(judge(40, ['g2f3', 5], ['g7g5', 520])).toBeNull();
  });

  it('allows more risk when already losing', () => {
    expect(judge(-250, ['g2h3', -430], ['g7g5', -20])).toMatchObject({ risky: true, lossCp: 180 });
    expect(judge(-150, ['g2h3', -330], ['g7g5', 150])).toBeNull(); // not losing enough for that
    expect(judge(-250, ['g2h3', -430], ['g7g5', -100])).toBeNull(); // would not be back in the game
    const mated = [{ ...replies(['g2h3', 0])[0], score: { type: 'mate' as const, value: 4 } }, { ...replies(['g7g5', 50])[0], multipv: 2 }];
    expect(judgeTrap(FEN, 'h1g1', cp(-99000), mated)).toBeNull();
  });

  it('only considers quiet moves', () => {
    const c = trapCandidates(analyzeMoves('rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3'));
    expect(c).toContain('b1c3');
    expect(c).not.toContain('e4d5'); // capture
    expect(c).not.toContain('f3e5'); // capture
    expect(c).not.toContain('f1b5'); // check
  });

  it('riskier traps are fainter, but stay visible', () => {
    expect(trapOpacity(0)).toBeCloseTo(0.95);
    expect(trapOpacity(40)).toBeGreaterThan(trapOpacity(80));
    expect(trapOpacity(80)).toBeGreaterThan(trapOpacity(200));
    expect(trapOpacity(500)).toBeCloseTo(0.35);
  });

  it('stops when superseded and skips won positions', async () => {
    const facts = analyzeMoves(FEN);
    const cancelled = async () => ({ bestmove: null, lines: [], stopped: true, cancelled: true });
    expect(await findTraps({ fen: FEN, facts, best: cp(20), search: cancelled })).toBeNull();
    expect(canHaveTraps(cp(400))).toBe(false);
    expect(await findTraps({ fen: FEN, facts, best: cp(400), search: cancelled })).toEqual([]);
  });
});
