import { formatScore, whiteShare } from '../../engine/uci';
import type { Color, Score } from '../../types';

/**
 * Vertical evaluation bar. `white` is the Stockfish score converted to White's perspective
 * (+ = White better). The bar is drawn from the viewer's side: with the board flipped,
 * Black's share is at the bottom.
 */
export function EvalBar({ white, orientation, matedSide, depth }: { white: Score | null; orientation: Color; matedSide?: Color | null; depth?: number }) {
  let share = 0.5;
  let label = '–';
  if (matedSide) {
    share = matedSide === 'b' ? 1 : 0;
    label = matedSide === 'b' ? '1-0' : '0-1';
  } else if (white) {
    share = whiteShare(white);
    label = formatScore(white);
  }
  const bottomShare = orientation === 'w' ? share : 1 - share;
  const whiteAdvantage = share >= 0.5;
  const labelAtBottom = orientation === 'w' ? whiteAdvantage : !whiteAdvantage;
  return (
    <div className="evalbar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label={`Bewertung ${label}`} title={depth ? `${label} (Tiefe ${depth})` : label}>
      <div className={`evalbar-fill ${orientation === 'w' ? 'white' : 'black'}`} style={{ height: `${bottomShare * 100}%` }} />
      <span className={`evalbar-label ${labelAtBottom ? 'bottom' : 'top'} ${whiteAdvantage ? 'on-white' : 'on-black'}`}>{label}</span>
    </div>
  );
}
