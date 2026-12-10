import { useEffect, useRef, useState } from 'react';
import { AnalysisScheduler, type AnalysisState } from '../analysis/AnalysisScheduler';
import type { Settings } from '../settings/settings';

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

  useEffect(() => {
    if (fen) scheduler.analyze(fen);
  }, [scheduler, fen]);

  return { state, scheduler };
}
