import { Chess } from 'chess.js';
import { EngineController, workerTransport, type SearchParams } from '../engine/EngineController';
import { chooseFlavor, loadEngine, type LoadProgress, type LoadedEngine, type EngineFlavorId } from '../engine/engineLoader';
import { AnalysisClient } from '../workers/analysisClient';
import type { MoveFacts } from './material';
import { classifySacrifice, isImmediatelyRefuted, practicalFeatures, selectSacrificeCandidates, thresholdsFor } from './sacrifices/sacrifices';
import { findTraps } from './traps/traps';
import { SACRIFICE_BUDGET, type Settings } from '../settings/settings';
import { positionKey, uciLineToSan } from '../chess/position';
import { scoreToCp } from '../engine/uci';
import { isSettled, type DepthSample } from './settle/settle';
import { getCachedSacrifice, putCachedSacrifice } from '../storage/repos';
import type { EngineLine, SacrificeResult, TrapResult } from '../types';

export interface AnalysisState {
  engineStatus: 'idle' | 'loading' | 'ready' | 'error';
  loadProgress: LoadProgress | null;
  engineName: string;
  flavor: EngineFlavorId | null;
  flavorNet: string;
  threadsSupported: boolean;
  error: string | null;
  fen: string | null;
  lines: EngineLine[];
  /** lines come from the cache of an earlier visit and are being refreshed */
  linesFromCache: boolean;
  searching: boolean;
  paused: boolean;
  /** the main search stopped because its result had settled (battery saver) */
  settled: boolean;
  /** paused because the app is in the background or untouched for a while */
  away: boolean;
  phase: 'idle' | 'main' | 'trap' | 'sacrifice' | 'done';
  facts: MoveFacts[] | null;
  sacrifices: SacrificeResult[];
  sacProgress: { checked: number; total: number };
  /** the sacrifice phase finished for the current position */
  sacDone: boolean;
  traps: TrapResult[];
  /** the trap search finished for the current position */
  trapsDone: boolean;
  /** shown when the engine had to fall back to a simpler build */
  notice: string | null;
}

const initialState: AnalysisState = {
  engineStatus: 'idle',
  loadProgress: null,
  engineName: '',
  flavor: null,
  flavorNet: '',
  threadsSupported: false,
  error: null,
  fen: null,
  lines: [],
  linesFromCache: false,
  searching: false,
  paused: false,
  settled: false,
  away: false,
  phase: 'idle',
  facts: null,
  sacrifices: [],
  sacProgress: { checked: 0, total: 0 },
  sacDone: false,
  traps: [],
  trapsDone: false,
  notice: null,
};

/** A search that produced no output at all after this long counts as hung. */
const WATCHDOG_MS = 10000;
const FALLBACK_KEY = 'schach-analyse.engineFallback';
const NEXT_FLAVOR: Record<EngineFlavorId, EngineFlavorId | null> = { full: 'full-single', 'full-single': 'lite-single', 'lite-single': null };

function storedFallback(): EngineFlavorId | null {
  try {
    const v = localStorage.getItem(FALLBACK_KEY);
    return v === 'full-single' || v === 'lite-single' ? v : null;
  } catch {
    return null;
  }
}

/**
 * Orchestrates the single Stockfish instance:
 * 1. main MultiPV analysis of the current position (objective, untouched engine output),
 * 2. a short trap search (quiet moves with only one good reply) and a time-boxed sacrifice
 *    phase that runs forced-move searches (`searchmoves`) for
 *    candidates outside the MultiPV list, then
 * 3. resumes the main analysis (infinite mode).
 * Every position change increments a generation counter; work of older generations is
 * discarded, and the controller stops the running search before starting a new one.
 */
export class AnalysisScheduler {
  state: AnalysisState = { ...initialState };
  private listeners = new Set<(s: AnalysisState) => void>();
  private engine: EngineController | null = null;
  private loaded: LoadedEngine | null = null;
  private client: AnalysisClient;
  private settings: Settings;
  private gen = 0;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private lineCache = new Map<string, EngineLine[]>();
  private sacMemo = new Map<string, SacrificeResult>();
  private trapMemo = new Map<string, TrapResult[]>();
  private active = true;
  private away = false;
  /** position for which "Weiterrechnen" switched the settle rule off */
  private unlimitedKey: string | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;

  constructor(settings: Settings) {
    this.settings = settings;
    this.client = new AnalysisClient();
  }

  subscribe(fn: (s: AnalysisState) => void) {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<AnalysisState>, immediate = false) {
    this.state = { ...this.state, ...patch };
    if (immediate) {
      if (this.emitTimer) clearTimeout(this.emitTimer);
      this.emitTimer = null;
      this.listeners.forEach((l) => l(this.state));
      return;
    }
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.listeners.forEach((l) => l(this.state));
    }, 250); // ~4 screen updates per second are enough and save battery
  }

  // ---- engine lifecycle ---------------------------------------------------------------

  async startEngine(forced?: EngineFlavorId) {
    this.disposeEngine();
    let flavor = forced ?? chooseFlavor(this.settings.engineFlavor);
    // In automatic mode, remember a build that already hung on this device and skip it.
    const fb = this.settings.engineFlavor === 'auto' ? storedFallback() : null;
    if (!forced && fb && (flavor === 'full' || (flavor === 'full-single' && fb === 'lite-single'))) flavor = fb;
    this.set({ engineStatus: 'loading', error: null, loadProgress: null, flavor }, true);
    try {
      const loaded = await loadEngine(flavor, (p) => this.set({ loadProgress: p }));
      this.loaded = loaded;
      const engine = new EngineController(workerTransport(loaded.worker));
      engine.onError = (err) => this.set({ engineStatus: 'error', error: `Engine-Fehler: ${err}`, searching: false }, true);
      const id = await engine.init();
      this.engine = engine;
      await this.applyEngineOptions();
      this.set(
        {
          engineStatus: 'ready',
          engineName: id.name,
          flavorNet: loaded.info.net,
          threadsSupported: loaded.info.threads,
          loadProgress: null,
        },
        true,
      );
      if (this.state.fen) this.analyze(this.state.fen, true);
    } catch (e) {
      this.disposeEngine();
      this.set({ engineStatus: 'error', error: (e as Error).message, searching: false }, true);
    }
  }

  private async applyEngineOptions() {
    if (!this.engine) return;
    const s = this.settings;
    const threads = this.loaded?.info.threads ? s.threads : 1;
    await this.engine.setOptions({ Threads: threads, Hash: s.hashMb, MultiPV: s.multipv, UCI_ShowWDL: 'false' });
  }

  private disposeEngine() {
    this.gen++;
    this.clearWatchdog();
    this.engine?.quit();
    this.engine = null;
    this.loaded?.dispose();
    this.loaded = null;
  }

  private clearWatchdog() {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = null;
  }

  /** Arms the hang detector for a search of generation `gen`. */
  private armWatchdog(gen: number) {
    this.clearWatchdog();
    this.watchdog = setTimeout(() => {
      this.watchdog = null;
      if (gen !== this.gen || !this.engine) return;
      // Background tabs are throttled – only judge while the page is visible.
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        this.armWatchdog(gen);
        return;
      }
      void this.fallBack();
    }, WATCHDOG_MS);
  }

  /** The current build gave no output: switch to the next simpler one. */
  private async fallBack() {
    const cur = this.state.flavor;
    const next = cur ? NEXT_FLAVOR[cur] : null;
    if (!next) {
      this.disposeEngine();
      this.set({ engineStatus: 'error', searching: false, error: 'Stockfish liefert auf diesem Gerät keine Ergebnisse.' }, true);
      return;
    }
    if (this.settings.engineFlavor === 'auto') {
      try {
        localStorage.setItem(FALLBACK_KEY, next);
      } catch {
        /* ignore */
      }
    }
    const notice =
      next === 'full-single'
        ? 'Die Mehrkern-Engine hat auf diesem Gerät nicht geantwortet – es läuft jetzt die Einkern-Variante.'
        : 'Die große Engine hat auf diesem Gerät nicht geantwortet – es läuft jetzt Stockfish 19 Lite (kleineres Netz).';
    this.disposeEngine();
    this.set({ notice }, true);
    await this.startEngine(next);
  }

  async restartEngine() {
    await this.startEngine();
  }

  async updateSettings(next: Settings) {
    const prev = this.settings;
    this.settings = next;
    if (prev.engineFlavor !== next.engineFlavor) {
      try {
        localStorage.removeItem(FALLBACK_KEY); // explicit choice: forget the automatic fallback
      } catch {
        /* ignore */
      }
      this.set({ notice: null });
      await this.startEngine();
      return;
    }
    const engineOpts = prev.threads !== next.threads || prev.hashMb !== next.hashMb;
    const searchOpts =
      prev.multipv !== next.multipv ||
      prev.limitMode !== next.limitMode ||
      prev.depth !== next.depth ||
      prev.movetimeMs !== next.movetimeMs ||
      prev.sacrificeIntensity !== next.sacrificeIntensity ||
      prev.showTraps !== next.showTraps ||
      prev.sacrificeTriggerDepth !== next.sacrificeTriggerDepth ||
      prev.style.aggression !== next.style.aggression ||
      prev.style.includePawnSacrifices !== next.style.includePawnSacrifices;
    if (engineOpts && this.engine) {
      this.gen++;
      await this.applyEngineOptions().catch(() => {});
    }
    if ((engineOpts || searchOpts) && this.state.fen) {
      if (prev.multipv !== next.multipv || engineOpts) this.lineCache.clear();
      this.analyze(this.state.fen, true);
    }
  }

  // ---- analysis -------------------------------------------------------------------------

  /** Enables/disables background analysis (e.g. while the analysis display is hidden). */
  setActive(active: boolean) {
    if (this.active === active) return;
    this.active = active;
    if (!active) {
      this.gen++;
      this.engine?.stop();
      this.set({ searching: false, phase: 'idle' }, true);
    } else if (this.state.fen && !this.state.paused) this.analyze(this.state.fen, true);
  }

  /** Pauses the engine while the app is in the background or has not been touched for a while. */
  setAway(away: boolean) {
    if (this.away === away) return;
    this.away = away;
    if (away) {
      const settled = this.state.phase === 'done';
      this.gen++;
      this.engine?.stop();
      this.set({ away, searching: false, phase: settled ? 'done' : 'idle' }, true);
    } else {
      this.set({ away }, true);
      if (this.state.fen && !this.state.paused && this.active && this.state.phase !== 'done') this.analyze(this.state.fen, true);
    }
  }

  /** "Weiterrechnen": keep searching the current position without the settle rule. */
  continueSearch() {
    if (!this.state.fen) return;
    this.unlimitedKey = positionKey(this.state.fen);
    this.set({ settled: false }, true);
    this.analyze(this.state.fen, true);
  }

  pause() {
    this.gen++;
    this.engine?.stop();
    this.set({ paused: true, searching: false }, true);
  }

  resume() {
    this.set({ paused: false }, true);
    if (this.state.fen) this.analyze(this.state.fen, true);
  }

  analyze(fen: string, force = false) {
    if (!force && fen === this.state.fen && (this.state.searching || this.state.phase === 'done')) return;
    const gen = ++this.gen;
    const key = positionKey(fen);
    const cached = this.lineCache.get(key);
    const changed = fen !== this.state.fen;
    const traps = this.settings.showTraps ? this.trapMemo.get(key) : undefined;
    this.set(
      {
        fen,
        lines: cached ?? (changed ? [] : this.state.lines),
        linesFromCache: !!cached,
        facts: changed ? null : this.state.facts,
        sacrifices: changed ? [] : this.state.sacrifices,
        sacProgress: { checked: 0, total: 0 },
        sacDone: changed ? false : this.state.sacDone,
        traps: traps ?? [],
        trapsDone: !!traps,
        settled: false,
        phase: 'main',
      },
      true,
    );
    this.client
      .facts(fen)
      .then((facts) => {
        if (gen === this.gen || this.state.fen === fen) {
          this.set({ facts });
          this.updateMultiPvSacrifices(fen);
        }
      })
      .catch(() => {});
    if (!this.engine || this.state.paused || !this.active || this.away) {
      this.set({ searching: false }, true);
      return;
    }
    const c = new Chess(fen);
    if (c.moves().length === 0) {
      this.engine.stop();
      this.set({ lines: [], searching: false, phase: 'done' }, true);
      return;
    }
    this.runPosition(gen, fen).catch((e) => {
      if (gen === this.gen) this.set({ searching: false, error: (e as Error).message }, true);
    });
  }

  private async runPosition(gen: number, fen: string) {
    const s = this.settings;
    const engine = this.engine!;
    const base: SearchParams = { fen, multipv: s.multipv };
    const main: SearchParams =
      s.limitMode === 'depth' ? { ...base, depth: s.depth } : s.limitMode === 'time' ? { ...base, movetime: s.movetimeMs } : { ...base, infinite: true };
    let extrasStarted = s.sacrificeIntensity === 'off' && !s.showTraps;
    let lastDepth = 0;
    const started = Date.now();
    const history: DepthSample[] = [];
    const settleRule = s.limitMode === 'infinite' && this.unlimitedKey !== positionKey(fen);
    let settling = false;
    const onInfo = (lines: EngineLine[]) => {
      if (gen !== this.gen) return;
      this.clearWatchdog();
      // Only show complete, exact lines: drop bound-only updates of a line if we already have it.
      const merged = lines.filter((l) => !l.bound || !this.state.lines.some((o) => o.multipv === l.multipv));
      const byPv = new Map(this.state.linesFromCache ? [] : this.state.lines.map((l) => [l.multipv, l]));
      for (const l of merged) byPv.set(l.multipv, l);
      const next = [...byPv.values()].filter((l) => l.multipv <= s.multipv).sort((a, b) => a.multipv - b.multipv);
      this.set({ lines: next, linesFromCache: false, searching: true });
      const d = next[0]?.depth ?? 0;
      if (d > lastDepth) {
        lastDepth = d;
        this.lineCache.set(positionKey(fen), next);
        if (this.lineCache.size > 400) this.lineCache.delete(this.lineCache.keys().next().value!);
        this.updateMultiPvSacrifices(fen);
        if (next[0]?.pv[0]) history.push({ depth: d, move: next[0].pv[0], cp: scoreToCp(next[0].score) });
        // Battery saver: stop once the result has settled (only after traps and sacrifices).
        if (settleRule && extrasStarted && !settling && this.state.phase === 'main' && isSettled(history, Date.now() - started)) {
          settling = true;
          this.set({ settled: true }, true);
          void engine.stop();
          return;
        }
      }
      // In infinite mode the trap and sacrifice phases interrupt the main search once it is deep enough.
      if (!extrasStarted && s.limitMode === 'infinite' && d >= s.sacrificeTriggerDepth) {
        extrasStarted = true;
        this.runExtras(gen, fen).then(() => {
          if (gen === this.gen) {
            this.set({ sacDone: true });
            this.set({ phase: 'main', searching: true });
            engine.search(main, onInfo).then((r) => this.onMainDone(gen, r.cancelled));
          }
        });
      }
    };
    this.set({ searching: true, phase: 'main' }, true);
    this.armWatchdog(gen);
    const r = await engine.search(main, onInfo);
    if (gen === this.gen) this.clearWatchdog();
    if (gen !== this.gen || r.cancelled) return;
    if (!extrasStarted) {
      extrasStarted = true;
      await this.runExtras(gen, fen);
      if (gen === this.gen) this.set({ sacDone: true });
    }
    this.onMainDone(gen, false);
  }

  private onMainDone(gen: number, cancelled: boolean) {
    if (gen !== this.gen || cancelled) return;
    this.set({ searching: false, phase: 'done' }, true);
  }

  /** Classifies sacrifices that already appear in the MultiPV list (no extra engine time). */
  private updateMultiPvSacrifices(fen: string) {
    const facts = this.state.facts;
    if (!facts || this.state.fen !== fen || !this.state.lines.length) return;
    const style = this.settings.style;
    const cands = selectSacrificeCandidates(facts, style);
    const t = thresholdsFor(style);
    const best = this.state.lines[0]?.score ?? null;
    const fromLines: SacrificeResult[] = [];
    for (const line of this.state.lines) {
      const cand = cands.find((c) => c.uci === line.pv[0]);
      if (!cand) continue;
      const practical = practicalFeatures(fen, line.pv);
      const alternative = this.state.lines.find((l) => l.pv[0] !== line.pv[0])?.score ?? null;
      const cls = classifySacrifice({ score: line.score, best, materialLoss: cand.materialLoss, practical, t, alternative });
      fromLines.push({
        uci: cand.uci,
        san: cand.san,
        materialLoss: cand.materialLoss,
        kind: cand.kind,
        score: line.score,
        depth: line.depth,
        pv: line.pv,
        bestScore: best,
        practical,
        stage: 'deep',
        ...cls,
      });
    }
    const extra = this.state.sacrifices.filter((r) => !this.state.lines.some((l) => l.pv[0] === r.uci));
    this.set({ sacrifices: [...fromLines, ...extra] });
  }

  private async runExtras(gen: number, fen: string) {
    await this.runTrapPhase(gen, fen);
    if (gen === this.gen) await this.runSacrificePhase(gen, fen);
  }

  private async runTrapPhase(gen: number, fen: string) {
    const best = this.state.lines[0]?.score;
    if (!this.settings.showTraps || this.state.trapsDone || !this.engine || !best) return;
    const facts = this.state.facts ?? (await this.client.facts(fen).catch(() => null));
    if (!facts || gen !== this.gen) return;
    this.set({ phase: 'trap' }, true);
    const engine = this.engine;
    const found = await findTraps({
      fen,
      facts,
      best,
      // Never start a search for a position the user has already left.
      search: (p) => (gen === this.gen ? engine.search(p) : Promise.resolve({ bestmove: null, lines: [], stopped: true, cancelled: true })),
      onProgress: (traps) => gen === this.gen && this.set({ traps }),
    });
    if (!found || gen !== this.gen) return;
    this.trapMemo.set(positionKey(fen), found);
    if (this.trapMemo.size > 400) this.trapMemo.delete(this.trapMemo.keys().next().value!);
    this.set({ traps: found, trapsDone: true });
  }

  private async runSacrificePhase(gen: number, fen: string) {
    const intensity = this.settings.sacrificeIntensity;
    if (intensity === 'off' || !this.engine) return;
    const budget = SACRIFICE_BUDGET[intensity];
    const style = this.settings.style;
    const t = thresholdsFor(style);
    let facts = this.state.facts;
    if (!facts) facts = await this.client.facts(fen).catch(() => null);
    if (!facts || gen !== this.gen) return;
    const inMultiPv = new Set(this.state.lines.map((l) => l.pv[0]));
    const candidates = selectSacrificeCandidates(facts, style)
      .filter((c) => !inMultiPv.has(c.uci))
      .slice(0, budget.maxCandidates);
    if (!candidates.length) return;
    this.set({ phase: 'sacrifice', sacProgress: { checked: 0, total: candidates.length } }, true);
    const key = positionKey(fen);
    const best = this.state.lines[0]?.score ?? null;
    const results: SacrificeResult[] = [];
    const publish = () => {
      const fromLines = this.state.sacrifices.filter((r) => this.state.lines.some((l) => l.pv[0] === r.uci));
      this.set({ sacrifices: [...fromLines, ...results], sacProgress: { checked: results.length, total: candidates.length } });
    };
    for (const cand of candidates) {
      if (gen !== this.gen) return;
      const cacheKey = `v2|${key}|${cand.uci}|${intensity}|${style.aggression}`; // v2: brilliant rule revised
      const cached = this.sacMemo.get(cacheKey) ?? (await getCachedSacrifice(cacheKey).catch(() => undefined));
      if (cached) {
        results.push(cached);
        publish();
        continue;
      }
      // Step 3: short forced search – is there an immediate refutation?
      const quick = await this.engine!.search({ fen, multipv: 1, movetime: budget.quickMs, searchmoves: [cand.uci] });
      if (quick.cancelled || gen !== this.gen) return;
      const ql = quick.lines.find((l) => l.pv[0] === cand.uci) ?? quick.lines[0];
      if (!ql) continue;
      let result: SacrificeResult;
      if (isImmediatelyRefuted(ql.score, best, t)) {
        const sans = uciLineToSan(fen, ql.pv, 2);
        const practical = practicalFeatures(fen, ql.pv);
        result = {
          uci: cand.uci,
          san: cand.san,
          materialLoss: cand.materialLoss,
          kind: cand.kind,
          score: ql.score,
          depth: ql.depth,
          pv: ql.pv,
          bestScore: best,
          practical,
          stage: 'quick',
          classification: 'unsound',
          evalLossCp: best ? Math.max(0, scoreToCp(best) - scoreToCp(ql.score)) : 0,
          reason: 'Sofortige taktische Widerlegung gefunden.',
          refutation: sans[1],
        };
      } else {
        // Step 4: deeper forced search for the candidate.
        const deep = await this.engine!.search({ fen, multipv: 1, movetime: budget.deepMs, searchmoves: [cand.uci] });
        if (deep.cancelled || gen !== this.gen) return;
        const dl = deep.lines.find((l) => l.pv[0] === cand.uci) ?? deep.lines[0] ?? ql;
        const practical = practicalFeatures(fen, dl.pv);
        const cls = classifySacrifice({ score: dl.score, best, materialLoss: cand.materialLoss, practical, t });
        result = {
          uci: cand.uci,
          san: cand.san,
          materialLoss: cand.materialLoss,
          kind: cand.kind,
          score: dl.score,
          depth: dl.depth,
          pv: dl.pv,
          bestScore: best,
          practical,
          stage: 'deep',
          ...cls,
          refutation: cls.classification === 'unsound' ? uciLineToSan(fen, dl.pv, 2)[1] : undefined,
        };
      }
      this.sacMemo.set(cacheKey, result);
      putCachedSacrifice(cacheKey, result).catch(() => {});
      results.push(result);
      publish();
    }
  }

  dispose() {
    this.disposeEngine();
    this.client.terminate();
    this.listeners.clear();
  }
}
