import { describe, expect, it } from 'vitest';
import { interfacePhrases } from '../scripts/interface-phrases.mjs';
import { PHRASES, PHRASE_TEMPLATES } from '../src/i18n/phrases';
import { SCREEN_PHRASES, SCREEN_TEMPLATES } from '../src/i18n/screenPhrases';
import { translatePhrase } from '../src/i18n/translate';

const templates = [...SCREEN_TEMPLATES, ...PHRASE_TEMPLATES];

describe('interface translations', () => {
  it('has every phrase in the interface', () => {
    const missing = [...interfacePhrases()]
      .filter(([phrase]) => (phrase.includes('{{') ? !templates.some((t) => t.source === phrase) : !(phrase in SCREEN_PHRASES) && !(phrase in PHRASES)))
      .map(([phrase, file]) => `${file}: ${phrase}`);
    // Add these to src/i18n/screenPhrases.ts in all four languages.
    expect(missing).toEqual([]);
  });

  it('keeps every value in every language', () => {
    const values = (text: string) => (text.match(/\{\{\d+\}\}/g) ?? []).sort().join();
    for (const { source, values: translations } of SCREEN_TEMPLATES) {
      for (const text of translations) expect(values(text), source).toBe(values(source));
    }
    for (const [source, translations] of Object.entries(SCREEN_PHRASES)) expect(translations.every((t) => t.trim()), source).toBe(true);
  });

  it('never mixes two languages in one sentence', () => {
    const unknown = 'They choose their most frequent move 71% of the time in repeated positions.';
    expect(translatePhrase(unknown, 'ar')).toBe(unknown);
    expect(translatePhrase('A typical player', 'ar')).toBe('A typical player');
  });

  it('translates whole sentences, with the phrases inside them', () => {
    expect(translatePhrase('What is Mikhail Tal thinking?', 'es')).toBe('¿Qué está pensando Mikhail Tal?');
    expect(translatePhrase('Learned from 3 games.', 'de')).toBe('Gelernt aus 3 Partien.');
    expect(translatePhrase('3 won, 1 drawn, 2 lost', 'ar')).toBe('3 فوز، 1 تعادل، 2 خسارة');
    expect(translatePhrase('1 move, just now', 'es')).toBe('1 jugada, ahora mismo');
    expect(translatePhrase('Nf3 was better.', 'it')).toBe('Nf3 era migliore.');
    expect(translatePhrase('Nf3 was better, by 1.2 pawns.', 'it')).toBe('Nf3 era migliore, di 1.2 pedoni.');
  });
});
