import { describe, expect, it } from 'vitest';
import { LANGUAGES, translatePhrase } from '../src/i18n';
import { PHRASES, PHRASE_TEMPLATES } from '../src/i18n/phrases';

const TRANSLATED = ['ar', 'es', 'it', 'de', 'fr', 'hu', 'id', 'my'] as const;

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{(\d+)\}\}/g)].map((match) => match[1]).sort();
}

describe('interface translation', () => {
  it('offers English, Arabic, Spanish, Italian, German, French, Hungarian, Indonesian and Burmese with Arabic RTL', () => {
    expect(LANGUAGES.map((item) => item.code)).toEqual(['en', 'ar', 'es', 'it', 'de', 'fr', 'hu', 'id', 'my']);
    expect(LANGUAGES.find((item) => item.code === 'ar')?.dir).toBe('rtl');
    expect(LANGUAGES.filter((item) => item.code !== 'ar').every((item) => item.dir === 'ltr')).toBe(true);
  });

  it('translates known phrases into every language', () => {
    const english = 'Import games';
    expect(PHRASES[english]).toHaveLength(8);
    expect(translatePhrase(english, 'en')).toBe(english);
    for (const language of TRANSLATED) {
      const translated = translatePhrase(english, language);
      expect(translated).not.toBe(english);
      expect(translated.length).toBeGreaterThan(2);
    }
    expect(translatePhrase(english, 'my')).toMatch(/[\u1000-\u109f]/);
  });

  it('keeps values inside sentence templates', () => {
    const sample = '7 of 42 games';
    expect(PHRASE_TEMPLATES.some((item) => item.source === '{{0}} of {{1}} games')).toBe(true);
    for (const language of TRANSLATED) {
      const translated = translatePhrase(sample, language);
      expect(translated).toContain('7');
      expect(translated).toContain('42');
      expect(translated).not.toBe(sample);
    }
  });

  it('has eight non-empty values for every phrase and template with matching placeholders', () => {
    for (const values of Object.values(PHRASES)) {
      expect(values).toHaveLength(8);
      for (const value of values) expect(value.trim().length).toBeGreaterThan(0);
    }
    for (const template of PHRASE_TEMPLATES) {
      expect(template.values).toHaveLength(8);
      const source = placeholders(template.source);
      for (const value of template.values) {
        expect(value.trim().length).toBeGreaterThan(0);
        expect(placeholders(value)).toEqual(source);
      }
    }
  });
});
