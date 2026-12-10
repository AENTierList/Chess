import { formatScore } from '../../engine/uci';
import type { Color, Score } from '../../types';

const NAME: Record<Color, string> = { w: 'Weiß', b: 'Schwarz' };

/**
 * Turns a Stockfish score (White's perspective) into the text shown under the board:
 * the number from the point of view of the side at the BOTTOM of the board, and a verbal
 * assessment that names the colour explicitly.
 */
export function describeEval(white: Score, bottom: Color): { score: string; verdict: string } {
  const own: Score = bottom === 'w' ? white : { type: white.type, value: -white.value };
  const score = formatScore(own);
  if (white.type === 'mate') {
    if (white.value === 0) return { score, verdict: 'Matt' };
    const winner: Color = white.value > 0 ? 'w' : 'b';
    const n = Math.abs(white.value);
    return { score, verdict: `${NAME[winner]} setzt in ${n} ${n === 1 ? 'Zug' : 'Zügen'} matt` };
  }
  const cp = white.value;
  const side = NAME[cp > 0 ? 'w' : 'b'];
  const a = Math.abs(cp);
  let verdict: string;
  if (a <= 25) verdict = 'Stellung ist ausgeglichen';
  else if (a <= 70) verdict = `Leicht besser für ${side}`;
  else if (a <= 150) verdict = `Besser für ${side}`;
  else if (a <= 300) verdict = `Deutlich besser für ${side}`;
  else if (a <= 600) verdict = `Erheblich besser für ${side}`;
  else verdict = `${side} steht auf Gewinn`;
  return { score, verdict };
}
