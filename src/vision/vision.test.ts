import { describe, expect, it } from 'vitest';
import { GRID, recognize, type Pixels } from './recognize';
import { SHAPES } from './shapes';

// Draws a synthetic phone screenshot: dark surroundings, wood-coloured board, grey/white pieces.
function draw(rows: string[], opts: { last?: number[]; w?: number; h?: number; x?: number; y?: number; size?: number } = {}): Pixels {
  const { last = [], w = 390, h = 844, x = 0, y = 248, size = 390 } = opts;
  const data = new Uint8ClampedArray(w * h * 4);
  const cell = size / 8;
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      let c = [38, 36, 33];
      const bx = (px - x) / cell, by = (py - y) / cell;
      if (bx >= 0 && by >= 0 && bx < 8 && by < 8) {
        const f = Math.floor(bx), r = Math.floor(by);
        const light = (f + r) % 2 === 0;
        const grain = ((px * 7 + py * 3) % 13) - 6;
        c = (last.includes(r * 8 + f) ? (light ? [200, 152, 66] : [167, 119, 46]) : light ? [194, 161, 102] : [125, 86, 50]).map((v) => v + grain);
        const p = rows[r][f];
        if (p !== '.') {
          const a = parseInt(SHAPES[p.toUpperCase()][Math.floor((by - r) * GRID) * GRID + Math.floor((bx - f) * GRID)], 16) / 15;
          const ink = p === p.toUpperCase() ? 245 : 85;
          if (a > 0.5) c = [ink, ink, ink];
        }
      }
      data.set([...c, 255], (py * w + px) * 4);
    }
  return { data, width: w, height: h };
}

const MIDGAME = ['.r.q.rk.', '.p.bppbp', 'p.np.np.', '..p.....', 'P.B.P...', '..NPBN.P', '.PPQ.PP.', 'R...R.K.'];
const read = (r: ReturnType<typeof recognize>) =>
  Array.from({ length: 8 }, (_, y) => r!.cells.slice(y * 8, y * 8 + 8).map(({ piece }) => (piece ? (piece[0] === 'w' ? piece[1] : piece[1].toLowerCase()) : '.')).join(''));

describe('screenshot recognition', () => {
  it('reads all pieces, the last move and the orientation', () => {
    const r = recognize(draw(MIDGAME, { last: [51, 59] }));
    expect(read(r)).toEqual(MIDGAME);
    expect(r!.highlighted).toEqual([51, 59]);
    expect(r!.lastMover).toBe('w');
    expect(r!.bottomGuess).toBe('w');
  });

  it('finds a smaller board anywhere in the image, with Black at the bottom', () => {
    const rows = [...MIDGAME].reverse().map((s) => [...s].reverse().join(''));
    const r = recognize(draw(rows, { w: 800, h: 500, x: 63, y: 41, size: 416 }));
    expect(read(r)).toEqual(rows);
    expect(r!.bottomGuess).toBe('b');
    expect(r!.lastMover).toBeNull();
  });

  it('rejects images without a board', () => {
    expect(recognize({ data: new Uint8ClampedArray(300 * 300 * 4).fill(200), width: 300, height: 300 })).toBeNull();
  });
});
