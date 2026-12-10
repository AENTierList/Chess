import { useState } from 'react';
import { Modal } from '../Modal';
import { checkFen } from '../../chess/position';
import { parsePgn, toPgn } from '../../chess/pgn';
import type { GameTree } from '../../chess/gameTree';

export function ImportExportDialog({ fen, tree, onLoadFen, onLoadTree, onClose }: {
  fen: string;
  tree: GameTree;
  onLoadFen: (fen: string) => void;
  onLoadTree: (tree: GameTree) => void;
  onClose: () => void;
}) {
  const [fenInput, setFenInput] = useState(fen);
  const [pgnInput, setPgnInput] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const pgnOut = toPgn(tree);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg('In die Zwischenablage kopiert.');
    } catch {
      setMsg('Kopieren nicht möglich – bitte manuell markieren.');
    }
  };

  const download = () => {
    const blob = new Blob([pgnOut], { type: 'application/x-chess-pgn' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'schach-analyse.pgn';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const loadFen = () => {
    const r = checkFen(fenInput);
    if (!r.ok) return setMsg(`FEN ungültig: ${r.error}`);
    onLoadFen(r.fen);
    onClose();
  };

  const loadPgn = (text: string) => {
    const games = parsePgn(text);
    if (!games.length) return setMsg('Keine Partie gefunden.');
    const g = games[0];
    if (Object.keys(g.tree.nodes).length <= 1 && g.errors.length) return setMsg(`PGN-Fehler: ${g.errors[0].message}`);
    onLoadTree(g.tree);
    if (g.errors.length || games.length > 1) {
      setMsg(`Geladen${games.length > 1 ? ` (erste von ${games.length} Partien)` : ''}.${g.errors.length ? ` ${g.errors.length} Fehler: ${g.errors.map((e) => e.message).join('; ')}` : ''}`);
    } else onClose();
  };

  return (
    <Modal title="FEN & PGN" onClose={onClose} wide>
      {msg && <p className="notice">{msg}</p>}
      <section className="io">
        <h3>FEN</h3>
        <div className="row">
          <input className="mono grow" value={fenInput} onChange={(e) => setFenInput(e.target.value)} spellCheck={false} aria-label="FEN" />
        </div>
        <div className="row">
          <button className="btn primary" onClick={loadFen}>Position laden</button>
          <button className="btn" onClick={() => copy(fen)}>Aktuelle FEN kopieren</button>
        </div>
      </section>
      <section className="io">
        <h3>PGN importieren</h3>
        <textarea className="mono" rows={6} value={pgnInput} onChange={(e) => setPgnInput(e.target.value)} placeholder="PGN einfügen (Varianten und Kommentare werden übernommen)" spellCheck={false} />
        <div className="row">
          <button className="btn primary" disabled={!pgnInput.trim()} onClick={() => loadPgn(pgnInput)}>PGN laden</button>
          <label className="btn">
            Datei öffnen
            <input type="file" accept=".pgn,text/plain" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) loadPgn(await f.text()); }} />
          </label>
        </div>
      </section>
      <section className="io">
        <h3>PGN exportieren</h3>
        <textarea className="mono" rows={6} readOnly value={pgnOut} />
        <div className="row">
          <button className="btn" onClick={() => copy(pgnOut)}>Kopieren</button>
          <button className="btn" onClick={download}>Als Datei speichern</button>
        </div>
      </section>
    </Modal>
  );
}
