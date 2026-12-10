/// <reference lib="webworker" />
// Runs the static move analysis (quiescence-based material checks for every legal move)
// off the main thread, so the UI stays responsive.
import { analyzeMoves } from '../analysis/material';
import { practicalFeatures } from '../analysis/sacrifices/sacrifices';

type Req =
  | { id: number; type: 'facts'; fen: string }
  | { id: number; type: 'practical'; fen: string; pv: string[] };

self.onmessage = (e: MessageEvent<Req>) => {
  const req = e.data;
  try {
    if (req.type === 'facts') (self as unknown as Worker).postMessage({ id: req.id, ok: true, result: analyzeMoves(req.fen) });
    else (self as unknown as Worker).postMessage({ id: req.id, ok: true, result: practicalFeatures(req.fen, req.pv) });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: req.id, ok: false, error: (err as Error).message });
  }
};
