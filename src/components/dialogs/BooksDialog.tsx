import { useState } from 'react';
import { Modal } from '../Modal';
import { newLineId, weightKey, type Book, type CompiledBook } from '../../books/bookIndex';
import { parseGame, parseHeaders, splitGames } from '../../chess/pgn';
import { positionKey } from '../../chess/position';

interface Props {
  books: Book[];
  compiled: CompiledBook[];
  enabled: Record<string, boolean>;
  setEnabled: (e: Record<string, boolean>) => void;
  fen: string;
  upsert: (b: Book) => void;
  remove: (id: string) => void;
  restoreDefaults: () => void;
  onClose: () => void;
}

export function BooksDialog({ books, compiled, enabled, setEnabled, fen, upsert, remove, restoreDefaults, onClose }: Props) {
  const [open, setOpen] = useState<string | null>(books[0]?.id ?? null);
  const [newBook, setNewBook] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const addBook = () => {
    const name = newBook.trim();
    if (!name) return;
    const id = `u${Date.now().toString(36)}`;
    upsert({ id, name, builtin: false, lines: [], weights: {} });
    setEnabled({ ...enabled, [id]: true });
    setNewBook('');
    setOpen(id);
  };

  return (
    <Modal title="Eröffnungsbücher" onClose={onClose} wide>
      {msg && <p className="notice">{msg}</p>}
      <p className="muted small">
        Bücher werden lokal (IndexedDB) gespeichert und über Positionsschlüssel abgefragt – Zugumstellungen werden erkannt. Eröffnungsnamen stammen separat aus der Lichess-Opening-Library.
      </p>
      <div className="books">
        {books.map((b) => {
          const cb = compiled.find((c) => c.id === b.id);
          return (
            <div key={b.id} className="book">
              <div className="book-head">
                <label className="check">
                  <input type="checkbox" checked={enabled[b.id] !== false} onChange={(e) => setEnabled({ ...enabled, [b.id]: e.target.checked })} />
                  <strong>{b.name}</strong>
                </label>
                <span className="muted small">{b.lines.length} Linien · {cb?.positions.size ?? 0} Stellungen</span>
                <button className="link small" onClick={() => setOpen(open === b.id ? null : b.id)}>{open === b.id ? 'Zuklappen' : 'Bearbeiten'}</button>
                {!b.builtin && (
                  <button className="icon-btn danger" aria-label="Buch löschen" onClick={() => confirm(`Buch "${b.name}" löschen?`) && remove(b.id)}>🗑</button>
                )}
              </div>
              {open === b.id && <BookEditor book={b} compiled={cb} fen={fen} upsert={upsert} setMsg={setMsg} />}
            </div>
          );
        })}
      </div>
      <div className="row">
        <input className="grow" placeholder="Neues Buch" value={newBook} onChange={(e) => setNewBook(e.target.value)} />
        <button className="btn" onClick={addBook}>Buch anlegen</button>
        <button className="btn" onClick={() => confirm('Main, Gambit und Trap Book auf den Ursprungszustand zurücksetzen? Eigene Linien in diesen drei Büchern gehen verloren.') && restoreDefaults()}>
          Standardbücher zurücksetzen
        </button>
      </div>
    </Modal>
  );
}

function BookEditor({ book, compiled, fen, upsert, setMsg }: { book: Book; compiled?: CompiledBook; fen: string; upsert: (b: Book) => void; setMsg: (m: string | null) => void }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<'w' | 'b'>('w');
  const [pgn, setPgn] = useState('');

  const addLine = (lineName: string, lineColor: 'w' | 'b', text: string) => {
    const g = parseGame(text);
    if (Object.keys(g.tree.nodes).length <= 1) {
      setMsg(`Keine gültigen Züge in "${lineName}".`);
      return false;
    }
    if (g.errors.length) {
      setMsg(`"${lineName}": ${g.errors.length} Fehler – ${g.errors[0].message} nach "${g.errors[0].context}". Linie wurde nicht übernommen.`);
      return false;
    }
    return { id: newLineId(), name: lineName, color: lineColor, pgn: text.trim(), source: 'user' as const };
  };

  const onAdd = () => {
    const l = addLine(name.trim() || 'Eigene Linie', color, pgn);
    if (!l) return;
    upsert({ ...book, lines: [...book.lines, l] });
    setName('');
    setPgn('');
    setMsg(`Linie "${l.name}" hinzugefügt.`);
  };

  const importFile = async (file: File) => {
    const text = await file.text();
    const games = splitGames(text);
    const added = [];
    let failed = 0;
    for (const g of games) {
      const { headers } = parseHeaders(g);
      const l = addLine(headers.Opening || headers.Event || file.name, color, g);
      if (l) added.push(l);
      else failed++;
    }
    upsert({ ...book, lines: [...book.lines, ...added] });
    setMsg(`${added.length} Linien importiert${failed ? `, ${failed} mit Fehlern übersprungen` : ''}.`);
  };

  const key = positionKey(fen);
  const here = compiled?.positions.get(key);

  return (
    <div className="book-editor">
      {compiled && compiled.errors.length > 0 && (
        <div className="notice small">
          {compiled.errors.map((e, i) => (
            <div key={i}>{e.line}: {e.message}</div>
          ))}
        </div>
      )}
      <ul className="book-lines">
        {book.lines.map((l) => (
          <li key={l.id}>
            <span className={`dot ${l.color}`} title={l.color === 'w' ? 'Weiß' : 'Schwarz'} />
            <span className="grow">{l.name}</span>
            <span className="muted small">{l.source === 'default' ? 'Standard' : 'eigene'}</span>
            <button className="icon-btn danger" aria-label="Linie entfernen" onClick={() => confirm(`Linie "${l.name}" entfernen?`) && upsert({ ...book, lines: book.lines.filter((x) => x.id !== l.id) })}>✕</button>
          </li>
        ))}
      </ul>

      <h4>Gewichtung in der aktuellen Stellung</h4>
      {!here ? (
        <p className="muted small">Die aktuelle Stellung ist nicht in diesem Buch.</p>
      ) : (
        <ul className="weights">
          {[...here.values()].map((e) => {
            const wk = weightKey(fen, e.uci);
            const manual = book.weights[wk];
            return (
              <li key={e.uci}>
                <span className="san grow">{e.san}</span>
                <span className="muted small">{[...e.lines].join(', ')}</span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={manual ?? e.count}
                  onChange={(ev) => {
                    const v = Math.max(0, Math.min(1000, Number(ev.target.value) || 0));
                    upsert({ ...book, weights: { ...book.weights, [wk]: v } });
                  }}
                  aria-label={`Gewicht ${e.san}`}
                />
                {manual !== undefined && (
                  <button className="link small" onClick={() => { const w = { ...book.weights }; delete w[wk]; upsert({ ...book, weights: w }); }}>auto</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted small">Gewicht 0 blendet den Buchzug aus. „auto“ = Anzahl der Linien durch diesen Zug.</p>

      <h4>Variante hinzufügen</h4>
      <div className="row">
        <input className="grow" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <select value={color} onChange={(e) => setColor(e.target.value as 'w' | 'b')}>
          <option value="w">Weiß</option>
          <option value="b">Schwarz</option>
        </select>
      </div>
      <textarea className="mono" rows={4} placeholder="PGN-Züge, z. B. 1. e4 e5 2. Nf3 (2. Nc3 Nf6) Nc6" value={pgn} onChange={(e) => setPgn(e.target.value)} spellCheck={false} />
      <div className="row">
        <button className="btn primary" disabled={!pgn.trim()} onClick={onAdd}>Hinzufügen</button>
        <label className="btn">
          PGN-Datei importieren
          <input type="file" accept=".pgn,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
        </label>
      </div>
    </div>
  );
}
