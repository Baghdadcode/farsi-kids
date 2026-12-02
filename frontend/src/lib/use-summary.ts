import { useCallback, useEffect, useState } from 'react';
import { useApp } from './app-context';
import type { ChildSummary } from './api';
import { localDate } from './persian';

/** Den aktiva profilens framsteg (stjärnor, minne). `reload` hämtar om dem efter en övning. */
export function useSummary(): [ChildSummary | null, () => Promise<ChildSummary | null>] {
  const { api, activeChild } = useApp();
  const [summary, setSummary] = useState<ChildSummary | null>(null);
  const reload = useCallback(async () => {
    if (!activeChild) return null;
    try {
      const s = await api.summary(activeChild.id, localDate());
      setSummary(s);
      return s;
    } catch {
      return null;
    }
  }, [api, activeChild]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return [summary, reload];
}
