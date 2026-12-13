import { describe, expect, it } from 'vitest';
import { firstHalf } from './arrows';

describe('firstHalf', () => {
  it('cuts a straight arrow in the middle', () => {
    expect(firstHalf([{ x: 0, y: 0 }, { x: 0, y: 4 }])).toEqual([{ x: 0, y: 0 }, { x: 0, y: 2 }]);
  });
  it('measures along the bend of a knight arrow', () => {
    expect(firstHalf([{ x: 0, y: 0 }, { x: 0, y: 2 }, { x: 1, y: 2 }])).toEqual([{ x: 0, y: 0 }, { x: 0, y: 1.5 }]);
    expect(firstHalf([{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 3, y: 1 }])).toEqual([{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }]);
  });
});
