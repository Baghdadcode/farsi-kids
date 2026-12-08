import { useCallback, useEffect, useState } from 'react';
import { useApp } from './app-context';
import type { ProgressSummary } from './api';
import { localDate } from './persian';

/** Den aktiva profilens framsteg (stjärnor, minne). `reload` hämtar om dem efter en övning. */
export function useSummary(): [ProgressSummary | null, () => Promise<ProgressSummary | null>] {
  const { api, account } = useApp();
  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const reload = useCallback(async () => {
    if (!account) return null;
    try {
      const s = await api.summary(localDate());
      setSummary(s);
      return s;
    } catch {
      return null;
    }
  }, [api, account]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return [summary, reload];
}
