import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Chess } from 'chess.js';
import { Board } from '../components/board/Board';
import { ArrowOverlay } from '../components/arrows/ArrowOverlay';
import { EvalSummary } from '../components/analysis/EvalSummary';
import { Modal } from '../components/Modal';
import { FitTitle } from '../components/FitTitle';
import { EngineLines, type LineView } from '../components/analysis/EngineLines';
import { SacrificePanel } from '../components/analysis/SacrificePanel';
import { MoveList } from '../components/MoveList';
import { SettingsDialog } from '../components/dialogs/SettingsDialog';
import { ImportExportDialog } from '../components/dialogs/ImportExportDialog';
import { GamesDialog } from '../components/dialogs/GamesDialog';
import { BooksDialog } from '../components/dialogs/BooksDialog';
import { PositionDialog } from '../components/dialogs/PositionDialog';
import { useSettings } from '../hooks/useSettings';
import { useGame } from '../hooks/useGame';
import { useAnalysis } from '../hooks/useAnalysis';
import { useBooks } from '../hooks/useBooks';
import { useHold } from '../hooks/useHold';
import { useEBoard } from '../hooks/useEBoard';
import { layoutArrows, type ArrowSpec } from '../analysis/arrows/arrows';
import { arrowKindFor, tagsForMove } from '../analysis/classification/tags';
import { moveCharacter } from '../analysis/classification/character';
import { lookupBooks } from '../books/bookIndex';
import { trapOpacity } from '../analysis/traps/traps';
import { TrapPanel } from '../components/analysis/TrapPanel';
import { identifyOpening, loadOpeningNames, type OpeningName } from '../books/lichess';
import { toWhite } from '../engine/uci';
import { START_FEN, sideToMove } from '../chess/position';
import { capturedPieces } from '../chess/captured';
import { CapturedRow } from '../components/board/CapturedRow';
import { setupFromFen } from '../chess/setup';
import { readScreenshot, type Screenshot } from '../vision/screenshot';
import type { Color, MoveTag } from '../types';

type DialogName = 'settings' | 'io' | 'games' | 'books' | 'game' | 'menu' | 'position' | 'editor' | null;

const MODE_KEY = 'schach-analyse.coAnalysis';
const readMode = () => {
  try {
    return localStorage.getItem(MODE_KEY) === '1';
  } catch {
    return false;
  }
};

export function AnalysisPage() {
  const [settings, update] = useSettings();
  // Two independent boards share one engine, the books and the settings. The mode is
  // remembered because iOS may close the app while a screenshot is taken elsewhere.
  const mainGame = useGame('current');
  const coGame = useGame('coanalysis');
  const [coMode, setCoMode] = useState(readMode);
  const game = coMode ? coGame : mainGame;
  const board = useEBoard(game);
  const [boardError, setBoardError] = useState(false);
  const { books, compiled, compiledAll, upsert, remove, restoreDefaults, error: bookError } = useBooks(settings.enabledBooks, coMode);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [opening, setOpening] = useState<OpeningName | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [openHint, setOpenHint] = useState<string | null>(null);
  const [shot, setShot] = useState<Screenshot | null>(null);
  const [reading, setReading] = useState(false);
  const [shotError, setShotError] = useState<string | null>(null);

  const switchMode = (co: boolean) => {
    setCoMode(co);
    setDialog(null);
    try {
      localStorage.setItem(MODE_KEY, co ? '1' : '0');
    } catch {
      /* private mode – the choice just is not remembered */
    }
  };

  const openPositionMenu = () => {
    setShotError(null);
    setDialog('position');
  };

  const onScreenshot = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setShotError(null);
    setReading(true);
    // let the "wird gelesen" state paint before the pixels are processed
    await new Promise((r) => setTimeout(r, 50));
    try {
      setShot(await readScreenshot(file));
      setDialog('editor');
    } catch (err) {
      setShotError((err as Error).message);
    } finally {
      setReading(false);
    }
  };

  const applyPosition = (f: string, bottom: Color) => {
    coGame.newGame(f);
    coGame.setOrientation(bottom);
    setDialog(null);
  };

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

  // Main board: the side at the bottom is the active one. Book moves count only on its turn; on
  // the opponent's turn the normal engine arrows are shown. Co-analysis: both sides.
  const bookSide = coMode || turn === game.orientation;
  const bookMoves = useMemo(() => (bookSide ? lookupBooks(compiled, books, fen) : []), [bookSide, compiled, books, fen]);
  const lines = an.fen === fen ? an.lines : [];
  const sacrifices = an.fen === fen ? an.sacrifices : [];
  const traps = an.fen === fen && settings.showTraps ? an.traps : [];

  // Co-analysis: the engine's best move stays recognisable even if it is a book move.
  const arrowPriority = useMemo(() => {
    const p = settings.arrowPriority;
    if (!coMode || p.indexOf('best') < p.indexOf('book')) return p;
    return p.filter((k) => k !== 'best').flatMap((k) => (k === 'book' ? ['best' as const, k] : [k]));
  }, [coMode, settings.arrowPriority]);

  const lineViews: LineView[] = useMemo(() => {
    const best = lines[0];
    return lines.map((line) => {
      const uci = line.pv[0];
      const tags = tagsForMove({
        uci,
        line,
        bestLine: best,
        isTrap: traps.some((t) => t.uci === uci),
        inBook: bookMoves.some((b) => b.uci === uci),
        sacrifice: sacrifices.find((s) => s.uci === uci),
      });
      return { line, tags, kindColor: settings.arrowColors[arrowKindFor(tags, arrowPriority)] };
    });
  }, [lines, traps, bookMoves, sacrifices, settings.arrowColors, arrowPriority]);

  const arrows = useMemo(() => {
    if (!visible || !settings.showArrows) return [];
    const specs: ArrowSpec[] = [];
    lineViews.slice(0, settings.maxArrows).forEach((v, i) => {
      const kind = arrowKindFor(v.tags, arrowPriority);
      const trap = kind === 'trap' ? traps.find((t) => t.uci === v.line.pv[0]) : undefined;
      // Co-analysis: best move and book move at once = half book colour, half best colour.
      const tailColor = coMode && settings.showBookArrows && kind === 'best' && v.tags.includes('book') ? settings.arrowColors.book : undefined;
      specs.push({ uci: v.line.pv[0], kind, color: settings.arrowColors[kind], tailColor, rank: i + 1, opacity: trap && trapOpacity(trap.lossCp) });
    });
    let rank = specs.length + 1;
    if (settings.showSacrificeArrows) {
      for (const s of sacrifices.filter((x) => x.classification !== 'unsound' && !lines.some((l) => l.pv[0] === x.uci)).slice(0, 4)) {
        const tags: MoveTag[] = s.classification === 'brilliant' ? ['sacrifice', 'brilliant'] : ['sacrifice'];
        if (bookMoves.some((b) => b.uci === s.uci)) tags.push('book');
        const kind = arrowKindFor(tags, arrowPriority);
        specs.push({ uci: s.uci, kind, color: settings.arrowColors[kind], rank: rank++ });
      }
    }
    for (const t of traps) {
      if (specs.some((s) => s.uci === t.uci)) continue;
      specs.push({ uci: t.uci, kind: 'trap', color: settings.arrowColors.trap, rank: rank++, opacity: trapOpacity(t.lossCp) });
    }
    if (settings.showBookArrows) {
      for (const b of bookMoves) {
        if (specs.some((s) => s.uci === b.uci)) continue;
        specs.push({ uci: b.uci, kind: 'book', color: settings.arrowColors.book, rank: rank++ });
      }
    }
    // Main board: while the position is in the book, only book moves are shown (owner's
    // preference). The co-analysis board always shows the engine's moves as well.
    const bookOnly = !coMode && settings.showBookArrows && bookMoves.length > 0;
    const shown = bookOnly ? specs.filter((s) => bookMoves.some((b) => b.uci === s.uci)) : specs;
    // Draw by priority: the kind that ranks higher in the user's list gets the stronger arrow.
    const prio = (k: ArrowSpec['kind']) => {
      const i = arrowPriority.indexOf(k);
      return i < 0 ? 99 : i;
    };
    const ordered = shown.map((s, i) => ({ s, i })).sort((a, b) => prio(a.s.kind) - prio(b.s.kind) || a.i - b.i).map(({ s }, i) => ({ ...s, rank: i + 1 }));
    return layoutArrows(ordered, game.orientation);
  }, [visible, settings, lineViews, sacrifices, traps, lines, bookMoves, game.orientation, coMode, arrowPriority]);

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

  // What did the last move do? (offensive / defensive / positional …)
  const lastNode = game.current;
  const parentFen = lastNode.parent ? game.tree.nodes[lastNode.parent]?.fen : null;
  const character = useMemo(() => (parentFen && lastNode.uci ? moveCharacter(parentFen, lastNode.uci) : null), [parentFen, lastNode.uci]);

  let engineStatus = '';
  if (an.engineStatus === 'loading') {
    engineStatus = an.loadProgress?.phase === 'verify' ? 'Prüfe Engine …' : an.loadProgress?.phase === 'start' ? 'Starte Stockfish …' : `Lade Stockfish 19 … ${loadPct}%${an.loadProgress?.fromCache ? ' (Cache)' : ''}`;
  } else if (an.engineStatus === 'error') {
    engineStatus = `Engine-Fehler: ${an.error}`;
  } else if (an.engineStatus === 'ready') {
    engineStatus = [
      `Stockfish 19${an.flavor === 'lite-single' ? ' Lite' : ''}`,
      depth ? `Tiefe ${depth}` : '',
      nps ? `${(nps / 1000).toFixed(0)} kN/s` : '',
      an.paused ? 'pausiert' : an.away ? 'pausiert, App nicht in Benutzung' : an.settled ? 'fertig, Ergebnis steht' : an.phase === 'trap' ? 'Fallensuche' : an.phase === 'sacrifice' ? 'Opferprüfung' : an.searching ? 'rechnet' : '',
    ].filter(Boolean).join(' · ');
  }

  const captured = useMemo(() => capturedPieces(fen), [fen]);
  const bottomSide = game.orientation;
  const topSide = bottomSide === 'w' ? 'b' : 'w';

  const openingTitle = opening ? `${opening.eco} ${opening.name}` : game.path.length ? 'Notation' : fen === START_FEN ? 'Ausgangsstellung' : 'Eigene Stellung';
  const idleTitle = coMode ? 'Co-Analysis' : 'Notation';
  const closeMenu = () => setDialog(null);

  const boardStatus = {
    off: 'Chessnut Pro über Bluetooth',
    searching: 'Suche das Brett …',
    connecting: 'Verbinde …',
    connected: `Verbunden${board.battery ? ` · Akku ${board.battery.percent} %${board.battery.charging ? ' (lädt)' : ''}` : ''}`,
    lost: 'Verbindung weg, versuche es erneut …',
    error: board.message ?? 'Verbindung fehlgeschlagen',
  }[board.state];
  const adoptBoard = (side: Color) => {
    if (confirm('Neue Partie mit der Stellung vom Brett beginnen? Die aktuelle Analyse wird ersetzt.')) setBoardError(!board.adopt(side));
  };

  // Bottom bar: "Game" and "Reset" can swap places (menu switch, e.g. for left-handers).
  const gameButton = coMode ? <button onClick={openPositionMenu}>Stellung</button> : <button onClick={() => setDialog('game')}>Game</button>;
  const resetButton = (
    <button
      className={'hold-btn' + (holding ? ' holding' : '') + (settings.analysisOn ? ' always' : '')}
      disabled={settings.analysisOn || (hintBlocked && !holding)}
      title={settings.analysisOn ? 'Analyse ist eingeschaltet – Züge werden schon gezeigt' : hintBlocked ? 'Hint-Limit für diese Partie erreicht' : 'Gedrückt halten, um die Analyse einzublenden'}
      {...holdHandlers}
    >
      Reset
      {settings.hintLimit > 0 && !settings.analysisOn && <span className="badge">{game.hintsUsed}/{settings.hintLimit}</span>}
    </button>
  );

  return (
    <div className="app">
      <section className="board-area">
        <CapturedRow captured={captured} side={topSide} />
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
        <CapturedRow captured={captured} side={bottomSide} />
      </section>

      <main className="sheet">
        <header className="sheet-head">
          <FitTitle
            title={visible ? 'Eröffnungsname aus der Lichess-Opening-Library' : undefined}
            textKey={visible ? (opening ? `${opening.eco} ${opening.name}` : openingTitle) : idleTitle}
          >
            {visible && opening && <span className="eco">{opening.eco} </span>}
            {visible ? (opening ? opening.name : openingTitle) : idleTitle}
          </FitTitle>
          <button className="icon-btn ghost-icon" onClick={game.forward} aria-label="Zug vor" title="Zug vor (→)" disabled={!game.current.children.length}>›</button>
          <button className="icon-btn ghost-icon burger" onClick={() => setDialog('menu')} aria-label="Menü und Einstellungen" title="Menü">
            <span /><span /><span />
          </button>
        </header>

        {visible && bookMoves.length > (coMode ? 0 : 1) && (
          <div className="book-hints" aria-label="Buchzüge und ihre Eröffnungen">
            {bookMoves.map((b) => {
              const names = [...new Set(b.books.flatMap((x) => x.lines))];
              const open = openHint === b.uci;
              return (
                <button key={b.uci} className={'book-hint' + (open ? ' open' : '')} onClick={() => setOpenHint(open ? null : b.uci)} title={names.join(', ')}>
                  <span className="san" style={{ color: settings.arrowColors.book }}>{b.san}</span>
                  {names.join(', ')}
                </button>
              );
            })}
          </div>
        )}

        {visible && (coMode || bookMoves.length === 0) && traps.length > 0 && (
          <div className="book-hints" aria-label="Fallen">
            {traps.map((t) => (
              <div key={t.uci}>
                <span className="san" style={{ color: settings.arrowColors.trap }}>Falle {t.san}</span> nur {t.replySan} hält{t.risky ? ' · riskant' : ''}{lines[0]?.pv[0] === t.uci ? ' · auch bester Zug' : ''}
              </div>
            ))}
          </div>
        )}

        <div className="sheet-moves">
          <MoveList tree={game.tree} currentId={game.currentId} onSelect={game.goTo} onDelete={game.deleteVariation} onPromote={game.promote} />
        </div>

        <div className="sheet-fixed">
          {gameOverText && !visible && <div className="gameover">{gameOverText}</div>}
          {board.state === 'lost' && <div className="notice small">Brett: {boardStatus}</div>}
          {board.mismatch && (
            <div className="notice small board-mismatch" role="status">
              <span>{boardError ? 'Diese Stellung ist so nicht möglich. Prüfe die Figuren.' : 'Die Figuren auf dem Brett passen nicht zur Partie. Stellung übernehmen?'}</span>
              <span className="menu-row">
                <button className="btn small" onClick={() => adoptBoard('w')}>Weiß am Zug</button>
                <button className="btn small" onClick={() => adoptBoard('b')}>Schwarz am Zug</button>
              </span>
            </div>
          )}
          {bookError && <div className="error small">{bookError}</div>}
          {an.notice && visible && <div className="notice small">{an.notice}</div>}

          {visible && (
            <EvalSummary
              white={bestWhite}
              orientation={game.orientation}
              matedSide={matedSide}
              gameOverText={gameOverText}
              depth={depth}
              character={character}
              lastSan={game.current.san || null}
              status={engineStatus}
            />
          )}

          {settings.analysisOn && (
            <details className="details" open={detailsOpen} onToggle={(e) => setDetailsOpen((e.target as HTMLDetailsElement).open)}>
              <summary>Engine-Varianten, Fallen, Opfer &amp; Buchzüge</summary>
              <div className="analysis-sections">
                <section>
                  <h3>Engine · MultiPV {settings.multipv}</h3>
                  <EngineLines fen={fen} turn={turn} views={lineViews} settings={settings} onPlay={playUci} stale={an.linesFromCache} />
                </section>
                <section>
                  <h3>Fallen</h3>
                  <TrapPanel fen={fen} turn={turn} traps={traps} phase={an.phase} done={an.fen === fen && an.trapsDone} settings={settings} onPlay={playUci} />
                </section>
                <section>
                  <h3>Opfer-Analyse</h3>
                  <SacrificePanel fen={fen} turn={turn} results={sacrifices} progress={an.sacProgress} phase={an.phase} done={an.fen === fen && an.sacDone} settings={settings} onPlay={playUci} />
                </section>
                <section>
                  <h3>Buchzüge</h3>
                  {bookMoves.length === 0 ? (
                    <p className="muted small">{bookSide ? 'Kein Buchzug in aktivierten Büchern.' : 'Buchzüge gibt es hier nur für die Farbe, die unten steht.'}</p>
                  ) : (
                    <ul className="book-moves">
                      {bookMoves.map((b) => (
                        <li key={b.uci}>
                          <button className="line-move" style={{ borderColor: settings.arrowColors.book }} onClick={() => playUci(b.uci)}>
                            <span className="san">{b.san}</span>
                            <span className="muted small">×{b.weight}</span>
                          </button>
                          <span className="small">{b.books.map((x) => `${x.bookName}: ${x.lines.join(', ')}`).join(' · ')}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </details>
          )}
        </div>
      </main>

      <nav className="bottombar" aria-label="Aktionen">
        {!settings.swapGameReset && gameButton}
        {settings.swapGameReset && resetButton}
        <button onClick={game.flip}>Rotate Board</button>
        <button onClick={() => game.deleteVariation(game.currentId)} disabled={!game.current.parent} title="Letzten Zug löschen">Takeback</button>
        {settings.swapGameReset ? gameButton : resetButton}
      </nav>

      {dialog === 'game' && (
        <Modal title="Game" onClose={closeMenu} sheet>
          <div className="menu-list">
            <button className="menu-item" onClick={() => { closeMenu(); if (confirm('Neue Partie beginnen? Die aktuelle Analyse wird ersetzt (vorher speichern, falls nötig).')) game.newGame(); }}>Neue Partie</button>
            <button className="menu-item" onClick={() => setDialog('games')}>Partien speichern &amp; laden</button>
            <button className="menu-item" onClick={() => setDialog('io')}>FEN / PGN importieren oder exportieren</button>
            <div className="menu-row">
              <button className="icon-btn" onClick={game.toStart} aria-label="Zum Anfang">⏮</button>
              <button className="icon-btn" onClick={game.back} aria-label="Zug zurück">◀</button>
              <button className="icon-btn" onClick={game.forward} aria-label="Zug vor">▶</button>
              <button className="icon-btn" onClick={game.toEnd} aria-label="Zum Ende">⏭</button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === 'position' && (
        <Modal title="Stellung" onClose={closeMenu} sheet>
          <div className="menu-list">
            <label className={'menu-item file-item' + (reading ? ' busy' : '')}>
              {reading ? 'Screenshot wird gelesen …' : 'Screenshot hochladen'}
              <span className="menu-sub">Das Bild bleibt auf deinem Gerät.</span>
              <input type="file" accept="image/*" disabled={reading} onChange={onScreenshot} />
            </label>
            {shotError && <p className="error small" role="alert">{shotError}</p>}
            <button className="menu-item" onClick={() => { setShot(null); setDialog('editor'); }}>Stellung bearbeiten</button>
            <button className="menu-item" onClick={() => { closeMenu(); game.newGame(); }}>Grundstellung</button>
            <button className="menu-item" onClick={() => setDialog('games')}>Partien speichern &amp; laden</button>
            <button className="menu-item" onClick={() => setDialog('io')}>FEN / PGN importieren oder exportieren</button>
            <div className="menu-row">
              <button className="icon-btn" onClick={game.toStart} aria-label="Zum Anfang">⏮</button>
              <button className="icon-btn" onClick={game.back} aria-label="Zug zurück">◀</button>
              <button className="icon-btn" onClick={game.forward} aria-label="Zug vor">▶</button>
              <button className="icon-btn" onClick={game.toEnd} aria-label="Zum Ende">⏭</button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === 'editor' && (
        <PositionDialog
          initial={shot?.setup ?? setupFromFen(fen, game.orientation)}
          shot={shot}
          onApply={applyPosition}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'menu' && (
        <Modal title="Menü" onClose={closeMenu} sheet>
          <div className="menu-list">
            <button className={'toggle ' + (settings.analysisOn ? 'on' : 'off')} aria-pressed={settings.analysisOn} onClick={() => update({ analysisOn: !settings.analysisOn })}>
              ANALYSIS {settings.analysisOn ? 'ON' : 'OFF'}
            </button>
            <label className="switch-row">
              <span>Reset und Game tauschen</span>
              <input type="checkbox" role="switch" checked={settings.swapGameReset} onChange={(e) => update({ swapGameReset: e.target.checked })} />
            </label>
            <button className="menu-item" disabled={!board.available} onClick={board.state === 'off' || board.state === 'error' ? board.connect : board.disconnect}>
              {board.state === 'off' || board.state === 'error' ? 'Brett verbinden' : board.state === 'connected' ? 'Brett trennen' : 'Abbrechen'}
              <span className="menu-sub">{board.available ? boardStatus : 'Dieser Browser kann kein Bluetooth'}</span>
            </button>
            <button className="menu-item" onClick={() => switchMode(!coMode)}>
              {coMode ? '‹ Zurück zur Hauptpartie' : 'Co-Analysis'}
              {!coMode && <span className="menu-sub">Eigenes Brett mit Stellungs-Editor und Screenshot</span>}
            </button>
            <button className="menu-item" onClick={() => setDialog('settings')}>Einstellungen</button>
            <button className="menu-item" onClick={() => setDialog('books')}>Eröffnungsbücher</button>
            {an.notice && <p className="notice small">{an.notice}</p>}
            <div className="menu-row">
              <span className="muted small grow">{engineStatus || 'Engine startet …'}</span>
              {an.engineStatus === 'error' ? (
                <button className="btn small" onClick={() => scheduler.restartEngine()}>Neu starten</button>
              ) : an.settled && !an.paused ? (
                <button className="btn small" onClick={() => scheduler.continueSearch()}>Weiterrechnen</button>
              ) : (
                <button className="btn small" onClick={() => (an.paused ? scheduler.resume() : scheduler.pause())} disabled={an.engineStatus !== 'ready'}>
                  {an.paused ? 'Fortsetzen' : 'Pausieren'}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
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
