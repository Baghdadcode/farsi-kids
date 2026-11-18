import { describe, expect, it } from 'vitest';
import { distinctForms, fromPersianDigits, letterForm, localDate, toPersianDigits, ZWJ } from './persian';

describe('persiska siffror', () => {
  it('byter 0–9 mot ۰–۹', () => {
    expect(toPersianDigits(2026)).toBe('۲۰۲۶');
    expect(toPersianDigits('8 av 32')).toBe('۸ av ۳۲');
  });
  it('går att vända tillbaka', () => {
    expect(fromPersianDigits('۱۲۳۴۵۶۷۸۹۰')).toBe('1234567890');
    expect(fromPersianDigits('٣')).toBe('3');
  });
});

describe('bokstavsformer', () => {
  it('ger fyra former för bokstäver som binder åt båda håll', () => {
    expect(letterForm('ب', 'dual', 'isolated')).toBe('ب');
    expect(letterForm('ب', 'dual', 'initial')).toBe('ب' + ZWJ);
    expect(letterForm('ب', 'dual', 'medial')).toBe(ZWJ + 'ب' + ZWJ);
    expect(letterForm('ب', 'dual', 'final')).toBe(ZWJ + 'ب');
    expect(distinctForms('dual')).toEqual(['isolated', 'initial', 'medial', 'final']);
  });
  it('bokstäver som bara binder åt höger har två former', () => {
    expect(letterForm('ا', 'right', 'initial')).toBe('ا');
    expect(letterForm('ا', 'right', 'medial')).toBe(ZWJ + 'ا');
    expect(distinctForms('right')).toEqual(['isolated', 'final']);
  });
});

describe('lokalt datum', () => {
  it('formaterar som YYYY-MM-DD', () => {
    expect(localDate(new Date(2026, 10, 9))).toBe('2026-11-09');
  });
});
