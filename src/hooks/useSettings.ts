import { useCallback, useState } from 'react';
import { loadSettings, sanitizeSettings, saveSettings, type Settings } from '../settings/settings';

export function useSettings() {
  const [settings, setState] = useState<Settings>(() => loadSettings());
  const update = useCallback((patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) => {
    setState((prev) => {
      const p = typeof patch === 'function' ? patch(prev) : patch;
      const next = sanitizeSettings({ ...prev, ...p });
      saveSettings(next);
      return next;
    });
  }, []);
  return [settings, update] as const;
}
