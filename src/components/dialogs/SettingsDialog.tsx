import { Modal } from '../Modal';
import { ARROW_LABELS, DEFAULT_SETTINGS, type Settings } from '../../settings/settings';
import type { ArrowKind } from '../../types';
import type { AnalysisState } from '../../analysis/AnalysisScheduler';

interface Props {
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  engine: AnalysisState;
  onRestartEngine: () => void;
  onClose: () => void;
}

const num = (v: string) => (v === '' ? NaN : Number(v));

export function SettingsDialog({ settings: s, update, engine, onRestartEngine, onClose }: Props) {
  const maxThreads = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 1 : 1;
  const movePrio = (k: ArrowKind, dir: -1 | 1) => {
    const p = [...s.arrowPriority];
    const i = p.indexOf(k);
    const j = i + dir;
    if (j < 0 || j >= p.length) return;
    [p[i], p[j]] = [p[j], p[i]];
    update({ arrowPriority: p });
  };
  return (
    <Modal title="Einstellungen" onClose={onClose} wide>
      <section className="settings-grid">
        <fieldset>
          <legend>Engine</legend>
          <label>
            Variante
            <select value={s.engineFlavor} onChange={(e) => update({ engineFlavor: e.target.value as Settings['engineFlavor'] })}>
              <option value="auto">Stockfish 19 (volles Netz, automatisch)</option>
              <option value="full">Stockfish 19 (volles Netz)</option>
              <option value="lite">Stockfish 19 Lite (kleines Netz, schwächer, wenig Speicher)</option>
            </select>
          </label>
          <p className="muted small">
            Aktiv: {engine.engineName || '–'} · {engine.flavor ?? '–'} · Netz: {engine.flavorNet || '–'}
            {!engine.threadsSupported && engine.engineStatus === 'ready' && ' · Threads in dieser Variante nicht unterstützt (keine Cross-Origin-Isolation)'}
          </p>
          <label>
            Threads (1–{maxThreads})
            <input type="number" min={1} max={maxThreads} value={s.threads} disabled={!engine.threadsSupported} onChange={(e) => update({ threads: num(e.target.value) })} />
          </label>
          <label>
            Hash (MB)
            <select value={s.hashMb} onChange={(e) => update({ hashMb: Number(e.target.value) })}>
              {[16, 32, 64, 128, 256, 512].map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </label>
          <p className="muted small">Browser begrenzen den WASM-Speicher; auf Mobilgeräten 16–64 MB wählen.</p>
          <label>
            MultiPV (1–10)
            <input type="number" min={1} max={10} value={s.multipv} onChange={(e) => update({ multipv: num(e.target.value) })} />
          </label>
          <label>
            Analyse-Limit
            <select value={s.limitMode} onChange={(e) => update({ limitMode: e.target.value as Settings['limitMode'] })}>
              <option value="infinite">Unbegrenzt</option>
              <option value="depth">Tiefe</option>
              <option value="time">Zeit</option>
            </select>
          </label>
          {s.limitMode === 'depth' && (
            <label>
              Tiefe
              <input type="number" min={1} max={99} value={s.depth} onChange={(e) => update({ depth: num(e.target.value) })} />
            </label>
          )}
          {s.limitMode === 'time' && (
            <label>
              Zeit (Sekunden)
              <input type="number" min={0.1} step={0.5} value={s.movetimeMs / 1000} onChange={(e) => update({ movetimeMs: num(e.target.value) * 1000 })} />
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={s.analyzeWhenHidden} onChange={(e) => update({ analyzeWhenHidden: e.target.checked })} />
            Engine rechnet weiter, wenn die Analyse ausgeblendet ist
          </label>
          <button className="btn" onClick={onRestartEngine}>Engine neu starten</button>
        </fieldset>

        <fieldset>
          <legend>Opferanalyse & Spielstil</legend>
          <label>
            Intensität
            <select value={s.sacrificeIntensity} onChange={(e) => update({ sacrificeIntensity: e.target.value as Settings['sacrificeIntensity'] })}>
              <option value="off">Aus</option>
              <option value="low">Niedrig (3 Kandidaten, kurz)</option>
              <option value="medium">Mittel (6 Kandidaten)</option>
              <option value="high">Hoch (12 Kandidaten, länger)</option>
            </select>
          </label>
          <label>
            Start ab Tiefe (unbegrenzte Analyse)
            <input type="number" min={6} max={40} value={s.sacrificeTriggerDepth} onChange={(e) => update({ sacrificeTriggerDepth: num(e.target.value) })} />
          </label>
          <label>
            Aggressivität: {s.style.aggression}
            <input type="range" min={0} max={100} value={s.style.aggression} onChange={(e) => update({ style: { ...s.style, aggression: Number(e.target.value) } })} />
          </label>
          <p className="muted small">Beeinflusst nur die praktische Einstufung („Practical Sacrifice“), nie die Stockfish-Bewertung.</p>
          <label className="check">
            <input type="checkbox" checked={s.style.includePawnSacrifices} onChange={(e) => update({ style: { ...s.style, includePawnSacrifices: e.target.checked } })} />
            Bauernopfer berücksichtigen (nur mit Schach, Königsangriff oder Drohung)
          </label>
        </fieldset>

        <fieldset>
          <legend>Anzeige</legend>
          <label className="check">
            <input type="checkbox" checked={s.showArrows} onChange={(e) => update({ showArrows: e.target.checked })} /> Analysepfeile
          </label>
          <label className="check">
            <input type="checkbox" checked={s.showSacrificeArrows} onChange={(e) => update({ showSacrificeArrows: e.target.checked })} /> Pfeile für Opfer außerhalb der MultiPV
          </label>
          <label className="check">
            <input type="checkbox" checked={s.showTraps} onChange={(e) => update({ showTraps: e.target.checked })} /> Fallen suchen und anzeigen
          </label>
          <label className="check">
            <input type="checkbox" checked={s.showBookArrows} onChange={(e) => update({ showBookArrows: e.target.checked })} /> Buchpfeile (Hauptbrett: in Buchstellungen nur Buchzüge)
          </label>
          <label className="check">
            <input type="checkbox" checked={s.showCoordinates} onChange={(e) => update({ showCoordinates: e.target.checked })} /> Koordinaten
          </label>
          <label>
            Max. Engine-Pfeile
            <input type="number" min={1} max={15} value={s.maxArrows} onChange={(e) => update({ maxArrows: num(e.target.value) })} />
          </label>
          <label>
            Hint-Limit pro Partie (0 = unbegrenzt)
            <input type="number" min={0} max={999} value={s.hintLimit} onChange={(e) => update({ hintLimit: num(e.target.value) })} />
          </label>
        </fieldset>

        <fieldset>
          <legend>Pfeilfarben & Priorität</legend>
          <p className="muted small">Hat ein Zug mehrere Eigenschaften, bestimmt die oberste passende die Farbe.</p>
          <ul className="prio-list">
            {s.arrowPriority.map((k, i) => (
              <li key={k}>
                <input type="color" value={s.arrowColors[k]} onChange={(e) => update({ arrowColors: { ...s.arrowColors, [k]: e.target.value } })} aria-label={`Farbe ${ARROW_LABELS[k]}`} />
                <span>{ARROW_LABELS[k]}</span>
                <button className="icon-btn" disabled={i === 0} onClick={() => movePrio(k, -1)} aria-label="höher">▲</button>
                <button className="icon-btn" disabled={i === s.arrowPriority.length - 1} onClick={() => movePrio(k, 1)} aria-label="tiefer">▼</button>
              </li>
            ))}
          </ul>
          <button className="btn small" onClick={() => update({ arrowColors: DEFAULT_SETTINGS.arrowColors, arrowPriority: DEFAULT_SETTINGS.arrowPriority })}>
            Farben zurücksetzen
          </button>
        </fieldset>
      </section>
    </Modal>
  );
}
