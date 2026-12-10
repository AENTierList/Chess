import { useState } from 'react';
import { formatSanLine, uciLineToSan } from '../../chess/position';
import { formatScore, toWhite } from '../../engine/uci';
import { SACRIFICE_LABELS } from '../../analysis/classification/tags';
import type { Color, SacrificeResult } from '../../types';
import type { Settings } from '../../settings/settings';

const KIND: Record<SacrificeResult['kind'], string> = { pawn: 'Bauernopfer', exchange: 'Qualitätsopfer', piece: 'Figurenopfer', queen: 'Damenopfer' };

/** Sacrifice results: objective Stockfish score and practical classification side by side. */
export function SacrificePanel({ fen, turn, results, progress, phase, done, settings, onPlay }: {
  fen: string;
  turn: Color;
  results: SacrificeResult[];
  progress: { checked: number; total: number };
  phase: string;
  done: boolean;
  settings: Settings;
  onPlay: (uci: string) => void;
}) {
  const [showRejected, setShowRejected] = useState(false);
  if (settings.sacrificeIntensity === 'off') return <p className="muted small">Opferanalyse ist in den Einstellungen deaktiviert.</p>;
  const ok = results.filter((r) => r.classification !== 'unsound');
  const rejected = results.filter((r) => r.classification === 'unsound');
  return (
    <div className="sacrifices">
      {phase === 'sacrifice' && progress.total > 0 && (
        <p className="muted small">
          Prüfe Opferkandidaten außerhalb der MultiPV-Liste … {progress.checked}/{progress.total}
        </p>
      )}
      {!ok.length && !done && phase !== 'sacrifice' && <p className="muted small">Opferprüfung außerhalb der MultiPV folgt nach der Hauptanalyse (ab Tiefe {settings.sacrificeTriggerDepth} bzw. nach Ende der Suche).</p>}
      {!ok.length && done && <p className="muted small">Keine spielbaren Opfer gefunden{rejected.length ? ` (${rejected.length} verworfen)` : ''}.</p>}
      <ul className="sac-list">
        {ok.map((r) => (
          <SacrificeRow key={r.uci} r={r} fen={fen} turn={turn} settings={settings} onPlay={onPlay} />
        ))}
      </ul>
      {rejected.length > 0 && (
        <>
          <button className="link small" onClick={() => setShowRejected((v) => !v)}>
            {showRejected ? 'Verworfene ausblenden' : `${rejected.length} verworfene Opfer anzeigen`}
          </button>
          {showRejected && (
            <ul className="sac-list rejected">
              {rejected.map((r) => (
                <SacrificeRow key={r.uci} r={r} fen={fen} turn={turn} settings={settings} onPlay={onPlay} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function SacrificeRow({ r, fen, turn, settings, onPlay }: { r: SacrificeResult; fen: string; turn: Color; settings: Settings; onPlay: (u: string) => void }) {
  const color = r.classification === 'brilliant' ? settings.arrowColors.brilliant : r.classification === 'unsound' ? '#5b606b' : settings.arrowColors.sacrifice;
  const sans = uciLineToSan(fen, r.pv, 10);
  return (
    <li className="sac">
      <button className="line-move" style={{ borderColor: color }} onClick={() => onPlay(r.uci)} title="Zug spielen">
        <span className="score">{formatScore(toWhite(r.score, turn))}</span>
        <span className="san">{r.san}</span>
      </button>
      <div className="line-body">
        <div className="tags">
          <span className="tag" style={{ background: color }}>{SACRIFICE_LABELS[r.classification]}</span>
          <span className="tag ghost">{KIND[r.kind]} (−{r.materialLoss})</span>
          <span className="tag depth">d{r.depth}{r.stage === 'quick' ? ' kurz' : ''}</span>
        </div>
        <div className="small">
          <span title="Objektive Stockfish-Bewertung relativ zum besten Zug">Objektiv: {r.evalLossCp === 0 ? 'gleichwertig zum besten Zug' : `−${(r.evalLossCp / 100).toFixed(2)} ggü. bestem Zug`}</span>
          {' · '}
          <span title="Heuristische Einschätzung, beeinflusst nicht die Engine">Praktisch: Druck {r.practical.pressure}/100</span>
        </div>
        <div className="small muted">
          {r.reason}
          {r.refutation ? ` Widerlegung: ${r.refutation}` : ''}
        </div>
        <div className="pv">{formatSanLine(fen, sans)}</div>
      </div>
    </li>
  );
}
