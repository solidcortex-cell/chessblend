import type { PhraseLanguage } from './phrases';

/** Languages translated in this folder. */
export type Language = 'en' | PhraseLanguage;

export interface LanguageInfo {
  code: string;
  label: string;
  dir: 'ltr' | 'rtl';
}

export const LANGUAGES: LanguageInfo[] = [
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'ar', label: 'العربية', dir: 'rtl' },
  { code: 'es', label: 'Español', dir: 'ltr' },
  { code: 'it', label: 'Italiano', dir: 'ltr' },
  { code: 'de', label: 'Deutsch', dir: 'ltr' },
];

const RIGHT_TO_LEFT = /^(ar|dv|fa|he|ku|ps|sd|ug|ur|yi)\b/;

export const isOwnLanguage = (code: string): code is Language => LANGUAGES.some((item) => item.code === code);

/** Weglot languages that are not translated here already, named in their own language. */
export function extraLanguages(codes: string[]): LanguageInfo[] {
  return codes.filter((code) => !isOwnLanguage(code)).map((code) => ({
    code,
    label: new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code,
    dir: RIGHT_TO_LEFT.test(code) ? 'rtl' : 'ltr',
  }));
}

/** The saved choice, or the browser's language on a first visit, or English. */
export function pickLanguage(saved: string | null, browser: string, available: LanguageInfo[]): string {
  const has = (code: string) => available.some((item) => item.code === code);
  if (saved && has(saved)) return saved;
  const preferred = browser.slice(0, 2).toLowerCase();
  return has(preferred) ? preferred : 'en';
}
