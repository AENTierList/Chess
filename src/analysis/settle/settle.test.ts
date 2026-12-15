import { describe, expect, it } from 'vitest';
import { isSettled, SETTLE_RULES } from './settle';

const run = (from: number, to: number, move = 'e2e4', cp = (d: number) => 30 + (d % 2)) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ depth: from + i, move, cp: cp(from + i) }));

describe('settle rule', () => {
  it('keeps searching below the minimum depth', () => {
    expect(isSettled(run(1, 25), 10_000)).toBe(false);
  });
  it('stops once move and evaluation are stable', () => {
    expect(isSettled(run(1, 26), 10_000)).toBe(true);
  });
  it('keeps searching while the best move still changes', () => {
    const h = [...run(1, 24), ...run(25, 26, 'd2d4')];
    expect(isSettled(h, 10_000)).toBe(false);
  });
  it('keeps searching while the evaluation still swings', () => {
    expect(isSettled(run(1, 28, 'e2e4', (d) => d * 10), 10_000)).toBe(false);
  });
  it('always stops at the time limit', () => {
    expect(isSettled(run(1, 12), SETTLE_RULES.maxMs)).toBe(true);
  });
});
