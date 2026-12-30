import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../src/i18n';
import { LANGUAGES as OWN, extraLanguages, pickLanguage } from '../src/i18n/languages';
import { translatePhrase } from '../src/i18n/translate';
import { PHRASES, PHRASE_TEMPLATES } from '../src/i18n/phrases';

describe('interface translation', () => {
  it('offers English, Arabic, Spanish, Italian and German with Arabic RTL', () => {
    expect(LANGUAGES.map((item) => item.code)).toEqual(['en', 'ar', 'es', 'it', 'de']);
    expect(LANGUAGES.find((item) => item.code === 'ar')?.dir).toBe('rtl');
    expect(LANGUAGES.filter((item) => item.code !== 'ar').every((item) => item.dir === 'ltr')).toBe(true);
  });

  it('adds the other languages of a Weglot project, without repeating ours', () => {
    const extra = extraLanguages(['ar', 'fr', 'he', 'pt-br']);
    expect(extra.map((item) => [item.code, item.dir])).toEqual([['fr', 'ltr'], ['he', 'rtl'], ['pt-br', 'ltr']]);
    expect(extra[0].label).toBe('français');
  });

  it('starts in the saved language, then the browser’s, then English', () => {
    expect(pickLanguage('de', 'ar-EG', OWN)).toBe('de');
    expect(pickLanguage(null, 'ar-EG', OWN)).toBe('ar');
    expect(pickLanguage('fr', 'ja', OWN)).toBe('en');
    expect(pickLanguage('fr', 'ja', [...OWN, ...extraLanguages(['fr'])])).toBe('fr');
  });

  it('translates known phrases into every language', () => {
    const english = 'Import games';
    expect(PHRASES[english]).toHaveLength(4);
    expect(translatePhrase(english, 'en')).toBe(english);
    for (const language of ['ar', 'es', 'it', 'de'] as const) {
      const translated = translatePhrase(english, language);
      expect(translated).not.toBe(english);
      expect(translated.length).toBeGreaterThan(2);
    }
  });

  it('keeps values inside sentence templates', () => {
    const sample = '7 of 42 games';
    expect(PHRASE_TEMPLATES.some((item) => item.source === '{{0}} of {{1}} games')).toBe(true);
    for (const language of ['ar', 'es', 'it', 'de'] as const) {
      const translated = translatePhrase(sample, language);
      expect(translated).toContain('7');
      expect(translated).toContain('42');
      expect(translated).not.toBe(sample);
    }
  });
});
