import { EvalBar } from './EvalBar';
import { describeEval } from '../../analysis/classification/verbal';
import type { MoveCharacter } from '../../analysis/classification/character';
import type { Color, Score } from '../../types';

/**
 * Block under the notation when the analysis is visible: vertical evaluation bar, the
 * score from the bottom player's point of view with a verbal assessment, and what the
 * last move did (offensive / defensive / positional …).
 */
export function EvalSummary({ white, orientation, matedSide, gameOverText, depth, character, lastSan, status }: {
  white: Score | null;
  orientation: Color;
  matedSide: Color | null;
  gameOverText: string | null;
  depth?: number;
  character: MoveCharacter | null;
  lastSan: string | null;
  status: string;
}) {
  let headline: string;
  if (gameOverText) {
    headline = matedSide ? `${gameOverText} – ${matedSide === 'w' ? 'Schwarz' : 'Weiß'} gewinnt` : gameOverText;
  } else if (white) {
    const { score, verdict } = describeEval(white, orientation);
    headline = `${score}, ${verdict}`;
  } else {
    headline = 'Bewertung folgt …';
  }
  return (
    <section className="eval-summary" aria-live="polite">
      <div className="eval-summary-bar">
        <EvalBar white={white} orientation={orientation} matedSide={matedSide} depth={depth} />
      </div>
      <div className="eval-summary-text">
        <div className="eval-headline">{headline}</div>
        {character && lastSan && (
          <div className="eval-last">
            Letzter Zug war: <strong className={'char char-' + character.kind}>{character.label}</strong>
            <span className="muted"> ({lastSan} {character.detail})</span>
          </div>
        )}
        <div className="eval-status muted small">{status}</div>
      </div>
    </section>
  );
}
