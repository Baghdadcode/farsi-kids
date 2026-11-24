import { describe, expect, it } from 'vitest';
import { deviceLanguage } from './language';

describe('gränssnittsspråk från enheten', () => {
  it('väljer det första språket som appen har', () => {
    expect(deviceLanguage(['sv-SE', 'en-US'])).toBe('sv');
    expect(deviceLanguage(['en-GB'])).toBe('en');
    expect(deviceLanguage(['fa-IR', 'sv-SE'])).toBe('sv');
  });

  it('faller tillbaka på engelska', () => {
    expect(deviceLanguage(['fa-IR', 'de-DE'])).toBe('en');
    expect(deviceLanguage([])).toBe('en');
  });
});
