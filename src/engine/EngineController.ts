import type { EngineLine } from '../types';
import { parseBestMove, parseInfo } from './uci';

/**
 * Minimal transport so the controller can be tested without a real worker.
 */
export interface EngineTransport {
  post(cmd: string): void;
  onLine(cb: (line: string) => void): void;
  onError(cb: (err: string) => void): void;
  terminate(): void;
}

export function workerTransport(worker: Worker): EngineTransport {
  return {
    post: (c) => worker.postMessage(c),
    onLine: (cb) => {
      worker.onmessage = (e: MessageEvent) => {
        if (typeof e.data === 'string') e.data.split('\n').forEach((l: string) => l && cb(l));
      };
    },
    onError: (cb) => {
      worker.onerror = (e) => cb(e.message || 'Worker-Fehler');
    },
    terminate: () => worker.terminate(),
  };
}

export interface SearchParams {
  fen: string;
  multipv: number;
  depth?: number;
  movetime?: number;
  infinite?: boolean;
  searchmoves?: string[];
}

export interface SearchResult {
  bestmove: string | null;
  lines: EngineLine[];
  /** true if stopped before reaching its own limit */
  stopped: boolean;
  /** true if superseded by a newer request; results must not be displayed */
  cancelled: boolean;
}

interface ActiveSearch {
  id: number;
  params: SearchParams;
  lines: Map<number, EngineLine>;
  onInfo?: (lines: EngineLine[], latest: EngineLine) => void;
  resolve: (r: SearchResult) => void;
  reject: (e: Error) => void;
  stopRequested: boolean;
  cancelled: boolean;
}

interface QueuedSearch {
  params: SearchParams;
  onInfo?: ActiveSearch['onInfo'];
  resolve: (r: SearchResult) => void;
  reject: (e: Error) => void;
}

export interface EngineIdentity {
  name: string;
  authors: string;
  options: Record<string, { type: string; default?: string; min?: number; max?: number }>;
}

/**
 * Serialises all UCI traffic to exactly one engine instance:
 * - only one search runs at a time; a new request stops the running one and starts after
 *   its `bestmove` arrives (so info lines can never be attributed to the wrong position);
 * - requests that are replaced while queued resolve as `cancelled`;
 * - option changes are applied only while the engine is idle.
 */
export class EngineController {
  private t: EngineTransport;
  private active: ActiveSearch | null = null;
  private queued: QueuedSearch | null = null;
  private nextId = 1;
  private readyWaiters: (() => void)[] = [];
  private uciok: (() => void) | null = null;
  private currentMultiPv = -1;
  private dead = false;
  identity: EngineIdentity = { name: '', authors: '', options: {} };
  onError?: (err: string) => void;
  onRawLine?: (line: string) => void;

  constructor(transport: EngineTransport) {
    this.t = transport;
    this.t.onLine((l) => this.handleLine(l));
    this.t.onError((e) => this.fail(e));
  }

  private fail(err: string) {
    this.dead = true;
    const e = new Error(err);
    this.active?.reject(e);
    this.queued?.reject(e);
    this.active = null;
    this.queued = null;
    this.onError?.(err);
  }

  get isDead() {
    return this.dead;
  }

  get busy() {
    return !!this.active;
  }

  async init(timeoutMs = 60000): Promise<EngineIdentity> {
    await this.withTimeout(
      new Promise<void>((res) => {
        this.uciok = res;
        this.t.post('uci');
      }),
      timeoutMs,
      'Engine antwortet nicht auf "uci"',
    );
    await this.isReady(timeoutMs);
    return this.identity;
  }

  private withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const to = setTimeout(() => reject(new Error(msg)), ms);
      p.then(
        (v) => {
          clearTimeout(to);
          resolve(v);
        },
        (e) => {
          clearTimeout(to);
          reject(e);
        },
      );
    });
  }

  isReady(timeoutMs = 30000): Promise<void> {
    return this.withTimeout(
      new Promise<void>((res) => {
        this.readyWaiters.push(res);
        this.t.post('isready');
      }),
      timeoutMs,
      'Engine antwortet nicht auf "isready"',
    );
  }

  /** Sets options while idle (stops any running search first). */
  async setOptions(opts: Record<string, string | number | boolean>): Promise<void> {
    await this.stop();
    for (const [k, v] of Object.entries(opts)) {
      if (!this.identity.options[k] && Object.keys(this.identity.options).length) continue;
      this.t.post(`setoption name ${k} value ${v}`);
      if (k === 'MultiPV') this.currentMultiPv = Number(v);
    }
    await this.isReady();
  }

  async newGame(): Promise<void> {
    await this.stop();
    this.t.post('ucinewgame');
    await this.isReady();
  }

  /**
   * Starts a search. If another search is running it is stopped; if another request is
   * already queued it is replaced (resolved as cancelled).
   */
  search(params: SearchParams, onInfo?: ActiveSearch['onInfo']): Promise<SearchResult> {
    if (this.dead) return Promise.reject(new Error('Engine nicht verfügbar'));
    return new Promise<SearchResult>((resolve, reject) => {
      if (this.queued) this.queued.resolve({ bestmove: null, lines: [], stopped: true, cancelled: true });
      this.queued = { params, onInfo, resolve, reject };
      if (this.active) {
        this.active.cancelled = true;
        this.requestStop();
      } else this.startQueued();
    });
  }

  private requestStop() {
    if (this.active && !this.active.stopRequested) {
      this.active.stopRequested = true;
      this.t.post('stop');
    }
  }

  /** Stops the running search (if any). Resolves once the engine is idle. */
  stop(): Promise<void> {
    if (this.queued) {
      this.queued.resolve({ bestmove: null, lines: [], stopped: true, cancelled: true });
      this.queued = null;
    }
    if (!this.active) return Promise.resolve();
    const a = this.active;
    return new Promise<void>((res) => {
      const orig = a.resolve;
      a.resolve = (r) => {
        orig(r);
        res();
      };
      this.requestStop();
    });
  }

  private startQueued() {
    const q = this.queued;
    if (!q || this.dead) return;
    this.queued = null;
    const p = q.params;
    const id = this.nextId++;
    this.active = { id, params: p, lines: new Map(), onInfo: q.onInfo, resolve: q.resolve, reject: q.reject, stopRequested: false, cancelled: false };
    if (p.multipv !== this.currentMultiPv) {
      this.t.post(`setoption name MultiPV value ${p.multipv}`);
      this.currentMultiPv = p.multipv;
    }
    this.t.post(`position fen ${p.fen}`);
    let go = 'go';
    if (p.infinite) go += ' infinite';
    else {
      if (p.depth) go += ` depth ${p.depth}`;
      if (p.movetime) go += ` movetime ${p.movetime}`;
      if (!p.depth && !p.movetime) go += ' infinite';
    }
    if (p.searchmoves?.length) go += ` searchmoves ${p.searchmoves.join(' ')}`;
    this.t.post(go);
  }

  private handleLine(line: string) {
    this.onRawLine?.(line);
    if (line === 'uciok') {
      this.uciok?.();
      this.uciok = null;
      return;
    }
    if (line === 'readyok') {
      this.readyWaiters.shift()?.();
      return;
    }
    if (line.startsWith('id name ')) {
      this.identity.name = line.slice(8);
      return;
    }
    if (line.startsWith('id author ')) {
      this.identity.authors = line.slice(10);
      return;
    }
    if (line.startsWith('option name ')) {
      const m = line.match(/^option name (.+?) type (\w+)(?: default (\S*))?(?: min (-?\d+))?(?: max (-?\d+))?/);
      if (m) this.identity.options[m[1]] = { type: m[2], default: m[3], min: m[4] ? +m[4] : undefined, max: m[5] ? +m[5] : undefined };
      return;
    }
    const a = this.active;
    if (!a) return;
    if (line.startsWith('info ')) {
      const info = parseInfo(line);
      if (!info || a.cancelled) return;
      a.lines.set(info.multipv, info);
      const sorted = [...a.lines.values()].sort((x, y) => x.multipv - y.multipv);
      a.onInfo?.(sorted, info);
      return;
    }
    const bm = parseBestMove(line);
    if (bm) {
      this.active = null;
      a.resolve({
        bestmove: bm.bestmove,
        lines: [...a.lines.values()].sort((x, y) => x.multipv - y.multipv),
        stopped: a.stopRequested,
        cancelled: a.cancelled,
      });
      this.startQueued();
    }
  }

  quit() {
    if (this.dead) return;
    this.dead = true;
    try {
      this.t.post('quit');
    } catch {
      /* ignore */
    }
    this.t.terminate();
  }
}
