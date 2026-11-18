/** Hjälpfunktioner för persisk skrift: siffror och bokstavsformer. */

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Byter västerländska siffror (0–9) mot persiska (۰–۹). Övrig text lämnas orörd. */
export function toPersianDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

/** Byter persiska och arabisk-indiska siffror tillbaka till 0–9. */
export function fromPersianDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** Zero-width joiner: får typsnittet att rita bokstaven i sammanbunden form. */
export const ZWJ = '‍';

export type Joining = 'dual' | 'right';
export type FormName = 'isolated' | 'initial' | 'medial' | 'final';
export const FORM_NAMES: FormName[] = ['isolated', 'initial', 'medial', 'final'];

/**
 * Textsträng som visar bokstaven i en viss position. Bokstäver som bara binder åt
 * höger (ا د ذ ر ز ژ و) har ingen egen början-/mittenform: början = fristående,
 * mitten = slut.
 */
export function letterForm(char: string, joining: Joining, form: FormName): string {
  const joinsLeft = joining === 'dual';
  switch (form) {
    case 'isolated':
      return char;
    case 'initial':
      return joinsLeft ? char + ZWJ : char;
    case 'medial':
      return joinsLeft ? ZWJ + char + ZWJ : ZWJ + char;
    case 'final':
      return ZWJ + char;
  }
}

/** De former som faktiskt skiljer sig åt visuellt för bokstaven. */
export function distinctForms(joining: Joining): FormName[] {
  return joining === 'dual' ? FORM_NAMES : ['isolated', 'final'];
}

/** Barnets lokala datum som YYYY-MM-DD (används för serier). */
export function localDate(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
