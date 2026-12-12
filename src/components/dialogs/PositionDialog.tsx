import { useState } from 'react';
import { Modal } from '../Modal';
import { PIECE_IMG, PIECE_NAME } from '../board/pieces';
import { EMPTY_CELLS, buildSetupFen, cellSquare, possibleCastling, setupFromFen, type Setup } from '../../chess/setup';
import { START_FEN } from '../../chess/position';
import type { Screenshot } from '../../vision/screenshot';
import type { Color } from '../../types';

interface Props {
  initial: Setup;
  shot?: Screenshot | null;
  onApply: (fen: string, bottom: Color) => void;
  onClose: () => void;
}

const PALETTE = ['K', 'Q', 'R', 'B', 'N', 'P'];
const ROCHADE: [string, string][] = [['K', 'Weiß kurz'], ['Q', 'Weiß lang'], ['k', 'Schwarz kurz'], ['q', 'Schwarz lang']];
const pieceName = (p: string) => `${p[0] === 'w' ? 'Weiß' : 'Schwarz'}: ${PIECE_NAME[p[1].toLowerCase()]}`;

/** Set up any position by hand, or check and correct one read from a screenshot. */
export function PositionDialog({ initial, shot, onApply, onClose }: Props) {
  const [setup, setSetup] = useState<Setup>(initial);
  const [uncertain, setUncertain] = useState<number[]>(shot?.uncertain ?? []);
  const [turnKnown, setTurnKnown] = useState(shot ? shot.turnKnown : true);
  const [tool, setTool] = useState<string>('move'); // 'move', 'erase' or a piece such as "wQ"
  const [from, setFrom] = useState<number | null>(null);

  const { cells, bottom, turn, castling } = setup;
  const possible = possibleCastling(cells, bottom);
  const result = buildSetupFen(setup);

  const setCells = (next: (string | null)[], touched: number[]) => {
    setSetup((s) => ({ ...s, cells: next }));
    setUncertain((u) => u.filter((i) => !touched.includes(i)));
  };

  const pickTool = (t: string) => {
    setTool(t);
    setFrom(null);
  };

  const tap = (i: number) => {
    const next = [...cells];
    if (tool === 'move') {
      if (from === null) {
        if (cells[i]) setFrom(i);
        return;
      }
      if (from !== i) {
        next[i] = next[from];
        next[from] = null;
        setCells(next, [from, i]);
      }
      setFrom(null);
      return;
    }
    next[i] = tool === 'erase' || cells[i] === tool ? null : tool;
    setCells(next, [i]);
  };

  // Screenshot: the picture stays as it is and only its meaning changes.
  // Editor without picture: the same position is shown from the other side.
  const setBottom = (c: Color) => {
    if (c === bottom) return;
    setFrom(null);
    setSetup((s) => ({ ...s, bottom: c, cells: shot ? s.cells : [...s.cells].reverse() }));
  };

  const replaceAll = (next: Partial<Setup>) => {
    setSetup((s) => ({ ...s, lastMove: undefined, ...next }));
    setUncertain([]);
    setTurnKnown(true);
    setFrom(null);
  };

  return (
    <Modal title={shot ? 'Stellung aus Screenshot' : 'Stellung bearbeiten'} onClose={onClose}>
      {shot && (
        <div className="shot-info">
          <img src={shot.preview} alt="Erkanntes Brett im Screenshot" />
          <div className="small">
            <strong>{uncertain.length ? `Bitte ${uncertain.length} markierte${uncertain.length === 1 ? 's Feld' : ' Felder'} prüfen.` : 'Stellung erkannt.'}</strong>
            <p className="muted">Vergleiche kurz mit dem Bild. Falsche Felder kannst du unten direkt ändern.</p>
          </div>
        </div>
      )}

      <div className="seg-row">
        <div>
          <span className="muted small">Unten</span>
          <Segment value={bottom} onChange={setBottom} />
        </div>
        <div>
          <span className="muted small">Am Zug</span>
          <Segment value={turn} onChange={(c) => { setSetup((s) => ({ ...s, turn: c })); setTurnKnown(true); }} />
        </div>
      </div>
      {!turnKnown && <p className="notice small">Auf dem Bild ist kein letzter Zug markiert. Bitte prüfe, wer am Zug ist.</p>}

      <div className="board editor-board" role="group" aria-label="Stellung">
        <div className="squares">
          {cells.map((p, i) => {
            const sq = cellSquare(i, bottom);
            const cls = ['sq', (Math.floor(i / 8) + (i % 8)) % 2 === 0 ? 'light' : 'dark'];
            if (from === i) cls.push('selected');
            if (uncertain.includes(i)) cls.push('uncertain');
            return (
              <button key={i} className={cls.join(' ')} onClick={() => tap(i)} aria-label={`${sq}: ${p ? pieceName(p) : 'leer'}`}>
                {p && <img src={PIECE_IMG[p]} alt="" draggable={false} />}
                {i % 8 === 0 && <span className="coord rank">{sq[1]}</span>}
                {i >= 56 && <span className="coord file">{sq[0]}</span>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="palette">
        {(['w', 'b'] as const).flatMap((c) => [
          ...PALETTE.map((t) => (
            <button key={c + t} className={tool === c + t ? 'on' : ''} aria-pressed={tool === c + t} aria-label={pieceName(c + t)} onClick={() => pickTool(c + t)}>
              <img src={PIECE_IMG[c + t]} alt="" draggable={false} />
            </button>
          )),
          c === 'w' ? (
            <button key="move" className={tool === 'move' ? 'on' : ''} aria-pressed={tool === 'move'} aria-label="Figur verschieben" onClick={() => pickTool('move')}>✥</button>
          ) : (
            <button key="erase" className={tool === 'erase' ? 'on' : ''} aria-pressed={tool === 'erase'} aria-label="Figur löschen" onClick={() => pickTool('erase')}>✕</button>
          ),
        ])}
      </div>
      <p className="muted small">
        {tool === 'move' ? (from === null ? 'Tippe eine Figur an und dann das Zielfeld.' : 'Jetzt das Zielfeld antippen.') : tool === 'erase' ? 'Tippe die Figuren an, die weg sollen.' : `${pieceName(tool)} – tippe die Felder an.`}
      </p>

      {possible && (
        <div className="castling">
          <span className="muted small">Rochade noch erlaubt</span>
          {ROCHADE.filter(([f]) => possible.includes(f)).map(([f, label]) => (
            <label key={f} className="check">
              <input type="checkbox" checked={castling.includes(f)} onChange={(e) => setSetup((s) => ({ ...s, castling: e.target.checked ? s.castling + f : s.castling.replace(f, '') }))} />
              {label}
            </label>
          ))}
        </div>
      )}

      <div className="row">
        <button className="btn" onClick={() => replaceAll(setupFromFen(START_FEN, bottom))}>Grundstellung</button>
        <button className="btn" onClick={() => replaceAll({ cells: EMPTY_CELLS })}>Brett leeren</button>
      </div>

      <div className="editor-apply">
        {!result.ok && <p className="error small">{result.error}</p>}
        <button className="btn primary" disabled={!result.ok} onClick={() => result.ok && onApply(result.fen, bottom)}>Stellung übernehmen</button>
      </div>
    </Modal>
  );
}

function Segment({ value, onChange }: { value: Color; onChange: (c: Color) => void }) {
  return (
    <div className="segment">
      {(['w', 'b'] as const).map((c) => (
        <button key={c} className={value === c ? 'on' : ''} aria-pressed={value === c} onClick={() => onChange(c)}>{c === 'w' ? 'Weiß' : 'Schwarz'}</button>
      ))}
    </div>
  );
}
