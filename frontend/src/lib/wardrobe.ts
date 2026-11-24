/**
 * Pishis garderob: kläder som barnet låser upp med stjärnor.
 *
 * Stjärnor spenderas inte – de räknar vad barnet lärt sig (en per bokstav och ord),
 * så ett plagg som en gång låsts upp förblir upplåst. Valda kläder sparas per barn
 * på enheten; det är bara utseende, inget som behöver synkas.
 */
import { useCallback, useEffect, useState } from 'react';

export type Slot = 'head' | 'body' | 'neck' | 'face';
export type ItemId = 'shirt' | 'hat' | 'sweater' | 'scarf' | 'glasses' | 'crown';

export interface WardrobeItem {
  id: ItemId;
  slot: Slot;
  /** Antal stjärnor som krävs. */
  stars: number;
}

export const ITEMS: WardrobeItem[] = [
  { id: 'shirt', slot: 'body', stars: 0 },
  { id: 'hat', slot: 'head', stars: 5 },
  { id: 'sweater', slot: 'body', stars: 12 },
  { id: 'scarf', slot: 'neck', stars: 20 },
  { id: 'glasses', slot: 'face', stars: 30 },
  { id: 'crown', slot: 'head', stars: 45 },
];

export type Outfit = Partial<Record<Slot, ItemId>>;

export const DEFAULT_OUTFIT: Outfit = { body: 'shirt' };

export function isUnlocked(item: WardrobeItem, stars: number): boolean {
  return stars >= item.stars;
}

/** Nästa plagg som går att låsa upp, eller null när allt är upplåst. */
export function nextItem(stars: number): WardrobeItem | null {
  return ITEMS.find((i) => !isUnlocked(i, stars)) ?? null;
}

/** Tar på eller av ett plagg. Kroppen har alltid något på sig (skjortan). */
export function toggleItem(outfit: Outfit, item: WardrobeItem): Outfit {
  const next = { ...outfit };
  if (next[item.slot] === item.id) {
    if (item.slot === 'body') next.body = 'shirt';
    else delete next[item.slot];
  } else {
    next[item.slot] = item.id;
  }
  return next;
}

/** Tar bort plagg som barnet inte (längre) har låst upp, t.ex. på en annan profil. */
export function wearable(outfit: Outfit, stars: number): Outfit {
  const out: Outfit = { ...DEFAULT_OUTFIT };
  for (const [slot, id] of Object.entries(outfit) as [Slot, ItemId][]) {
    const item = ITEMS.find((i) => i.id === id && i.slot === slot);
    if (item && isUnlocked(item, stars)) out[slot] = id;
  }
  return out;
}

const key = (childId: string) => `farsi.pishi.${childId}`;

export function loadOutfit(childId: string): Outfit {
  try {
    const raw = localStorage.getItem(key(childId));
    return raw ? { ...DEFAULT_OUTFIT, ...(JSON.parse(raw) as Outfit) } : DEFAULT_OUTFIT;
  } catch {
    return DEFAULT_OUTFIT;
  }
}

export function saveOutfit(childId: string, outfit: Outfit) {
  try {
    localStorage.setItem(key(childId), JSON.stringify(outfit));
  } catch {
    /* privat läge: kläderna gäller bara den här sessionen */
  }
}

/** Barnets valda kläder, filtrerade till det som är upplåst. */
export function useOutfit(childId: string | undefined, stars: number): [Outfit, (o: Outfit) => void] {
  const [outfit, setOutfit] = useState<Outfit>(() => (childId ? loadOutfit(childId) : DEFAULT_OUTFIT));
  useEffect(() => {
    setOutfit(childId ? loadOutfit(childId) : DEFAULT_OUTFIT);
  }, [childId]);
  const update = useCallback(
    (o: Outfit) => {
      setOutfit(o);
      if (childId) saveOutfit(childId, o);
    },
    [childId],
  );
  return [wearable(outfit, stars), update];
}
