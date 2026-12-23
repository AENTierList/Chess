import { useEffect, useRef, useState } from 'react';
import { AnalysisScheduler, type AnalysisState } from '../analysis/AnalysisScheduler';
import { BOARD_ACTIVITY } from './useEBoard';
import type { Settings } from '../settings/settings';

/** Untouched for this long (ms): the engine pauses until the next touch. */
const IDLE_MS = 5 * 60_000;

/** Owns the single AnalysisScheduler (and with it the single engine instance). */
export function useAnalysis(settings: Settings, fen: string | null, active: boolean) {
  const ref = useRef<AnalysisScheduler | null>(null);
  if (!ref.current) ref.current = new AnalysisScheduler(settings);
  const scheduler = ref.current;
  const [state, setState] = useState<AnalysisState>(scheduler.state);

  useEffect(() => {
    const unsub = scheduler.subscribe(setState);
    scheduler.startEngine();
    return () => {
      unsub();
    };
  }, [scheduler]);

  useEffect(() => () => scheduler.dispose(), [scheduler]);

  useEffect(() => {
    scheduler.updateSettings(settings);
  }, [scheduler, settings]);

  useEffect(() => {
    scheduler.setActive(active);
  }, [scheduler, active]);

  // Battery saver: no engine work while the app is in the background or untouched for a while.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let idle = false;
    const update = () => scheduler.setAway(document.hidden || idle);
    const touched = () => {
      clearTimeout(timer);
      if (idle) {
        idle = false;
        update();
      }
      timer = setTimeout(() => {
        idle = true;
        update();
      }, IDLE_MS);
    };
    const events = ['pointerdown', 'keydown', 'wheel', BOARD_ACTIVITY];
    events.forEach((e) => window.addEventListener(e, touched, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', update);
    touched();
    update();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, touched, { capture: true }));
      document.removeEventListener('visibilitychange', update);
    };
  }, [scheduler]);

  useEffect(() => {
    if (fen) scheduler.analyze(fen);
  }, [scheduler, fen]);

  return { state, scheduler };
}
