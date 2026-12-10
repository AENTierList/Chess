import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../components/board/Board';
import { ArrowOverlay } from '../components/arrows/ArrowOverlay';
import { EvalBar } from '../components/analysis/EvalBar';
import { EngineLines, type LineView } from '../components/analysis/EngineLines';
import { SacrificePanel } from '../components/analysis/SacrificePanel';
import { MoveList } from '../components/MoveList';
import { SettingsDialog } from '../components/dialogs/SettingsDialog';
import { ImportExportDialog } from '../components/dialogs/ImportExportDialog';
import { GamesDialog } from '../components/dialogs/GamesDialog';
import { BooksDialog } from '../components/dialogs/BooksDialog';
import { useSettings } from '../hooks/useSettings';
import { useGame } from '../hooks/useGame';
import { useAnalysis } from '../hooks/useAnalysis';
import { useBooks } from '../hooks/useBooks';
import { useHold } from '../hooks/useHold';
import { layoutArrows, type ArrowSpec } from '../analysis/arrows/arrows';
import { arrowKindFor, tagsForMove } from '../analysis/classification/tags';
import { lookupBooks } from '../books/bookIndex';
import { identifyOpening, loadOpeningNames, type OpeningName } from '../books/lichess';
import { toWhite } from '../engine/uci';
import { START_FEN, sideToMove } from '../chess/position';
import type { MoveTag } from '../types';

type DialogName = 'settings' | 'io' | 'games' | 'books' | null;

export function AnalysisPage() {
  const [settings, update] = useSettings();
  const game = useGame();
  const { books, compiled, compiledAll, upsert, remove, restoreDefaults, error: bookError } = useBooks(settings.enabledBooks);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [opening, setOpening] = useState<OpeningName | null>(null);

  const fen = game.current.fen;
  const turn = sideToMove(fen);
  const hintBlocked = settings.hintLimit > 0 && game.hintsUsed >= settings.hintLimit;

  const { holding, handlers: holdHandlers } = useHold(() => {
    if (settings.analysisOn) return false; // already visible – no hint needed, nothing counted
    if (hintBlocked) return false;
    game.useHint();
    return true;
  });

  const visible = settings.analysisOn || holding;
  const engineActive = settings.analysisOn || settings.analyzeWhenHidden || holding;
  const { state: an, scheduler } = useAnalysis(settings, game.restored ? fen : null, engineActive);

  // Opening names (Lichess dataset) – loaded lazily.
  useEffect(() => {
    let alive = true;
    const fens = [game.tree.nodes[game.tree.rootId].fen, ...game.path.map((n) => n.fen)];
    loadOpeningNames()
      .then(() => alive && setOpening(identifyOpening(fens)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [game.path, game.tree]);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const matedSide = chess.isCheckmate() ? turn : null;
  const gameOverText = chess.isCheckmate() ? 'Schachmatt' : chess.isStalemate() ? 'Patt' : chess.isInsufficientMaterial() ? 'Remis (ungenügendes Material)' : chess.isThreefoldRepetition() ? 'Dreifache Wiederholung' : chess.isDrawByFiftyMoves() ? '50-Züge-Regel' : null;

  const bookMoves = useMemo(() => lookupBooks(compiled, books, fen), [compiled, books, fen]);
  const lines = an.fen === fen ? an.lines : [];
  const facts = an.fen === fen ? an.facts : null;
  const sacrifices = an.fen === fen ? an.sacrifices : [];

  const lineViews: LineView[] = useMemo(() => {
    const best = lines[0];
    return lines.map((line) => {
      const uci = line.pv[0];
      const tags = tagsForMove({
        uci,
        line,
        bestLine: best,
        facts: facts?.find((f) => f.uci === uci),
        inBook: bookMoves.some((b) => b.uci === uci),
        sacrifice: sacrifices.find((s) => s.uci === uci),
      });
      return { line, tags, kindColor: settings.arrowColors[arrowKindFor(tags, settings.arrowPriority)] };
    });
  }, [lines, facts, bookMoves, sacrifices, settings.arrowColors, settings.arrowPriority]);

  const arrows = useMemo(() => {
    if (!visible || !settings.showArrows) return [];
    const specs: ArrowSpec[] = [];
    lineViews.slice(0, settings.maxArrows).forEach((v, i) => {
      const kind = arrowKindFor(v.tags, settings.arrowPriority);
      specs.push({ uci: v.line.pv[0], kind, color: settings.arrowColors[kind], rank: i + 1 });
    });
    let rank = specs.length + 1;
    if (settings.showSacrificeArrows) {
      for (const s of sacrifices.filter((x) => x.classification !== 'unsound' && !lines.some((l) => l.pv[0] === x.uci)).slice(0, 4)) {
        const tags: MoveTag[] = s.classification === 'brilliant' ? ['sacrifice', 'brilliant'] : ['sacrifice'];
        if (bookMoves.some((b) => b.uci === s.uci)) tags.push('book');
        const kind = arrowKindFor(tags, settings.arrowPriority);
        specs.push({ uci: s.uci, kind, color: settings.arrowColors[kind], rank: rank++ });
      }
    }
    if (settings.showBookArrows) {
      for (const b of bookMoves.slice(0, 4)) {
        if (specs.some((s) => s.uci === b.uci)) continue;
        specs.push({ uci: b.uci, kind: 'book', color: settings.arrowColors.book, rank: rank++ });
      }
    }
    return layoutArrows(specs, game.orientation);
  }, [visible, settings, lineViews, sacrifices, lines, bookMoves, game.orientation]);

  const bestWhite = lines[0] ? toWhite(lines[0].score, turn) : null;

  const playUci = useCallback((uci: string) => game.move(uci), [game]);
  const onBoardMove = useCallback((from: string, to: string, promotion?: string) => game.move({ from, to, promotion }), [game]);

  // Keyboard navigation.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (dialog || (e.target as HTMLElement)?.closest('input,textarea,select')) return;
      if (e.key === 'ArrowLeft') game.back();
      else if (e.key === 'ArrowRight') game.forward();
      else if (e.key === 'Home') game.toStart();
      else if (e.key === 'End') game.toEnd();
      else if (e.key === 'f') game.flip();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [game, dialog]);

  const depth = lines[0]?.depth;
  const nps = lines[0]?.nps;
  const loadPct = an.loadProgress ? Math.round((an.loadProgress.loaded / Math.max(1, an.loadProgress.total)) * 100) : 0;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true" />
          <h1>Schach Analyse</h1>
        </div>
        <div className="opening" title="Eröffnungsname aus der Lichess-Opening-Library">
          {opening ? (
            <>
              <span className="eco">{opening.eco}</span> {opening.name}
            </>
          ) : (
            <span className="muted">{game.path.length ? 'Unbekannte Eröffnung' : fen === START_FEN ? 'Ausgangsstellung' : 'Stellung aus FEN'}</span>
          )}
        </div>
        <nav className="top-actions">
          <button className="btn ghost" onClick={() => setDialog('games')}>Partien</button>
          <button className="btn ghost" onClick={() => setDialog('books')}>Bücher</button>
          <button className="btn ghost" onClick={() => setDialog('io')}>FEN/PGN</button>
          <button className="icon-btn" onClick={() => setDialog('settings')} aria-label="Einstellungen" title="Einstellungen">⚙</button>
        </nav>
      </header>

      <main className="layout">
        <section className="board-area">
          <div className={'evalbar-slot' + (visible ? '' : ' hidden')}>{visible && <EvalBar white={bestWhite} orientation={game.orientation} matedSide={matedSide} depth={depth} />}</div>
          <div className="board-slot">
            <Board
              fen={fen}
              orientation={game.orientation}
              lastMove={game.current.uci || undefined}
              showCoordinates={settings.showCoordinates}
              onMove={onBoardMove}
              overlay={<ArrowOverlay arrows={arrows} />}
            />
          </div>
        </section>

        <aside className="panel">
          <div className="controls">
            <button
              className={'toggle ' + (settings.analysisOn ? 'on' : 'off')}
              aria-pressed={settings.analysisOn}
              onClick={() => update({ analysisOn: !settings.analysisOn })}
            >
              ANALYSIS {settings.analysisOn ? 'ON' : 'OFF'}
            </button>
            <button
              className={'hold-btn' + (holding ? ' holding' : '')}
              disabled={settings.analysisOn || (hintBlocked && !holding)}
              title={settings.analysisOn ? 'Nur bei ausgeschalteter Analyse nötig' : 'Gedrückt halten, um die Analyse kurz einzublenden'}
              {...holdHandlers}
            >
              Save
            </button>
            <span className="hint-count" title="Genutzte Hints in dieser Partie">
              Hints {game.hintsUsed}
              {settings.hintLimit > 0 ? `/${settings.hintLimit}` : ''}
            </span>
            <button className="btn small" onClick={() => (an.paused ? scheduler.resume() : scheduler.pause())} disabled={an.engineStatus !== 'ready'}>
              {an.paused ? 'Fortsetzen' : 'Stopp'}
            </button>
          </div>

          <div className="status small">
            {an.engineStatus === 'loading' && (
              <div className="loading">
                <span>
                  {an.loadProgress?.phase === 'verify' ? 'Prüfe Engine (SHA-256) …' : an.loadProgress?.phase === 'start' ? 'Starte Stockfish …' : `Lade Stockfish 19 … ${loadPct}%`}
                  {an.loadProgress?.fromCache ? ' (Cache)' : ''}
                </span>
                <div className="progress"><div style={{ width: `${loadPct}%` }} /></div>
              </div>
            )}
            {an.engineStatus === 'error' && (
              <div className="error">
                {an.error} <button className="link" onClick={() => scheduler.restartEngine()}>Erneut versuchen</button>
              </div>
            )}
            {an.engineStatus === 'ready' && (
              <span className="muted">
                {an.engineName}
                {an.flavor === 'lite-single' ? ' (Lite)' : ''}
                {visible && depth ? ` · Tiefe ${depth}` : ''}
                {visible && nps ? ` · ${(nps / 1000).toFixed(0)} kN/s` : ''}
                {an.paused ? ' · pausiert' : an.phase === 'sacrifice' ? ' · Opferprüfung' : an.searching ? ' · rechnet' : !engineActive ? ' · ruht (ausgeblendet)' : ''}
              </span>
            )}
            {bookError && <div className="error">{bookError}</div>}
          </div>

          {gameOverText && <div className="gameover">{gameOverText}</div>}

          {visible ? (
            <div className="analysis-sections">
              <section>
                <h3>Engine · MultiPV {settings.multipv}</h3>
                <EngineLines fen={fen} turn={turn} views={lineViews} settings={settings} onPlay={playUci} stale={an.linesFromCache} />
              </section>
              <section>
                <h3>Opfer-Analyse</h3>
                <SacrificePanel fen={fen} turn={turn} results={sacrifices} progress={an.sacProgress} phase={an.phase} done={an.fen === fen && an.sacDone} settings={settings} onPlay={playUci} />
              </section>
              <section>
                <h3>Buchzüge</h3>
                {bookMoves.length === 0 ? (
                  <p className="muted small">Kein Buchzug in aktivierten Büchern.</p>
                ) : (
                  <ul className="book-moves">
                    {bookMoves.map((b) => (
                      <li key={b.uci}>
                        <button className="line-move" style={{ borderColor: settings.arrowColors.book }} onClick={() => playUci(b.uci)}>
                          <span className="san">{b.san}</span>
                          <span className="muted small">×{b.weight}</span>
                        </button>
                        <span className="small">
                          {b.books.map((x) => `${x.bookName}: ${x.lines.join(', ')}`).join(' · ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          ) : (
            <div className="hidden-note muted small">Analyse ausgeblendet. „Save“ gedrückt halten für einen kurzen Hinweis.</div>
          )}

          <section className="moves-section">
            <h3>Züge</h3>
            <MoveList tree={game.tree} currentId={game.currentId} onSelect={game.goTo} onDelete={game.deleteVariation} onPromote={game.promote} />
          </section>

          <div className="navbar">
            <button className="icon-btn" onClick={game.toStart} aria-label="Zum Anfang" title="Zum Anfang (Pos1)">⏮</button>
            <button className="icon-btn" onClick={game.back} aria-label="Zug zurück" title="Zug zurück (←)">◀</button>
            <button className="icon-btn" onClick={game.forward} aria-label="Zug vor" title="Zug vor (→)">▶</button>
            <button className="icon-btn" onClick={game.toEnd} aria-label="Zum Ende" title="Zum Ende (Ende)">⏭</button>
            <button className="icon-btn" onClick={game.flip} aria-label="Brett drehen" title="Brett drehen (F)">⇅</button>
            <button className="btn small" onClick={() => confirm('Neue Partie beginnen? Die aktuelle Analyse wird ersetzt (vorher unter „Partien“ speichern).') && game.newGame()}>
              Neu
            </button>
          </div>
        </aside>
      </main>

      {dialog === 'settings' && <SettingsDialog settings={settings} update={update} engine={an} onRestartEngine={() => scheduler.restartEngine()} onClose={() => setDialog(null)} />}
      {dialog === 'io' && (
        <ImportExportDialog
          fen={fen}
          tree={game.tree}
          onLoadFen={(f) => {
            game.newGame(f);
            game.setOrientation(sideToMove(f));
          }}
          onLoadTree={(t) => game.loadTree(t)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'games' && (
        <GamesDialog
          tree={game.tree}
          hintsUsed={game.hintsUsed}
          savedGameId={game.savedGameId}
          onSaved={game.setSavedGameId}
          onLoad={(g) => game.loadTree(g.tree, { hintsUsed: g.hintsUsed, savedGameId: g.id, gameId: g.id })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'books' && (
        <BooksDialog
          books={books}
          compiled={compiledAll}
          enabled={settings.enabledBooks}
          setEnabled={(e) => update({ enabledBooks: e })}
          fen={fen}
          upsert={upsert}
          remove={remove}
          restoreDefaults={restoreDefaults}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
