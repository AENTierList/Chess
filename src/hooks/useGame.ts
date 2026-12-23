import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addMove, createTree, deleteNode, pathTo, promoteNode, type GameTree, type MoveInput } from '../chess/gameTree';
import { START_FEN } from '../chess/position';
import { loadSession, saveSession, type SessionKey, type SessionState } from '../storage/repos';
import type { Color } from '../types';

const newGameId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export interface GameState {
  tree: GameTree;
  currentId: string;
  orientation: Color;
  gameId: string;
  hintsUsed: number;
  savedGameId?: string;
}

const fresh = (fen = START_FEN): GameState => ({
  tree: createTree(fen),
  currentId: 'root',
  orientation: 'w',
  gameId: newGameId(),
  hintsUsed: 0,
});

/** Game tree + navigation, auto-saved to IndexedDB and restored after reload. */
export function useGame(sessionKey: SessionKey = 'current') {
  const [state, setState] = useState<GameState>(() => fresh());
  const [restored, setRestored] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadSession(sessionKey)
      .then((s) => {
        if (s && s.tree?.nodes?.[s.currentId]) setState(s as GameState);
      })
      .catch(() => {})
      .finally(() => setRestored(true));
  }, [sessionKey]);

  useEffect(() => {
    if (!restored) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveSession(state as SessionState, sessionKey).catch(() => {});
    }, 250);
  }, [state, restored, sessionKey]);

  const current = state.tree.nodes[state.currentId];
  const path = useMemo(() => pathTo(state.tree, state.currentId), [state.tree, state.currentId]);

  // Validates synchronously so callers (board) know immediately whether the move was legal.
  const tryMove = useCallback(
    (m: MoveInput): boolean => {
      const r = addMove(state.tree, state.currentId, m);
      if (!r) return false;
      setState((s) => (s.tree === state.tree && s.currentId === state.currentId ? { ...s, tree: r.tree, currentId: r.nodeId } : s));
      return true;
    },
    [state.tree, state.currentId],
  );

  const goTo = useCallback((id: string) => setState((s) => (s.tree.nodes[id] ? { ...s, currentId: id } : s)), []);
  const back = useCallback(() => setState((s) => {
    const p = s.tree.nodes[s.currentId].parent;
    return p ? { ...s, currentId: p } : s;
  }), []);
  const forward = useCallback(() => setState((s) => {
    const c = s.tree.nodes[s.currentId].children[0];
    return c ? { ...s, currentId: c } : s;
  }), []);
  const toStart = useCallback(() => setState((s) => ({ ...s, currentId: s.tree.rootId })), []);
  const toEnd = useCallback(() => setState((s) => {
    let id = s.currentId;
    while (s.tree.nodes[id].children.length) id = s.tree.nodes[id].children[0];
    return { ...s, currentId: id };
  }), []);
  const flip = useCallback(() => setState((s) => ({ ...s, orientation: s.orientation === 'w' ? 'b' : 'w' })), []);
  const setOrientation = useCallback((o: Color) => setState((s) => ({ ...s, orientation: o })), []);
  /** Jumps to a node of a possibly changed tree (moves made on the real board). */
  const setPosition = useCallback((tree: GameTree, currentId: string) => setState((s) => (s.tree === tree && s.currentId === currentId ? s : { ...s, tree, currentId })), []);
  const newGame = useCallback((fen = START_FEN) => setState((s) => ({ ...fresh(fen), orientation: s.orientation })), []);
  const loadTree = useCallback((tree: GameTree, opts?: { hintsUsed?: number; savedGameId?: string; gameId?: string }) =>
    setState((s) => ({
      ...s,
      tree,
      currentId: tree.rootId,
      gameId: opts?.gameId ?? newGameId(),
      hintsUsed: opts?.hintsUsed ?? 0,
      savedGameId: opts?.savedGameId,
    })), []);
  const deleteVariation = useCallback((id: string) => setState((s) => {
    const node = s.tree.nodes[id];
    if (!node || node.parent === null) return s;
    const inPath = pathTo(s.tree, s.currentId).some((n) => n.id === id);
    return { ...s, tree: deleteNode(s.tree, id), currentId: inPath ? node.parent : s.currentId };
  }), []);
  const promote = useCallback((id: string) => setState((s) => ({ ...s, tree: promoteNode(s.tree, id) })), []);
  const useHint = useCallback(() => setState((s) => ({ ...s, hintsUsed: s.hintsUsed + 1 })), []);
  const setSavedGameId = useCallback((id: string) => setState((s) => ({ ...s, savedGameId: id })), []);
  const setHeaders = useCallback((headers: Record<string, string>) => setState((s) => ({ ...s, tree: { ...s.tree, headers } })), []);

  return {
    ...state,
    sessionKey,
    restored,
    current,
    path,
    move: tryMove,
    goTo,
    back,
    forward,
    toStart,
    toEnd,
    flip,
    setOrientation,
    setPosition,
    newGame,
    loadTree,
    deleteVariation,
    promote,
    useHint,
    setSavedGameId,
    setHeaders,
  };
}
