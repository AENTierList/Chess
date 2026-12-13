import { formatSanLine, uciLineToSan } from '../../chess/position';
import { formatScore, toWhite } from '../../engine/uci';
import type { Color, TrapResult } from '../../types';
import type { Settings } from '../../settings/settings';

/** Traps of the position: the move, the only good reply and what happens otherwise. */
export function TrapPanel({ fen, turn, traps, phase, done, settings, onPlay }: {
  fen: string;
  turn: Color;
  traps: TrapResult[];
  phase: string;
  done: boolean;
  settings: Settings;
  onPlay: (uci: string) => void;
}) {
  if (!settings.showTraps) return <p className="muted small">Die Fallensuche ist in den Einstellungen ausgeschaltet.</p>;
  if (!traps.length) return <p className="muted small">{done ? 'Keine Falle in dieser Stellung.' : phase === 'trap' ? 'Suche Fallen …' : `Die Fallensuche startet ab Tiefe ${settings.sacrificeTriggerDepth} bzw. nach Ende der Suche.`}</p>;
  return (
    <ul className="sac-list">
      {traps.map((t) => (
        <li key={t.uci} className="sac">
          <button className="line-move" style={{ borderColor: settings.arrowColors.trap }} onClick={() => onPlay(t.uci)} title="Zug spielen">
            <span className="score">{formatScore(toWhite(t.score, turn))}</span>
            <span className="san">{t.san}</span>
          </button>
          <div className="line-body">
            <div className="tags">
              <span className="tag" style={{ background: settings.arrowColors.trap }}>Falle</span>
              {t.risky && <span className="tag ghost">Riskant</span>}
              <span className="tag depth">d{t.depth}</span>
            </div>
            <div className="small">
              Nur {t.replySan} hält ({formatScore(toWhite(t.score, turn))}). Nach jedem anderen Zug {formatScore(toWhite(t.wrongScore, turn))} oder noch besser für dich.
            </div>
            <div className="small muted">{t.lossCp === 0 ? 'So gut wie der beste Zug.' : `Kostet ${(t.lossCp / 100).toFixed(2)}, wenn der Gegner die Antwort findet.`}</div>
            <div className="pv">{formatSanLine(fen, uciLineToSan(fen, t.pv, 10))}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}
