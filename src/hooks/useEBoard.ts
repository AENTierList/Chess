import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { decodeBattery, decodeBoard, toPlacement } from '../board/protocol';
import { START_PLACEMENT, positionFromBoard, syncBoard } from '../board/sync';
import { createTransport, type LinkState } from '../board/transport';
import { saveGame } from '../storage/repos';
import type { Color } from '../types';
import type { useGame } from './useGame';

/** A position must stay unchanged this long before it counts (pieces are slid and lifted). */
const SETTLE_MS = 350;
/** Only complain about an unknown position after this time. */
const MISMATCH_MS = 4000;
const BATTERY_MS = 5 * 60_000;
const AUTO_KEY = 'schach-analyse.brett';

/** Any window listener for user activity should also react to this (moves on the real board). */
export const BOARD_ACTIVITY = 'brett-activity';

const remember = (on: boolean) => {
  try {
    if (on) localStorage.setItem(AUTO_KEY, '1');
    else localStorage.removeItem(AUTO_KEY);
  } catch {
    /* private mode */
  }
};
const remembered = () => {
  try {
    return localStorage.getItem(AUTO_KEY) === '1';
  } catch {
    return false;
  }
};

/** Connects the real board and plays its moves in `game`. */
export function useEBoard(game: ReturnType<typeof useGame>) {
  const transport = useMemo(createTransport, []);
  const [state, setState] = useState<LinkState>('off');
  const [message, setMessage] = useState<string | null>(null);
  const [battery, setBattery] = useState<{ percent: number; charging: boolean } | null>(null);
  /** position on the board that does not fit the game */
  const [mismatch, setMismatch] = useState<string | null>(null);

  const gameRef = useRef(game);
  gameRef.current = game;
  const seen = useRef<string | null>(null);
  const baseId = useRef('');
  const turned = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout>>();
  const complain = useRef<ReturnType<typeof setTimeout>>();

  const apply = useCallback((placement: string) => {
    const g = gameRef.current;
    clearTimeout(complain.current);
    const r = syncBoard(g.tree, baseId.current, g.currentId, placement);
    if (r.kind === 'none') {
      complain.current = setTimeout(() => setMismatch(placement), MISMATCH_MS);
      return;
    }
    setMismatch(null);
    if (r.kind === 'newGame') {
      // Nothing gets lost: the finished game goes to the saved games first.
      const id = g.savedGameId ?? g.gameId;
      saveGame({ id, name: `Brett ${new Date().toLocaleString('de-DE')}`, tree: g.tree, hintsUsed: g.hintsUsed, updatedAt: Date.now() }).catch(() => {});
      g.newGame();
      baseId.current = 'root';
      return;
    }
    baseId.current = r.nodeId;
    g.setPosition(r.tree, r.nodeId);
  }, []);

  const connect = useCallback(() => {
    if (!transport) return;
    setMessage(null);
    seen.current = null;
    baseId.current = '';
    transport.connect({
      onState(s, msg) {
        setState(s);
        setMessage(msg ?? null);
        if (s === 'connected') {
          remember(true);
          transport.requestBattery();
        }
      },
      onData(data) {
        const b = decodeBattery(data);
        if (b) {
          setBattery(b);
          return;
        }
        const squares = decodeBoard(data);
        if (!squares) return;
        // Set up from the other side? Recognised by the starting position.
        const straight = toPlacement(squares);
        const reversed = toPlacement([...squares].reverse());
        if (straight === START_PLACEMENT) turned.current = false;
        else if (reversed === START_PLACEMENT) turned.current = true;
        const placement = turned.current ? reversed : straight;
        if (placement === seen.current) return;
        seen.current = placement;
        window.dispatchEvent(new Event(BOARD_ACTIVITY));
        clearTimeout(settle.current);
        clearTimeout(complain.current);
        settle.current = setTimeout(() => apply(placement), SETTLE_MS);
      },
    });
  }, [transport, apply]);

  const disconnect = useCallback(() => {
    remember(false);
    clearTimeout(settle.current);
    clearTimeout(complain.current);
    transport?.disconnect();
    setState('off');
    setMessage(null);
    setMismatch(null);
    setBattery(null);
  }, [transport]);

  /** Takes the position on the board as a new starting point. */
  const adopt = useCallback(
    (turn: Color): boolean => {
      const fen = mismatch && positionFromBoard(mismatch, turn);
      if (!fen) return false;
      gameRef.current.newGame(fen);
      baseId.current = 'root';
      setMismatch(null);
      return true;
    },
    [mismatch],
  );

  // The iPhone app may connect without a tap; browsers insist on one.
  const { restored } = game;
  useEffect(() => {
    if (restored && transport && transport.kind !== 'web' && (transport.kind === 'sim' || remembered())) connect();
  }, [restored, transport, connect]);

  // Another board (main game / co-analysis): judge the real board against that one.
  useEffect(() => {
    baseId.current = '';
    if (state === 'connected' && seen.current) apply(seen.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.sessionKey]);

  // Keep battery level fresh and the screen on while connected.
  useEffect(() => {
    if (state !== 'connected' || !transport) return;
    const t = setInterval(() => transport.requestBattery(), BATTERY_MS);
    let lock: { release(): Promise<void> } | null = null;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      (navigator as any).wakeLock?.request('screen').then((l: typeof lock) => (lock = l)).catch(() => {});
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', hold);
      lock?.release().catch(() => {});
    };
  }, [state, transport]);

  return { available: !!transport, state, message, battery, mismatch, connect, disconnect, adopt };
}
