import { Chess, type Square } from 'chess.js';
import { materialBalance, parseUci } from '../../chess/position';
import { sacrificeKind, type MoveFacts } from '../material';
import { scoreToCp } from '../../engine/uci';
import type { Color, PracticalFeatures, SacrificeCandidate, SacrificeClass, Score } from '../../types';
import type { StyleProfile } from '../../settings/settings';

/**
 * Sacrifice detection layer on top of Stockfish. Stockfish's evaluations are used as-is;
 * this module only (1) finds moves that give up material by static means, (2) decides
 * which ones deserve extra engine time, and (3) classifies them using the engine's
 * objective score plus separate, clearly heuristic "practical" features.
 */

/** Step 1+2: select real material sacrifices from the facts of all legal moves. */
export function selectSacrificeCandidates(facts: MoveFacts[], style: StyleProfile): SacrificeCandidate[] {
  const out: SacrificeCandidate[] = [];
  for (const f of facts) {
    if (f.givesMate) continue; // mate in one is a tactic, not a sacrifice
    if (f.materialLoss < 1 || f.materialLoss >= 500) continue;
    const kind = sacrificeKind(f.materialLoss, f.piece);
    // Pawn sacrifices only when they are part of a concrete idea: check, king attack or a threat.
    if (kind === 'pawn') {
      if (!style.includePawnSacrifices) continue;
      if (!(f.givesCheck || f.nearKing || f.threatGain >= 2)) continue;
    }
    let priority = Math.min(f.materialLoss, 9) / 3;
    if (f.givesCheck) priority += 3;
    if (f.nearKing) priority += 2;
    if (f.threatGain >= 3) priority += 1.5;
    if (f.isCapture) priority += 1;
    out.push({ uci: f.uci, san: f.san, materialLoss: f.materialLoss, kind, givesCheck: f.givesCheck, nearKing: f.nearKing, priority });
  }
  return out.sort((a, b) => b.priority - a.priority);
}

export interface ClassifyThresholds {
  /** max eval loss (cp) vs. best move for "sound" */
  soundMargin: number;
  /** max eval loss (cp) for "brilliant candidate" */
  brilliantMargin: number;
  /** max eval loss (cp) for "practical" */
  practicalMargin: number;
  /** objective score floor (cp, mover's view) for "practical" */
  practicalFloor: number;
  /** min practical pressure 0..100 for "practical" */
  pressureMin: number;
  /** quick-search refutation: score below -refuteScore and loss above refuteLoss */
  refuteScore: number;
  refuteLoss: number;
}

export function thresholdsFor(style: StyleProfile): ClassifyThresholds {
  const a = style.aggression / 100;
  return {
    soundMargin: 40,
    brilliantMargin: 20,
    practicalMargin: Math.round(60 + a * 140),
    practicalFloor: -Math.round(100 + a * 100),
    pressureMin: Math.round(60 - a * 30),
    refuteScore: 250,
    refuteLoss: 250,
  };
}

/** Step 3: does a short search show an immediate, decisive refutation? */
export function isImmediatelyRefuted(score: Score, best: Score | null, t: ClassifyThresholds): boolean {
  const s = scoreToCp(score);
  if (score.type === 'mate' && score.value <= 0) return true; // gets mated
  if (s > -t.refuteScore) return false;
  if (!best) return true;
  return scoreToCp(best) - s >= t.refuteLoss;
}

function developedPieces(c: Chess, color: Color): number {
  const home = color === 'w' ? '1' : '8';
  let n = 0;
  for (const row of c.board()) for (const p of row) if (p && p.color === color && (p.type === 'n' || p.type === 'b') && p.square[1] !== home) n++;
  return n;
}

function kingZone(k: Square): Square[] {
  const out: Square[] = [];
  for (let df = -1; df <= 1; df++)
    for (let dr = -1; dr <= 1; dr++) {
      const f = k.charCodeAt(0) + df;
      const r = +k[1] + dr;
      if (f >= 97 && f <= 104 && r >= 1 && r <= 8) out.push(`${String.fromCharCode(f)}${r}` as Square);
    }
  return out;
}

/** Step 4: practical features along the engine's PV (first move = the sacrifice). */
export function practicalFeatures(fen: string, pv: string[], maxPlies = 12): PracticalFeatures {
  const c = new Chess(fen);
  const me = c.turn();
  const opp: Color = me === 'w' ? 'b' : 'w';
  const before = materialBalance(c, me);
  const developmentLead = developedPieces(c, me) - developedPieces(c, opp);
  let checks = 0;
  let forcedReplies = 0;
  let kingZoneAttacks = 0;
  for (const uci of pv.slice(0, maxPlies)) {
    const mover = c.turn();
    if (mover === opp) {
      const legal = c.moves().length;
      if (c.inCheck() || legal <= 3) forcedReplies++;
    }
    try {
      c.move(parseUci(uci));
    } catch {
      break;
    }
    if (mover === me) {
      if (c.inCheck()) checks++;
      const k = c.findPiece({ type: 'k', color: opp })[0];
      if (k) {
        const zone = kingZone(k);
        let attackers = 0;
        for (const sq of zone) attackers += c.attackers(sq, me).length;
        kingZoneAttacks = Math.max(kingZoneAttacks, attackers);
      }
    }
  }
  const materialAtPvEnd = materialBalance(c, me) - before;
  const pressure = Math.max(0, Math.min(100, checks * 12 + forcedReplies * 10 + kingZoneAttacks * 6 + Math.max(0, developmentLead) * 5));
  return { checks, forcedReplies, kingZoneAttacks, developmentLead, materialAtPvEnd, pressure };
}

/** Step 5: final classification. Objective score and practical judgement stay separate. */
export function classifySacrifice(input: {
  score: Score;
  best: Score | null;
  materialLoss: number;
  practical: PracticalFeatures;
  t: ClassifyThresholds;
  /** score of the best move OTHER than the sacrifice (defaults to `best`) */
  alternative?: Score | null;
}): { classification: SacrificeClass; evalLossCp: number; reason: string } {
  const { score, best, practical, t } = input;
  const s = scoreToCp(score);
  const b = best ? scoreToCp(best) : s;
  const evalLossCp = Math.max(0, b - s);
  const mates = score.type === 'mate' && score.value > 0;
  // A real sacrifice keeps material down along the PV (or mates); otherwise it is a
  // temporary investment / combination that wins the material back.
  const stillDown = practical.materialAtPvEnd <= -1 || mates;

  if (score.type === 'mate' && score.value <= 0) return { classification: 'unsound', evalLossCp, reason: 'Führt laut Stockfish ins Matt.' };
  if (mates && evalLossCp <= t.brilliantMargin) return { classification: 'brilliant', evalLossCp, reason: `Erzwingt Matt in ${score.value}.` };
  // Brilliant: a real piece/exchange sacrifice (material is lost even after all captures)
  // that is the best or an equally good move – also when a combination wins it back later.
  // Not brilliant if the position was already completely winning anyway.
  // "Already winning" is judged by what the mover had WITHOUT the sacrifice.
  const alt = input.alternative !== undefined ? (input.alternative ? scoreToCp(input.alternative) : -Infinity) : b;
  if (evalLossCp <= t.brilliantMargin && input.materialLoss >= 2 && s > -50 && alt < 500) {
    return {
      classification: 'brilliant',
      evalLossCp,
      reason: stillDown ? 'Echtes Opfer (Material bleibt weg), objektiv gleichwertig zum besten Zug.' : 'Opfer als bester Zug – die Kombination gewinnt das Material zurück.',
    };
  }
  if (evalLossCp <= t.soundMargin && s > -50) {
    return { classification: 'sound', evalLossCp, reason: stillDown ? 'Ausreichende objektive Kompensation.' : 'Material wird in der Hauptvariante zurückgewonnen.' };
  }
  if (evalLossCp <= t.practicalMargin && s >= t.practicalFloor && practical.pressure >= t.pressureMin) {
    return { classification: 'practical', evalLossCp, reason: `Objektiv ${(evalLossCp / 100).toFixed(2)} schwächer, aber hoher Druck (${practical.pressure}/100).` };
  }
  return { classification: 'unsound', evalLossCp, reason: 'Durch präzise Verteidigung widerlegt.' };
}

