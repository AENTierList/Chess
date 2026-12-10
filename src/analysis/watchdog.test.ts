import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EngineFlavorId } from '../engine/engineLoader';

// Fake engine builds: "full" accepts `go` but never prints anything (hung threads),
// every other build answers immediately.
const started: EngineFlavorId[] = [];

vi.mock('../workers/analysisClient', () => ({
  AnalysisClient: class {
    facts() {
      return Promise.resolve([]);
    }
    practical() {
      return Promise.resolve(null);
    }
    terminate() {}
  },
}));

vi.mock('../engine/engineLoader', () => ({
  chooseFlavor: () => 'full',
  loadEngine: async (flavor: EngineFlavorId) => {
    started.push(flavor);
    const w = {
      onmessage: null as ((e: { data: string }) => void) | null,
      onerror: null,
      postMessage(cmd: string) {
        const say = (s: string) => setTimeout(() => w.onmessage?.({ data: s }), 0);
        if (cmd === 'uci') say('id name Fake\nuciok');
        else if (cmd === 'isready') say('readyok');
        else if (cmd.startsWith('go') && flavor !== 'full') {
          say('info depth 5 seldepth 5 multipv 1 score cp 31 nodes 100 nps 1000 time 1 pv e2e4 e7e5');
        } else if (cmd === 'stop' && flavor !== 'full') say('bestmove e2e4');
      },
      terminate() {},
    };
    return { worker: w, flavor, info: { threads: flavor === 'full', net: 'fake' }, manifest: {}, dispose() {} };
  },
}));

const { AnalysisScheduler } = await import('./AnalysisScheduler');
const { DEFAULT_SETTINGS } = await import('../settings/settings');

afterEach(() => vi.useRealTimers());

describe('engine watchdog', () => {
  it('falls back to the single-thread build when the multithreaded one never answers', async () => {
    vi.useFakeTimers();
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    const s = new AnalysisScheduler({ ...DEFAULT_SETTINGS, sacrificeIntensity: 'off' });
    const ready = s.startEngine();
    await vi.advanceTimersByTimeAsync(50);
    await ready;
    s.analyze('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    await vi.advanceTimersByTimeAsync(9000);
    expect(s.state.lines).toHaveLength(0);
    expect(started).toEqual(['full']);

    await vi.advanceTimersByTimeAsync(2000); // watchdog (10 s) fires
    await vi.advanceTimersByTimeAsync(200);
    expect(started).toEqual(['full', 'full-single']);
    expect(s.state.flavor).toBe('full-single');
    expect(s.state.notice).toContain('Einkern');
    expect(s.state.lines[0]?.pv[0]).toBe('e2e4');
    expect(store.get('schach-analyse.engineFallback')).toBe('full-single');
    s.dispose();
    vi.unstubAllGlobals();
  });
});
