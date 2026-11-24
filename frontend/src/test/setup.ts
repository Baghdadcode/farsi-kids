import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

// jsdom saknar canvas; komponenterna hanterar null-kontext. Tysta varningen.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

// Testerna är skrivna på svenska: låt enheten "ha" svenska som språk.
Object.defineProperty(window.navigator, 'languages', { value: ['sv-SE'], configurable: true });
