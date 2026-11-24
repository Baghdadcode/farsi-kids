import { describe, expect, it } from 'vitest';
import { DEFAULT_OUTFIT, ITEMS, nextItem, toggleItem, wearable } from './wardrobe';

const item = (id: string) => ITEMS.find((i) => i.id === id)!;

describe('Pishis garderob', () => {
  it('Pishi har skjorta från början och inget annat', () => {
    expect(wearable({}, 0)).toEqual(DEFAULT_OUTFIT);
    expect(wearable({ head: 'hat', body: 'sweater' }, 0)).toEqual({ body: 'shirt' });
  });
  it('låser upp plagg med stjärnor', () => {
    expect(nextItem(0)?.id).toBe('hat');
    expect(nextItem(5)?.id).toBe('sweater');
    expect(nextItem(100)).toBeNull();
    expect(wearable({ head: 'hat', body: 'sweater' }, 12)).toEqual({ head: 'hat', body: 'sweater' });
  });
  it('tar på och av plagg; kroppen går tillbaka till skjortan', () => {
    let o = toggleItem(DEFAULT_OUTFIT, item('hat'));
    expect(o).toEqual({ body: 'shirt', head: 'hat' });
    o = toggleItem(o, item('crown'));
    expect(o.head).toBe('crown');
    o = toggleItem(o, item('crown'));
    expect(o.head).toBeUndefined();
    o = toggleItem(o, item('sweater'));
    expect(o.body).toBe('sweater');
    expect(toggleItem(o, item('sweater')).body).toBe('shirt');
  });
});
