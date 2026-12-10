import { formatSanLine, uciLineToSan } from '../../chess/position';
import { formatScore, toWhite } from '../../engine/uci';
import { TAG_LABELS } from '../../analysis/classification/tags';
import type { Color, EngineLine, MoveTag } from '../../types';
import type { Settings } from '../../settings/settings';

export interface LineView {
  line: EngineLine;
  tags: MoveTag[];
  kindColor: string;
}

/** MultiPV candidates in Stockfish's objective order. Tags are shown separately. */
export function EngineLines({ fen, turn, views, settings, onPlay, stale }: { fen: string; turn: Color; views: LineView[]; settings: Settings; onPlay: (uci: string) => void; stale: boolean }) {
  if (!views.length) return <p className="muted small">Noch keine Engine-Ausgabe für diese Stellung.</p>;
  return (
    <ol className={'lines' + (stale ? ' stale' : '')}>
      {views.map(({ line, tags, kindColor }) => {
        const sans = uciLineToSan(fen, line.pv, 14);
        const white = toWhite(line.score, turn);
        return (
          <li key={line.multipv} className="line">
            <button className="line-move" style={{ borderColor: kindColor }} onClick={() => onPlay(line.pv[0])} title="Zug spielen">
              <span className={'score ' + (white.value > 0 ? 'pos' : white.value < 0 ? 'neg' : '')}>
                {formatScore(white)}
                {line.bound && <sup>{line.bound === 'lower' ? '≥' : '≤'}</sup>}
              </span>
              <span className="san">{sans[0] ?? line.pv[0]}</span>
            </button>
            <div className="line-body">
              <div className="tags">
                <span className="tag depth">d{line.depth}</span>
                {tags.map((t) => (
                  <span key={t} className="tag" style={{ background: settings.arrowColors[t] }}>
                    {TAG_LABELS[t]}
                  </span>
                ))}
              </div>
              <div className="pv">{formatSanLine(fen, sans)}</div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
