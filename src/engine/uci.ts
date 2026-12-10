import type { Color, EngineLine, Score } from '../types';

/** Parses a UCI "info" line. Returns null for info lines without a score/pv (e.g. currmove). */
export function parseInfo(line: string): EngineLine | null {
  if (!line.startsWith('info ')) return null;
  const t = line.split(/\s+/);
  const out: Partial<EngineLine> & { pv?: string[] } = { multipv: 1 };
  let score: Score | undefined;
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth':
        out.depth = +t[++i];
        break;
      case 'seldepth':
        out.seldepth = +t[++i];
        break;
      case 'multipv':
        out.multipv = +t[++i];
        break;
      case 'nodes':
        out.nodes = +t[++i];
        break;
      case 'nps':
        out.nps = +t[++i];
        break;
      case 'time':
        out.time = +t[++i];
        break;
      case 'score': {
        const kind = t[++i];
        const value = +t[++i];
        if (kind === 'cp' || kind === 'mate') score = { type: kind, value };
        if (t[i + 1] === 'lowerbound') {
          out.bound = 'lower';
          i++;
        } else if (t[i + 1] === 'upperbound') {
          out.bound = 'upper';
          i++;
        }
        break;
      }
      case 'pv':
        out.pv = t.slice(i + 1).filter(Boolean);
        i = t.length;
        break;
      case 'string':
        return null;
      default:
        break;
    }
  }
  if (!score || out.depth == null || !out.pv || out.pv.length === 0) return null;
  return { ...(out as EngineLine), score };
}

export function parseBestMove(line: string): { bestmove: string | null; ponder?: string } | null {
  const m = line.match(/^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/);
  if (!m) return null;
  return { bestmove: m[1] === '(none)' ? null : m[1], ponder: m[2] };
}

const MATE_CP = 100000;

/** Converts a score to a sortable centipawn number (mate scores dominate). */
export function scoreToCp(s: Score): number {
  if (s.type === 'cp') return s.value;
  if (s.value === 0) return -MATE_CP; // side to move is mated
  return s.value > 0 ? MATE_CP - s.value : -MATE_CP - s.value;
}

/** Engine scores are relative to the side to move; this flips them to White's view. */
export function toWhite(s: Score, turn: Color): Score {
  return turn === 'w' ? s : { type: s.type, value: -s.value };
}

/** Negates a score (perspective change after one ply). */
export function negate(s: Score): Score {
  return { type: s.type, value: -s.value };
}

/** Formats a White-perspective score: "+0.45", "-1.20", "0.00", "M3", "-M2". */
export function formatScore(white: Score): string {
  if (white.type === 'mate') {
    if (white.value === 0) return '#';
    return white.value > 0 ? `M${white.value}` : `-M${-white.value}`;
  }
  const v = white.value / 100;
  if (Math.abs(v) < 0.005) return '0.00';
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
}

/** Winning-chance style mapping for the evaluation bar (0..1, White share). */
export function whiteShare(white: Score): number {
  if (white.type === 'mate') return white.value > 0 ? 1 : white.value < 0 ? 0 : 0.5;
  const cp = Math.max(-2000, Math.min(2000, white.value));
  // Logistic curve similar to common win-probability models.
  return 1 / (1 + Math.exp(-0.00368208 * cp));
}
