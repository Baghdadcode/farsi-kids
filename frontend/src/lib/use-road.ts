import { useMemo } from 'react';
import { useApp } from './app-context';
import { buildRoad, type Stop } from './road';

/** Bokstavsvägen för barnets språk (null tills innehållet laddats). */
export function useRoad(): Stop[] | null {
  const { path, alphabet } = useApp();
  return useMemo(() => (path && alphabet ? buildRoad(path, alphabet) : null), [path, alphabet]);
}
