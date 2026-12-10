import { useEffect, useState } from 'react';
import { Modal } from '../Modal';
import { deleteGame, listGames, saveGame, type SavedGame } from '../../storage/repos';
import type { GameTree } from '../../chess/gameTree';

export function GamesDialog({ tree, hintsUsed, savedGameId, onSaved, onLoad, onClose }: {
  tree: GameTree;
  hintsUsed: number;
  savedGameId?: string;
  onSaved: (id: string) => void;
  onLoad: (g: SavedGame) => void;
  onClose: () => void;
}) {
  const [games, setGames] = useState<SavedGame[]>([]);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => listGames().then(setGames).catch((e) => setErr((e as Error).message));
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    const g = games.find((x) => x.id === savedGameId);
    if (g && !name) setName(g.name);
  }, [games, savedGameId, name]);

  const save = async (asNew: boolean) => {
    const id = !asNew && savedGameId ? savedGameId : `s${Date.now().toString(36)}`;
    const g: SavedGame = { id, name: name.trim() || `Partie ${new Date().toLocaleString('de-DE')}`, tree, hintsUsed, updatedAt: Date.now() };
    try {
      await saveGame(g);
      onSaved(id);
      refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Modal title="Gespeicherte Partien" onClose={onClose}>
      {err && <p className="notice">{err}</p>}
      <div className="row">
        <input className="grow" placeholder="Name der Partie" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" onClick={() => save(false)}>{savedGameId ? 'Speichern' : 'Speichern'}</button>
        {savedGameId && <button className="btn" onClick={() => save(true)}>Als neue</button>}
      </div>
      <ul className="game-list">
        {games.length === 0 && <li className="muted small">Noch keine gespeicherten Partien.</li>}
        {games.map((g) => (
          <li key={g.id} className={g.id === savedGameId ? 'active' : ''}>
            <button className="link grow" onClick={() => { onLoad(g); onClose(); }}>
              <strong>{g.name}</strong>
              <span className="muted small"> · {Object.keys(g.tree.nodes).length - 1} Züge · {g.hintsUsed} Hints · {new Date(g.updatedAt).toLocaleString('de-DE')}</span>
            </button>
            <button className="icon-btn danger" aria-label="Löschen" onClick={async () => { await deleteGame(g.id); refresh(); }}>🗑</button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
