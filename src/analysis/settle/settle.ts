/**
 * Battery saver: in "unlimited" mode the main search stops once its result has settled,
 * instead of running for as long as the position stays on screen. Moving on (or
 * "Weiterrechnen" in the menu) starts the engine again.
 */
export const SETTLE_RULES = {
  /** never stop before this depth */
  minDepth: 26,
  /** the best move must have stayed the same for this many depths in a row … */
  stableDepths: 6,
  /** … with the evaluation moving by at most this much (centipawns) over those depths */
  maxSwingCp: 20,
  /** hard limit for one position, extras included */
  maxMs: 90_000,
};

export interface DepthSample {
  depth: number;
  move: string;
  /** score of the best line in centipawns (mates mapped by `scoreToCp`) */
  cp: number;
}

export function isSettled(history: DepthSample[], elapsedMs: number, rules = SETTLE_RULES): boolean {
  if (elapsedMs >= rules.maxMs) return true;
  const last = history[history.length - 1];
  if (!last || last.depth < rules.minDepth || history.length < rules.stableDepths) return false;
  const tail = history.slice(-rules.stableDepths);
  if (tail.some((h) => h.move !== last.move)) return false;
  const cps = tail.map((h) => h.cp);
  return Math.max(...cps) - Math.min(...cps) <= rules.maxSwingCp;
}
