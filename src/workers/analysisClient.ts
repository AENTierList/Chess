import type { MoveFacts } from '../analysis/material';
import type { PracticalFeatures } from '../types';

/** Promise wrapper around the analysis worker. Results are cached per FEN. */
export class AnalysisClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private factsCache = new Map<string, MoveFacts[]>();

  constructor() {
    this.worker = new Worker(new URL('./analysisWorker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => {
      const { id, ok, result, error } = e.data;
      const p = this.pending.get(id);
      if (!p) return;
      this.pending.delete(id);
      ok ? p.resolve(result) : p.reject(new Error(error));
    };
  }

  private call<T>(msg: Record<string, unknown>): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...msg, id });
    });
  }

  async facts(fen: string): Promise<MoveFacts[]> {
    const hit = this.factsCache.get(fen);
    if (hit) return hit;
    const r = await this.call<MoveFacts[]>({ type: 'facts', fen });
    if (this.factsCache.size > 300) this.factsCache.delete(this.factsCache.keys().next().value!);
    this.factsCache.set(fen, r);
    return r;
  }

  practical(fen: string, pv: string[]): Promise<PracticalFeatures> {
    return this.call<PracticalFeatures>({ type: 'practical', fen, pv });
  }

  terminate() {
    this.worker.terminate();
  }
}
