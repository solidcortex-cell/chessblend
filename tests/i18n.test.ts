import { describe, expect, it } from 'vitest';
import { LANGUAGES, translatePhrase } from '../src/i18n';
import { PHRASES, PHRASE_TEMPLATES } from '../src/i18n/phrases';

const TRANSLATED = ['ar', 'es', 'it', 'de', 'fr', 'hu', 'id', 'my', 'hi'] as const;

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{(\d+)\}\}/g)].map((match) => match[1]).sort();
}

describe('interface translation', () => {
  it('offers English, Arabic, Spanish, Italian, German, French, Hungarian, Indonesian, Burmese and Hindi with Arabic RTL', () => {
    expect(LANGUAGES.map((item) => item.code)).toEqual(['en', 'ar', 'es', 'it', 'de', 'fr', 'hu', 'id', 'my', 'hi']);
    expect(LANGUAGES.find((item) => item.code === 'hi')?.label).toBe('हिन्दी');
    expect(LANGUAGES.find((item) => item.code === 'ar')?.dir).toBe('rtl');
    expect(LANGUAGES.filter((item) => item.code !== 'ar').every((item) => item.dir === 'ltr')).toBe(true);
  });

  it('translates known phrases into every language', () => {
    const english = 'Import games';
    expect(PHRASES[english]).toHaveLength(9);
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
    expect(PHRASES['King']?.[7]).toBe('ဘုရင်');
    expect(PHRASES['Queen']?.[7]).toBe('မိဖုရား');
    expect(PHRASES['Rook']?.[7]).toBe('ရထား');
    expect(PHRASES['Bishop']?.[7]).toBe('ဆင်');
    expect(PHRASES['Knight']?.[7]).toBe('မြင်း');
    expect(PHRASES['Pawn']?.[7]).toBe('စစ်သား');
    expect(PHRASES['Check']?.[7]).toBe('ခွေ');
    expect(PHRASES['Checkmate']?.[7]).toBe('အပ်ကွက်');
    expect(PHRASES['Stalemate']?.[7]).toBe('သရေကွက်');
    expect(PHRASES['Castling']?.[7]).toContain('နေရာလဲရွှေ့ခြင်း');
    expect(PHRASES['Premove']?.[7]).toBe('ကြိုတင်ရွေ့');
    expect(PHRASES['PREMOVE']?.[7]).toBe('ကြိုတင်ရွေ့');
    expect(PHRASES['Repertoire']?.[7]).toBe('အဖွင့်စာရင်း');
    expect(PHRASES['Reckless']?.[7]).toBe('Reckless');
    expect(PHRASES['Move explanation']?.[7]).toMatch(/[\u1000-\u109f]/);
    expect(translatePhrase('Lichess', 'my')).toBe('Lichess');
    expect(translatePhrase('Reckless · depth 12', 'my')).toBe('Reckless · အတိမ်အနက် 12');
  });

  it('uses proofread Hindi chess terms and keeps Hindi values complete', () => {
    expect(PHRASES['King']?.[8]).toBe('राजा');
    expect(PHRASES['Queen']?.[8]).toBe('रानी');
    expect(PHRASES['Rook']?.[8]).toBe('हाथी');
    expect(PHRASES['Bishop']?.[8]).toBe('ऊँट');
    expect(PHRASES['Knight']?.[8]).toBe('घोड़ा');
    expect(PHRASES['Pawn']?.[8]).toBe('प्यादा');
    expect(PHRASES['Check']?.[8]).toBe('शह');
    expect(PHRASES['Checkmate']?.[8]).toBe('शहमात');
    expect(PHRASES['Stalemate']?.[8]).toBe('स्टेलमेट');
    expect(PHRASES['Blunder']?.[8]).toBe('बड़ी गलती');
    expect(PHRASES['Brilliant move']?.[8]).toBe('शानदार चाल');
    expect(PHRASES['Draw']?.[8]).toBe('ड्रॉ');
    expect(PHRASES['Opening']?.[8]).toBe('ओपनिंग');
    expect(PHRASES['Repertoire']?.[8]).toBe('रिपर्टॉयर');
    expect(translatePhrase('Import games', 'hi')).toBe('खेल आयात करें');
    expect(translatePhrase('7 of 42 games', 'hi')).toBe('42 खेलों में से 7');
    expect(translatePhrase('Threatens Qh7+ — checkmate on h7.', 'hi')).toBe(
      'Qh7+ की धमकी — h7 पर शहमात।',
    );
    expect(translatePhrase("White to move. Reckless (depth 12) prefers 1. e4: Improves the piece placement without an immediate capture or check. The evaluation is +0.31 from White's side.", 'hi')).toContain('Reckless');
    const values = [
      ...Object.values(PHRASES).map((item) => item[8]),
      ...PHRASE_TEMPLATES.map((item) => item.values[8]),
    ];
    for (const bad of ['कौआ', 'सामंत', 'संभोग', 'गतिरोध', 'खींचना', 'पहला क़दम', 'राजा का दांव', 'बिशप', 'नाइट', 'मोहरा']) {
      expect(values.some((value) => value.includes(bad)), bad).toBe(false);
    }
  });

  it('does not keep wrong machine-translated words in Burmese values', () => {
    const values = [
      ...Object.values(PHRASES).map((item) => item[7]),
      ...PHRASE_TEMPLATES.map((item) => item.values[7]),
    ];
    for (const bad of [
      'ငါးသေတ္တာ',
      'အသားငါး',
      'အိမ်ထောင်ဖက်',
      'ရည်းစား',
      'ရဲတိုက်',
      'တောအုပ်',
      'အခွေ',
      'မင်းကြီး',
      'သူရဲကောင်း',
      'ရှေ့မတိုးနောက်မဆုတ်',
      'မကျေပွဲ',
    ]) {
      expect(values.some((value) => value.includes(bad)), bad).toBe(false);
    }
    expect(translatePhrase('Threatens Qh7+ — checkmate on h7.', 'my')).toContain('အပ်ကွက်');
    expect(translatePhrase('A blunder. Reckless preferred Nf3; this costs about 1 pawns.', 'my')).toContain(
      'အမှားကြီး',
    );
    expect(translatePhrase('A blunder. Reckless preferred Nf3; this costs about 1 pawns.', 'my')).toContain(
      'Reckless',
    );
  });

  it('translates nested phrase arguments and newer UI strings in Burmese', () => {
    expect(
      translatePhrase(
        "White to move. Reckless (depth 12) prefers 1. e4: Improves the piece placement without an immediate capture or check. The evaluation is +0.31 from White's side.",
        'my',
      ),
    ).toContain('ချက်ချင်း ဖမ်းယူခြင်း သို့မဟုတ် ခွေခြင်းမရှိဘဲ');
    expect(translatePhrase('Wins about 3 pawns of material with the capture on d5.', 'my')).toContain(
      'စစ်သား 3 ခုခန့်',
    );
    expect(translatePhrase('Promotes the pawn on e8 to a queen.', 'my')).toContain('မိဖုရား');
    expect(translatePhrase('0 / 9 solved', 'my')).toBe('0 / 9 ဖြေရှင်းပြီး');
    expect(translatePhrase('Bobby Fischer strength', 'my')).toBe('Bobby Fischer အင်အား');
    expect(translatePhrase('Maia-3 5M · local', 'my')).toBe('Maia-3 5M · ပြည်တွင်း');
  });

  it('has nine non-empty values for every phrase and template with matching placeholders', () => {
    for (const values of Object.values(PHRASES)) {
      expect(values).toHaveLength(9);
      for (const value of values) expect(value.trim().length).toBeGreaterThan(0);
    }
    for (const template of PHRASE_TEMPLATES) {
      expect(template.values).toHaveLength(9);
      const source = placeholders(template.source);
      for (const value of template.values) {
        expect(value.trim().length).toBeGreaterThan(0);
        expect(placeholders(value)).toEqual(source);
      }
    }
  });
});
