import type { HelpLanguage } from './api';

/** Språk som gränssnittet (allt utom persiskan) finns på. */
export const HELP_LANGUAGES: HelpLanguage[] = ['sv', 'en'];

/**
 * Gränssnittsspråk från enhetens inställningar: det första språket i användarens
 * lista som appen har (t.ex. `sv-SE` → `sv`). Annars engelska.
 */
export function deviceLanguage(languages: readonly string[] | undefined = globalThis.navigator?.languages): HelpLanguage {
  for (const tag of languages ?? []) {
    const primary = tag.toLowerCase().split('-')[0] as HelpLanguage;
    if (HELP_LANGUAGES.includes(primary)) return primary;
  }
  return 'en';
}

export function isHelpLanguage(v: string | null): v is HelpLanguage {
  return v !== null && (HELP_LANGUAGES as string[]).includes(v);
}
