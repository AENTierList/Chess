// Shared type definitions. Engine scores are always stored exactly as Stockfish reports
// them (side-to-move perspective); conversion to White's perspective happens only for display.

export type Color = 'w' | 'b';

export interface Score {
  type: 'cp' | 'mate';
  /** centipawns or moves-to-mate, from the side to move (UCI convention) */
  value: number;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  score: Score;
  bound?: 'lower' | 'upper';
  nodes?: number;
  nps?: number;
  time?: number;
  /** principal variation as UCI moves */
  pv: string[];
}

export type MoveTag = 'brilliant' | 'best' | 'trap' | 'sacrifice' | 'book';
export type ArrowKind = MoveTag | 'candidate';

export type SacrificeClass = 'brilliant' | 'sound' | 'practical' | 'unsound';

export interface SacrificeCandidate {
  uci: string;
  san: string;
  /** material given up after the opponent's best capture sequence (pawn units) */
  materialLoss: number;
  kind: 'pawn' | 'exchange' | 'piece' | 'queen';
  givesCheck: boolean;
  nearKing: boolean;
  priority: number;
}

export interface SacrificeResult {
  uci: string;
  san: string;
  materialLoss: number;
  kind: SacrificeCandidate['kind'];
  /** objective Stockfish evaluation of the sacrifice (side to move) */
  score: Score;
  depth: number;
  pv: string[];
  /** best objective score of the position for comparison (side to move) */
  bestScore: Score | null;
  evalLossCp: number;
  classification: SacrificeClass;
  /** short German explanation of why this classification was chosen */
  reason: string;
  refutation?: string;
  practical: PracticalFeatures;
  stage: 'quick' | 'deep';
}

/** A quiet move after which the opponent has exactly one good reply (scores: mover's view). */
export interface TrapResult {
  uci: string;
  san: string;
  /** the only good reply */
  reply: string;
  replySan: string;
  /** evaluation if the opponent finds the reply */
  score: Score;
  /** evaluation after the second best reply, i.e. at least this after any wrong one */
  wrongScore: Score;
  /** cost compared with the best move if the reply is found */
  lossCp: number;
  /** found with the looser rules for already bad positions */
  risky: boolean;
  depth: number;
  pv: string[];
}

export interface PracticalFeatures {
  checks: number;
  forcedReplies: number;
  kingZoneAttacks: number;
  developmentLead: number;
  materialAtPvEnd: number;
  /** combined 0..100 heuristic, independent of the objective evaluation */
  pressure: number;
}

export interface BookMoveInfo {
  uci: string;
  san: string;
  weight: number;
  books: { bookId: string; bookName: string; lines: string[] }[];
}
