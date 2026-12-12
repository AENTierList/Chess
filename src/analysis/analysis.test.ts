import { describe, expect, it } from 'vitest';
import { analyzeMoves } from './material';
import { classifySacrifice, isImmediatelyRefuted, practicalFeatures, selectSacrificeCandidates, thresholdsFor } from './sacrifices/sacrifices';
import { arrowKindFor, tagsForMove } from './classification/tags';
import { layoutArrows } from './arrows/arrows';
import { DEFAULT_SETTINGS } from '../settings/settings';
import type { EngineLine, PracticalFeatures } from '../types';

const style = { aggression: 60, includePawnSacrifices: true };
const facts = (fen: string) => analyzeMoves(fen);
const byUci = (fen: string, uci: string) => facts(fen).find((f) => f.uci === uci)!;

// Classic Greek gift setup: Bxh7+ gives a bishop for a pawn.
const GREEK = 'rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 4 7';

describe('material / sacrifice detection', () => {
  it('detects Bxh7+ as a real piece sacrifice', () => {
    const f = byUci(GREEK, 'd3h7');
    expect(f.givesCheck).toBe(true);
    expect(f.materialLoss).toBe(2);
    const cands = selectSacrificeCandidates(facts(GREEK), style);
    const c = cands.find((x) => x.uci === 'd3h7');
    expect(c?.kind).toBe('piece');
    // checks near the king get the highest priority
    expect(cands[0].uci).toBe('d3h7');
  });

  it('distinguishes an apparent sacrifice (piece cannot be taken profitably)', () => {
    // Rd5 is attacked by the queen but defended by the e4 pawn: Qxd5 exd5 loses the queen.
    const fen = '3qk3/8/8/8/4P3/8/8/3RK3 w - - 0 1';
    const f = byUci(fen, 'd1d5');
    expect(f.materialLoss).toBe(0);
    expect(f.apparentSacrifice).toBe(true);
    expect(selectSacrificeCandidates(facts(fen), style).some((c) => c.uci === 'd1d5')).toBe(false);
  });

  it('flags hanging a piece for nothing as material loss', () => {
    // Nf3-g5 walks into the h6 pawn.
    const fen = '4k3/8/7p/8/8/5N2/8/4K3 w - - 0 1';
    expect(byUci(fen, 'f3g5').materialLoss).toBe(3);
  });

  it('finds sacrifice candidates independent of any MultiPV list', () => {
    const multipv = ['e1g1', 'c1g5'];
    const extra = selectSacrificeCandidates(facts(GREEK), style).filter((c) => !multipv.includes(c.uci));
    expect(extra.map((c) => c.uci)).toContain('d3h7');
  });

  it('respects the pawn-sacrifice setting', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1';
    const withPawns = selectSacrificeCandidates(facts(fen), { aggression: 60, includePawnSacrifices: false });
    expect(withPawns.every((c) => c.kind !== 'pawn')).toBe(true);
  });

  it('never reports mate-in-one as a sacrifice', () => {
    // Back-rank mate Ra8#.
    const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
    const f = byUci(fen, 'a1a8');
    expect(f.givesMate).toBe(true);
    expect(selectSacrificeCandidates(facts(fen), style).some((c) => c.uci === 'a1a8')).toBe(false);
  });
});

describe('refutation and classification', () => {
  const t = thresholdsFor(style);
  const practical = (p: Partial<PracticalFeatures>): PracticalFeatures => ({ checks: 0, forcedReplies: 0, kingZoneAttacks: 0, developmentLead: 0, materialAtPvEnd: -3, pressure: 0, ...p });

  it('recognises an immediate tactical refutation', () => {
    expect(isImmediatelyRefuted({ type: 'cp', value: -420 }, { type: 'cp', value: 30 }, t)).toBe(true);
    expect(isImmediatelyRefuted({ type: 'mate', value: -3 }, { type: 'cp', value: 30 }, t)).toBe(true);
  });

  it('does not reject a sacrifice merely for not being best', () => {
    expect(isImmediatelyRefuted({ type: 'cp', value: -60 }, { type: 'cp', value: 40 }, t)).toBe(false);
    // already-lost position: everything is bad, so no "refutation" relative to best
    expect(isImmediatelyRefuted({ type: 'cp', value: -600 }, { type: 'cp', value: -500 }, t)).toBe(false);
  });

  it('classifies brilliant, sound, practical and unsound sacrifices', () => {
    const best = { type: 'cp' as const, value: 50 };
    expect(classifySacrifice({ score: { type: 'cp', value: 45 }, best, materialLoss: 3, practical: practical({}), t }).classification).toBe('brilliant');
    expect(classifySacrifice({ score: { type: 'cp', value: 20 }, best, materialLoss: 1, practical: practical({}), t }).classification).toBe('sound');
    expect(classifySacrifice({ score: { type: 'cp', value: -40 }, best, materialLoss: 3, practical: practical({ pressure: 70 }), t }).classification).toBe('practical');
    expect(classifySacrifice({ score: { type: 'cp', value: -40 }, best, materialLoss: 3, practical: practical({ pressure: 5 }), t }).classification).toBe('unsound');
    expect(classifySacrifice({ score: { type: 'cp', value: -300 }, best, materialLoss: 3, practical: practical({ pressure: 100 }), t }).classification).toBe('unsound');
    expect(classifySacrifice({ score: { type: 'mate', value: 4 }, best: { type: 'mate', value: 4 }, materialLoss: 3, practical: practical({}), t }).classification).toBe('brilliant');
  });

  it('a piece sacrifice that is the best move is brilliant, also when a combination wins it back', () => {
    const best = { type: 'cp' as const, value: 50 };
    const r = classifySacrifice({ score: { type: 'cp', value: 50 }, best, materialLoss: 3, practical: practical({ materialAtPvEnd: 0 }), t });
    expect(r.classification).toBe('brilliant');
    expect(r.reason).toContain('zurück');
  });

  it('is not brilliant when the position was already completely winning, or for a mere pawn', () => {
    const winning = { type: 'cp' as const, value: 650 };
    expect(classifySacrifice({ score: winning, best: winning, materialLoss: 3, practical: practical({ materialAtPvEnd: -3 }), t, alternative: { type: 'cp', value: 600 } }).classification).toBe('sound');
    // Greek gift: the sacrifice itself creates the winning position (+7.11 vs. +3.05 otherwise) -> brilliant.
    const greek = { type: 'cp' as const, value: 711 };
    expect(classifySacrifice({ score: greek, best: greek, materialLoss: 2, practical: practical({ materialAtPvEnd: 0 }), t, alternative: { type: 'cp', value: 305 } }).classification).toBe('brilliant');
    const eq = { type: 'cp' as const, value: 20 };
    expect(classifySacrifice({ score: eq, best: eq, materialLoss: 1, practical: practical({ materialAtPvEnd: -1 }), t }).classification).toBe('sound');
  });

  it('measures practical pressure along a PV', () => {
    const p = practicalFeatures(GREEK, ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5']);
    expect(p.checks).toBeGreaterThanOrEqual(2);
    expect(p.forcedReplies).toBeGreaterThanOrEqual(2);
    expect(p.materialAtPvEnd).toBe(-2);
    expect(p.pressure).toBeGreaterThan(30);
  });

  it('aggression only widens the practical window', () => {
    const solid = thresholdsFor({ aggression: 0, includePawnSacrifices: true });
    const wild = thresholdsFor({ aggression: 100, includePawnSacrifices: true });
    expect(wild.practicalMargin).toBeGreaterThan(solid.practicalMargin);
    expect(wild.soundMargin).toBe(solid.soundMargin);
    expect(wild.brilliantMargin).toBe(solid.brilliantMargin);
  });
});

describe('tags and arrows', () => {
  const line = (multipv: number, cp: number, pv: string[]): EngineLine => ({ multipv, depth: 20, score: { type: 'cp', value: cp }, pv });

  it('tags moves with multiple properties and resolves colour by priority', () => {
    const best = line(1, 40, ['e2e4']);
    const tags = tagsForMove({ uci: 'e2e4', line: best, bestLine: best, inBook: true });
    expect(tags).toEqual(expect.arrayContaining(['best', 'book']));
    expect(arrowKindFor(tags, DEFAULT_SETTINGS.arrowPriority)).toBe('book'); // book ranks above best by default
    expect(arrowKindFor(tags, ['book', 'best', 'brilliant', 'sacrifice', 'tactical', 'candidate'])).toBe('book');
    expect(arrowKindFor([], DEFAULT_SETTINGS.arrowPriority)).toBe('candidate');
  });

  it('lays out several arrows without stacking identical paths', () => {
    const arrows = layoutArrows(
      [
        { uci: 'c7c5', kind: 'best', color: '#00f', rank: 1 },
        { uci: 'c7c6', kind: 'candidate', color: '#888', rank: 2 },
        { uci: 'g8f6', kind: 'candidate', color: '#888', rank: 3 },
        { uci: 'c7c5', kind: 'book', color: '#a52', rank: 4 },
      ],
      'w',
    );
    expect(arrows).toHaveLength(3);
    const a = arrows.find((x) => x.uci === 'c7c5')!;
    const b = arrows.find((x) => x.uci === 'c7c6')!;
    // plain candidates are drawn thinner and fainter than real recommendations
    expect(b.width).toBeLessThan(a.width / 2);
    expect(b.opacity).toBeLessThan(a.opacity / 2);
    expect(a.points[0].x).not.toBeCloseTo(b.points[0].x, 2);
    // knight arrow is an L (3 points); best arrow is drawn last (on top)
    expect(arrows.find((x) => x.uci === 'g8f6')!.points).toHaveLength(3);
    expect(arrows[arrows.length - 1].uci).toBe('c7c5');
    // c7 -> c5 points downwards on a white-oriented board
    expect(a.points[a.points.length - 1].y).toBeGreaterThan(a.points[0].y);
  });

  it('mirrors arrows for a flipped board', () => {
    const [w] = layoutArrows([{ uci: 'e2e4', kind: 'best', color: '#00f', rank: 1 }], 'w');
    const [b] = layoutArrows([{ uci: 'e2e4', kind: 'best', color: '#00f', rank: 1 }], 'b');
    expect(w.points[0]).toEqual({ x: 4.5, y: 6.5 });
    expect(b.points[0]).toEqual({ x: 3.5, y: 1.5 });
  });
});
