import type { ArrowKind, Color } from '../../types';
import { squareToXY } from '../../chess/position';

export interface ArrowSpec {
  uci: string;
  kind: ArrowKind;
  color: string;
  /** second colour for the rear half of the arrow (a move that is two things at once) */
  tailColor?: string;
  /** 1 = most important */
  rank: number;
  label?: string;
  /** fixed opacity instead of one derived from the rank */
  opacity?: number;
}

export interface ArrowGeometry extends Omit<ArrowSpec, 'opacity'> {
  /** path in board units (0..8), already including offsets */
  points: { x: number; y: number }[];
  width: number;
  opacity: number;
  headSize: number;
}

/** The first half of a path, measured along its length. */
export function firstHalf(points: { x: number; y: number }[]): { x: number; y: number }[] {
  const seg = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = seg.reduce((a, b) => a + b, 0) / 2;
  const out = [points[0]];
  for (let i = 0; i < seg.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (seg[i] >= left) {
      const t = seg[i] ? left / seg[i] : 0;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      break;
    }
    out.push(b);
    left -= seg[i];
  }
  return out;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

const isKnightMove =(dx: number, dy: number) => (Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1);

/**
 * Converts arrow specs to drawable geometry in board units. Arrows sharing a destination
 * square get shortened/offset heads so they do not hide each other; identical moves are
 * merged (first spec wins). Knight moves are drawn as an L to stay readable.
 */
export function layoutArrows(specs: ArrowSpec[], orientation: Color): ArrowGeometry[] {
  const seen = new Set<string>();
  const unique = specs.filter((s) => {
    const k = s.uci.slice(0, 4);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const byTarget = new Map<string, number>();
  // Arrows leaving the same square in the same direction (e.g. c7c6 and c7c5) would lie
  // exactly on top of each other: spread them sideways.
  const dirKey = (s: ArrowSpec) => {
    const a = squareToXY(s.uci.slice(0, 2), orientation);
    const b = squareToXY(s.uci.slice(2, 4), orientation);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const g = gcd(Math.abs(dx), Math.abs(dy)) || 1;
    return `${s.uci.slice(0, 2)}:${dx / g},${dy / g}`;
  };
  const groups = new Map<string, ArrowSpec[]>();
  for (const s of unique) {
    const k = dirKey(s);
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  const result: ArrowGeometry[] = [];
  for (const s of unique) {
    const group = groups.get(dirKey(s))!;
    const lateral = group.length > 1 ? (group.indexOf(s) - (group.length - 1) / 2) * 0.22 : 0;
    const from = squareToXY(s.uci.slice(0, 2), orientation);
    const to = squareToXY(s.uci.slice(2, 4), orientation);
    const fx = from.x + 0.5;
    const fy = from.y + 0.5;
    let tx = to.x + 0.5;
    let ty = to.y + 0.5;
    const target = s.uci.slice(2, 4);
    const nAtTarget = byTarget.get(target) ?? 0;
    byTarget.set(target, nAtTarget + 1);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const points: { x: number; y: number }[] = [{ x: fx, y: fy }];
    if (isKnightMove(dx, dy)) {
      // L-shape: long leg first.
      const corner = Math.abs(dx) > Math.abs(dy) ? { x: tx, y: fy } : { x: fx, y: ty };
      points.push(corner);
    }
    // Stop the head before the square centre; later arrows to the same square stop earlier
    // so heads stack instead of overlapping completely.
    const last = points[points.length - 1];
    const len = Math.hypot(tx - last.x, ty - last.y) || 1;
    const shorten = 0.28 + nAtTarget * 0.14;
    tx -= ((tx - last.x) / len) * Math.min(shorten, len * 0.6);
    ty -= ((ty - last.y) / len) * Math.min(shorten, len * 0.6);
    points.push({ x: tx, y: ty });
    if (lateral) {
      const first = points[0];
      const second = points[1];
      const l = Math.hypot(second.x - first.x, second.y - first.y) || 1;
      const nx = -(second.y - first.y) / l;
      const ny = (second.x - first.x) / l;
      for (const p of points) {
        p.x += nx * lateral;
        p.y += ny * lateral;
      }
    }
    // Plain engine candidates are only a hint: thin and faint, so they do not look like advice.
    const faint = s.kind === 'candidate';
    const width = faint ? 0.095 : Math.max(0.07, 0.2 - (s.rank - 1) * 0.025);
    const opacity = s.opacity !== undefined ? s.opacity : faint ? 0.45 : Math.max(0.45, 0.95 - (s.rank - 1) * 0.08);
    result.push({ ...s, points, width, headSize: width * 2.4, opacity });
  }
  // Draw least important first so the best arrows end up on top.
  return result.sort((a, b) => b.rank - a.rank);
}
