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

  it('keeps chess notation and PGN data unchanged in every language', () => {
    const chessData = [
      'O-O',
      'O-O-O',
      'Kg1',
      'Qh4',
      'Rac1',
      'exf8=Q',
      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0',
      '[Event "Club game"]',
    ];
    for (const value of chessData) {
      for (const language of TRANSLATED) {
        expect(translatePhrase(value, language)).toBe(value);
      }
    }
  });

  it('prefers specific templates and does not rewrite ordinary prose with one-word templates', () => {
    for (const language of TRANSLATED) {
      const translated = translatePhrase('7 of 42 games', language);
      expect(translated).not.toMatch(/\bof\b/);
      expect(translated).toContain('7');
      expect(translated).toContain('42');
    }
    expect(translatePhrase('7 of 42 games', 'my')).toBe('ဂိမ်း 42 ခုထဲက 7');
    const prose = 'Play moves for either side on an open board.';
    expect(translatePhrase(prose, 'my')).toBe(prose);
  });

  it('uses corrected Burmese terms for chess pieces and labels', () => {
    expect(PHRASES['Bishop']?.[7]).toBe('ဆင်');
    expect(PHRASES['Knight']?.[7]).toBe('မြင်း');
    expect(PHRASES['PREMOVE']?.[7]).toBe('ကြိုတင်ရွေ့');
    expect(PHRASES['Move explanation']?.[7]).toMatch(/[\u1000-\u109f]/);
    expect(translatePhrase('Lichess', 'my')).toBe('Lichess');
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
