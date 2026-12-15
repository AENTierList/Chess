import type { ArrowKind } from '../types';

export type SacrificeIntensity = 'off' | 'low' | 'medium' | 'high';

export interface StyleProfile {
  /** 0 = solid, 100 = maximal aggressive. Only affects the practical classification. */
  aggression: number;
  includePawnSacrifices: boolean;
}

/** bump when the default arrow priority changes, so stored lists are migrated */
export const ARROW_PRIORITY_REV = 2;

export interface Settings {
  version: 1;
  // engine
  engineFlavor: 'auto' | 'full' | 'lite';
  threads: number;
  hashMb: number;
  multipv: number;
  /** 'infinite' or a fixed depth / time limit */
  limitMode: 'infinite' | 'depth' | 'time';
  depth: number;
  movetimeMs: number;
  analyzeWhenHidden: boolean;
  // display
  analysisOn: boolean;
  showArrows: boolean;
  showBookArrows: boolean;
  showSacrificeArrows: boolean;
  /** search for traps and show them */
  showTraps: boolean;
  maxArrows: number;
  arrowColors: Record<ArrowKind, string>;
  arrowPriority: ArrowKind[];
  /** revision of the default priority the stored list was based on */
  arrowPriorityRev: number;
  showCoordinates: boolean;
  /** swap the places of "Game" and "Reset" in the bottom bar (e.g. for left-handers) */
  swapGameReset: boolean;
  // hints
  hintLimit: number; // 0 = unlimited
  // sacrifice analysis
  sacrificeIntensity: SacrificeIntensity;
  sacrificeTriggerDepth: number;
  style: StyleProfile;
  // books
  enabledBooks: Record<string, boolean>;
}

export const ARROW_LABELS: Record<ArrowKind, string> = {
  brilliant: 'Brilliant',
  best: 'Bester Zug',
  trap: 'Falle',
  sacrifice: 'Opfer',
  book: 'Buch',
  candidate: 'Kandidat',
};

const hc = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
const mobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  engineFlavor: 'auto',
  threads: Math.max(1, Math.min(4, hc - 1)),
  hashMb: mobile ? 32 : 128,
  multipv: 5,
  limitMode: 'infinite',
  depth: 24,
  movetimeMs: 5000,
  analyzeWhenHidden: true,
  analysisOn: true,
  showArrows: true,
  showBookArrows: true,
  showSacrificeArrows: true,
  showTraps: true,
  swapGameReset: false,
  maxArrows: 6,
  arrowColors: {
    brilliant: '#1fd1e6',
    best: '#3d7fff',
    trap: '#f2c230',
    sacrifice: '#a35cff',
    book: '#9a6a3c',
    candidate: '#8a93a6',
  },
  // Book moves rank above the engine's best move (owner's preference).
  arrowPriority: ['brilliant', 'sacrifice', 'book', 'best', 'trap', 'candidate'],
  arrowPriorityRev: ARROW_PRIORITY_REV,
  showCoordinates: true,
  hintLimit: 0,
  sacrificeIntensity: 'medium',
  sacrificeTriggerDepth: 14,
  style: { aggression: 60, includePawnSacrifices: true },
  enabledBooks: { main: true, gambit: true, trap: true },
};

export const SACRIFICE_BUDGET: Record<Exclude<SacrificeIntensity, 'off'>, { maxCandidates: number; quickMs: number; deepMs: number }> = {
  low: { maxCandidates: 3, quickMs: 250, deepMs: 900 },
  medium: { maxCandidates: 6, quickMs: 300, deepMs: 1500 },
  high: { maxCandidates: 12, quickMs: 400, deepMs: 2500 },
};

const KEY = 'schach-analyse.settings.v1';

const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);

/** Merges stored values over defaults and clamps everything into valid ranges. */
export function sanitizeSettings(raw: Partial<Settings> | null | undefined): Settings {
  const d = DEFAULT_SETTINGS;
  const s = { ...d, ...(raw ?? {}) } as Settings;
  s.threads = clamp(s.threads, 1, Math.max(1, hc), d.threads);
  s.hashMb = clamp(s.hashMb, 1, 1024, d.hashMb);
  s.multipv = clamp(s.multipv, 1, 10, d.multipv);
  s.depth = clamp(s.depth, 1, 99, d.depth);
  s.movetimeMs = clamp(s.movetimeMs, 100, 600000, d.movetimeMs);
  s.maxArrows = clamp(s.maxArrows, 1, 15, d.maxArrows);
  s.hintLimit = clamp(s.hintLimit, 0, 999, d.hintLimit);
  s.sacrificeTriggerDepth = clamp(s.sacrificeTriggerDepth, 6, 40, d.sacrificeTriggerDepth);
  if (!['auto', 'full', 'lite'].includes(s.engineFlavor)) s.engineFlavor = d.engineFlavor;
  if (!['infinite', 'depth', 'time'].includes(s.limitMode)) s.limitMode = d.limitMode;
  if (!['off', 'low', 'medium', 'high'].includes(s.sacrificeIntensity)) s.sacrificeIntensity = d.sacrificeIntensity;
  // The yellow "tactical" arrows were replaced by traps: carry over a stored colour and rank.
  const { tactical, ...colors } = (raw?.arrowColors ?? {}) as Record<string, string>;
  s.arrowColors = { ...d.arrowColors, ...(tactical ? { trap: tactical } : {}), ...colors };
  // Lists saved under an older default revision are reset to the current default.
  const current = raw?.arrowPriorityRev === ARROW_PRIORITY_REV;
  const prio = current && Array.isArray(raw?.arrowPriority) ? raw!.arrowPriority.map((k) => ((k as string) === 'tactical' ? 'trap' : k)).filter((k) => k in d.arrowColors) : [];
  s.arrowPriorityRev = ARROW_PRIORITY_REV;
  s.arrowPriority = [...new Set([...prio, ...d.arrowPriority])] as Settings['arrowPriority'];
  s.style = { ...d.style, ...(raw?.style ?? {}) };
  s.style.aggression = clamp(s.style.aggression, 0, 100, d.style.aggression);
  s.enabledBooks = { ...d.enabledBooks, ...(raw?.enabledBooks ?? {}) };
  s.version = 1;
  return s;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return sanitizeSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitizeSettings(null);
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable (private mode) – settings stay in memory */
  }
}
