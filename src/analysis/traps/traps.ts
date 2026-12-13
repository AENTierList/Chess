import { Chess } from 'chess.js';
import type { SearchParams, SearchResult } from '../../engine/EngineController';
import { negate, scoreToCp } from '../../engine/uci';
import { parseUci } from '../../chess/position';
import type { EngineLine, Score, TrapResult } from '../../types';
import type { MoveFacts } from '../material';

/**
 * Trap finder. A trap is a quiet move (no capture, check or promotion) that is still
 * playable and leaves the opponent exactly ONE good reply: after every other reply the
 * mover is clearly better. Searching the two best replies is enough to know that, because
 * all remaining replies are at least as bad as the second one.
 * All numbers are centipawns from the view of the player who sets the trap.
 */
export interface TrapRules {
  /** the trap may be this much weaker than the best move */
  maxLoss: number;
  /** evaluation after every wrong reply */
  wrongReplyMin: number;
  /** distance between the best and the second best reply */
  minGap: number;
}

export const NORMAL_RULES: TrapRules = { maxLoss: 80, wrongReplyMin: 100, minGap: 100 };
/** Already losing: more risk is allowed for the chance to get back into the game. */
export const RISKY_RULES: TrapRules = { maxLoss: 200, wrongReplyMin: -50, minGap: 200 };
export const RISKY_BELOW = -200;
/** After the one good reply the opponent must be fine, otherwise the position is simply winning. */
const GOOD_REPLY_MAX = 100;

export const MAX_TRAPS = 3;

export const isRisky = (best: Score) => scoreToCp(best) <= RISKY_BELOW;

/** Quiet moves only: trades, checks and promotions force the reply and are no traps. */
export function trapCandidates(facts: MoveFacts[]): string[] {
  return facts.filter((f) => !f.isCapture && !f.givesCheck && !f.givesMate && f.uci.length === 4).map((f) => f.uci);
}

/** No trap can exist if even the weakest allowed move keeps the opponent lost. */
export function canHaveTraps(best: Score): boolean {
  return scoreToCp(best) - NORMAL_RULES.maxLoss <= GOOD_REPLY_MAX;
}

/**
 * Judges a move from the two best replies (`replies`: scores from the opponent's view).
 * `slack` loosens the limits for the first, shallow look.
 */
export function judgeTrap(fen: string, uci: string, best: Score, replies: EngineLine[], slack = 0): TrapResult | null {
  const [first, second] = [...replies].sort((a, b) => a.multipv - b.multipv);
  if (!first || !second) return null; // only one legal reply: nothing to get wrong
  const risky = isRisky(best);
  const rules = risky ? RISKY_RULES : NORMAL_RULES;
  const good = scoreToCp(negate(first.score));
  const wrong = scoreToCp(negate(second.score));
  if (first.score.type === 'mate' && first.score.value > 0) return null; // the right reply mates
  const lossCp = Math.max(0, scoreToCp(best) - good);
  if (lossCp > rules.maxLoss + slack) return null;
  if (good > GOOD_REPLY_MAX + slack) return null;
  if (wrong < rules.wrongReplyMin - slack) return null;
  if (wrong - good < rules.minGap - slack) return null;

  const c = new Chess(fen);
  let san: string;
  let reply;
  try {
    san = c.move(parseUci(uci)).san;
    reply = c.move(parseUci(first.pv[0]));
  } catch {
    return null;
  }
  // "Just take it" is an obvious answer, not a trap.
  if (reply.captured) return null;
  return {
    uci,
    san,
    reply: first.pv[0],
    replySan: reply.san,
    score: negate(first.score),
    wrongScore: negate(second.score),
    lossCp,
    risky,
    depth: first.depth,
    pv: [uci, ...first.pv],
  };
}

/** Arrow opacity: the more the trap costs if the opponent finds the reply, the fainter. */
export function trapOpacity(lossCp: number): number {
  const risk = Math.min(1, Math.max(0, lossCp) / RISKY_RULES.maxLoss);
  return 0.95 - 0.6 * Math.pow(risk, 0.7);
}

export const TRAP_BUDGET = { listMs: 1200, quickMs: 130, confirmMs: 700, maxCandidates: 14, maxConfirm: 5 };

/**
 * Runs the search: (1) one search over all quiet moves finds the playable ones, (2) a short
 * look at the two best replies of each, (3) a longer confirmation of the promising ones.
 * Returns null if the search was superseded.
 */
export async function findTraps(opts: {
  fen: string;
  facts: MoveFacts[];
  best: Score;
  search: (p: SearchParams) => Promise<SearchResult>;
  onProgress?: (found: TrapResult[]) => void;
  budget?: typeof TRAP_BUDGET;
}): Promise<TrapResult[] | null> {
  const { fen, facts, best, search } = opts;
  const budget = opts.budget ?? TRAP_BUDGET;
  const quiet = trapCandidates(facts);
  if (!quiet.length || !canHaveTraps(best)) return [];
  const rules = isRisky(best) ? RISKY_RULES : NORMAL_RULES;

  const list = await search({ fen, multipv: Math.min(budget.maxCandidates, quiet.length), movetime: budget.listMs, searchmoves: quiet });
  if (list.cancelled) return null;
  const playable = list.lines.filter((l) => scoreToCp(best) - scoreToCp(l.score) <= rules.maxLoss + 40).map((l) => l.pv[0]);

  const replies = async (uci: string, movetime: number) => {
    const c = new Chess(fen);
    c.move(parseUci(uci));
    return search({ fen: c.fen(), multipv: 2, movetime });
  };

  const promising: TrapResult[] = [];
  for (const uci of playable) {
    const r = await replies(uci, budget.quickMs);
    if (r.cancelled) return null;
    const t = judgeTrap(fen, uci, best, r.lines, 50);
    if (t) promising.push(t);
  }
  promising.sort((a, b) => a.lossCp - b.lossCp);

  const found: TrapResult[] = [];
  for (const p of promising.slice(0, budget.maxConfirm)) {
    const r = await replies(p.uci, budget.confirmMs);
    if (r.cancelled) return null;
    const t = judgeTrap(fen, p.uci, best, r.lines);
    if (!t) continue;
    found.push(t);
    opts.onProgress?.([...found].sort((a, b) => a.lossCp - b.lossCp).slice(0, MAX_TRAPS));
  }
  return found.sort((a, b) => a.lossCp - b.lossCp).slice(0, MAX_TRAPS);
}
