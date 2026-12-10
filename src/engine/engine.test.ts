import { describe, expect, it } from 'vitest';
import { EngineController, type EngineTransport } from './EngineController';
import { formatScore, parseBestMove, parseInfo, scoreToCp, toWhite, whiteShare } from './uci';

describe('UCI parsing', () => {
  it('parses MultiPV info lines', () => {
    const l = parseInfo('info depth 22 seldepth 30 multipv 3 score cp -35 nodes 123456 nps 900000 hashfull 10 tbhits 0 time 137 pv e7e5 g1f3 b8c6');
    expect(l).toEqual({ depth: 22, seldepth: 30, multipv: 3, score: { type: 'cp', value: -35 }, nodes: 123456, nps: 900000, time: 137, pv: ['e7e5', 'g1f3', 'b8c6'] });
  });

  it('parses mate scores and bounds', () => {
    expect(parseInfo('info depth 10 multipv 1 score mate -2 nodes 1 pv a1a2')?.score).toEqual({ type: 'mate', value: -2 });
    expect(parseInfo('info depth 10 multipv 1 score cp 15 lowerbound nodes 1 pv a1a2')?.bound).toBe('lower');
  });

  it('ignores info lines without pv or with strings', () => {
    expect(parseInfo('info depth 5 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfo('info string NNUE evaluation using nn-1a298aa575a0.nnue')).toBeNull();
  });

  it('parses bestmove', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toEqual({ bestmove: 'e2e4', ponder: 'e7e5' });
    expect(parseBestMove('bestmove (none)')).toEqual({ bestmove: null, ponder: undefined });
  });

  it('converts to White perspective and formats', () => {
    expect(formatScore(toWhite({ type: 'cp', value: 45 }, 'w'))).toBe('+0.45');
    expect(formatScore(toWhite({ type: 'cp', value: 120 }, 'b'))).toBe('-1.20');
    expect(formatScore(toWhite({ type: 'cp', value: 0 }, 'b'))).toBe('0.00');
    expect(formatScore(toWhite({ type: 'mate', value: 3 }, 'w'))).toBe('M3');
    expect(formatScore(toWhite({ type: 'mate', value: 2 }, 'b'))).toBe('-M2');
    expect(whiteShare({ type: 'cp', value: 0 })).toBeCloseTo(0.5);
    expect(whiteShare({ type: 'cp', value: 300 })).toBeGreaterThan(0.7);
    expect(whiteShare({ type: 'mate', value: -1 })).toBe(0);
  });

  it('orders mate scores above any centipawn score', () => {
    expect(scoreToCp({ type: 'mate', value: 5 })).toBeGreaterThan(scoreToCp({ type: 'cp', value: 5000 }));
    expect(scoreToCp({ type: 'mate', value: 2 })).toBeGreaterThan(scoreToCp({ type: 'mate', value: 5 }));
    expect(scoreToCp({ type: 'mate', value: -2 })).toBeLessThan(scoreToCp({ type: 'cp', value: -5000 }));
  });
});

/** Scriptable fake engine: records commands, lets the test emit lines. */
function fakeEngine() {
  const sent: string[] = [];
  let emit: (l: string) => void = () => {};
  const t: EngineTransport = {
    post: (c) => {
      sent.push(c);
      if (c === 'uci') queueMicrotask(() => ['id name Stockfish 19', 'option name MultiPV type spin default 1 min 1 max 256', 'option name Threads type spin default 1 min 1 max 1024', 'option name Hash type spin default 16 min 1 max 33554432', 'uciok'].forEach((l) => emit(l)));
      if (c === 'isready') queueMicrotask(() => emit('readyok'));
    },
    onLine: (cb) => (emit = cb),
    onError: () => {},
    terminate: () => sent.push('<terminated>'),
  };
  return { t, sent, emit: (l: string) => emit(l) };
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('EngineController', () => {
  it('performs the uci / isready handshake and reads options', async () => {
    const f = fakeEngine();
    const c = new EngineController(f.t);
    const id = await c.init(1000);
    expect(id.name).toBe('Stockfish 19');
    expect(id.options.MultiPV.max).toBe(256);
    expect(f.sent.slice(0, 2)).toEqual(['uci', 'isready']);
    await c.setOptions({ Threads: 2, Hash: 64, Unknown: 1 });
    expect(f.sent).toContain('setoption name Threads value 2');
    expect(f.sent).toContain('setoption name Hash value 64');
    expect(f.sent.some((s) => s.includes('Unknown'))).toBe(false);
  });

  it('runs MultiPV searches and collects all lines', async () => {
    const f = fakeEngine();
    const c = new EngineController(f.t);
    await c.init(1000);
    const p = c.search({ fen: START, multipv: 3, depth: 10 });
    expect(f.sent).toContain('setoption name MultiPV value 3');
    expect(f.sent).toContain(`position fen ${START}`);
    expect(f.sent[f.sent.length - 1]).toBe('go depth 10');
    f.emit('info depth 10 multipv 1 score cp 30 nodes 1 pv e2e4 e7e5');
    f.emit('info depth 10 multipv 2 score cp 25 nodes 1 pv d2d4');
    f.emit('info depth 10 multipv 3 score cp 20 nodes 1 pv g1f3');
    f.emit('bestmove e2e4');
    const r = await p;
    expect(r.lines.map((l) => l.pv[0])).toEqual(['e2e4', 'd2d4', 'g1f3']);
    expect(r.cancelled).toBe(false);
  });

  it('stops a running search on position change and never mixes results', async () => {
    const f = fakeEngine();
    const c = new EngineController(f.t);
    await c.init(1000);
    const seen: string[] = [];
    const first = c.search({ fen: START, multipv: 1, infinite: true }, (_l, latest) => seen.push(`A:${latest.pv[0]}`));
    f.emit('info depth 5 multipv 1 score cp 30 nodes 1 pv e2e4');
    const second = c.search({ fen: E4, multipv: 1, infinite: true }, (_l, latest) => seen.push(`B:${latest.pv[0]}`));
    expect(f.sent[f.sent.length - 1]).toBe('stop');
    // late output of the old search arrives before its bestmove – must be ignored
    f.emit('info depth 6 multipv 1 score cp 31 nodes 1 pv d2d4');
    f.emit('bestmove e2e4');
    const r1 = await first;
    expect(r1.cancelled).toBe(true);
    expect(f.sent).toContain(`position fen ${E4}`);
    f.emit('info depth 5 multipv 1 score cp -30 nodes 1 pv e7e5');
    expect(seen).toEqual(['A:e2e4', 'B:e7e5']);
    const stopped = c.stop();
    expect(f.sent[f.sent.length - 1]).toBe('stop');
    f.emit('bestmove e7e5');
    await stopped;
    const r2 = await second;
    expect(r2.stopped).toBe(true);
  });

  it('replaces queued requests and supports searchmoves', async () => {
    const f = fakeEngine();
    const c = new EngineController(f.t);
    await c.init(1000);
    const a = c.search({ fen: START, multipv: 1, infinite: true });
    const b = c.search({ fen: START, multipv: 1, movetime: 100 });
    const d = c.search({ fen: START, multipv: 1, movetime: 200, searchmoves: ['f1c4'] });
    expect((await b).cancelled).toBe(true);
    f.emit('bestmove e2e4');
    expect((await a).cancelled).toBe(true);
    expect(f.sent[f.sent.length - 1]).toBe('go movetime 200 searchmoves f1c4');
    f.emit('bestmove f1c4');
    expect((await d).bestmove).toBe('f1c4');
  });

  it('restarts cleanly: quit terminates and rejects new work', async () => {
    const f = fakeEngine();
    const c = new EngineController(f.t);
    await c.init(1000);
    c.quit();
    expect(f.sent).toContain('quit');
    expect(f.sent).toContain('<terminated>');
    await expect(c.search({ fen: START, multipv: 1 })).rejects.toThrow();
  });
});
