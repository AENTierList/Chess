import { scoreToCp } from '../../engine/uci';
import type { ArrowKind, EngineLine, MoveTag, SacrificeResult } from '../../types';
import type { MoveFacts } from '../material';

/**
 * Tagging of candidate moves. Tags never change the engine's ordering or scores; they
 * only describe properties of a move. A move can carry several tags; the displayed arrow
 * colour is the first tag in the user's priority list.
 */

/** cp distance to the best line within which a move still counts as "best" */
export const BEST_EPSILON = 0;
/** cp loss at which a forcing move is no longer advertised as a tactical opportunity */
export const TACTIC_MAX_LOSS = 60;

export function tagsForMove(opts: {
  uci: string;
  line?: EngineLine;
  bestLine?: EngineLine;
  facts?: MoveFacts;
  inBook: boolean;
  sacrifice?: SacrificeResult;
}): MoveTag[] {
  const tags: MoveTag[] = [];
  const { line, bestLine, facts, sacrifice } = opts;
  let loss = Infinity;
  if (line && bestLine) loss = scoreToCp(bestLine.score) - scoreToCp(line.score);
  if (line && (line.multipv === 1 || loss <= BEST_EPSILON)) tags.push('best');
  if (opts.inBook) tags.push('book');
  if (sacrifice && sacrifice.classification !== 'unsound') {
    tags.push('sacrifice');
    if (sacrifice.classification === 'brilliant') tags.push('brilliant');
  }
  if (facts && loss <= TACTIC_MAX_LOSS) {
    const forcing = facts.givesCheck || facts.givesMate || (facts.isCapture && facts.materialLoss <= 0) || facts.threatGain >= 2;
    if (forcing) tags.push('tactical');
  }
  return tags;
}

export function arrowKindFor(tags: MoveTag[], priority: ArrowKind[]): ArrowKind {
  for (const k of priority) if (k !== 'candidate' && tags.includes(k as MoveTag)) return k;
  return 'candidate';
}

export const TAG_LABELS: Record<MoveTag, string> = {
  brilliant: 'Brilliant',
  best: 'Bester',
  tactical: 'Taktik',
  sacrifice: 'Opfer',
  book: 'Buch',
};

export const SACRIFICE_LABELS: Record<SacrificeResult['classification'], string> = {
  brilliant: 'Brilliant Candidate',
  sound: 'Sound Sacrifice',
  practical: 'Practical Sacrifice',
  unsound: 'Unsound Sacrifice',
};
