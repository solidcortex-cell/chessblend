import type { Language } from './languages';
import { PHRASES, PHRASE_TEMPLATES, type PhraseLanguage } from './phrases';
import { SCREEN_PHRASES, SCREEN_TEMPLATES } from './screenPhrases';

const PACK_INDEX: Record<PhraseLanguage, number> = { ar: 0, es: 1, it: 2, de: 3 };

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const fixedLength = (source: string) => source.replace(/\{\{\d+\}\}/g, '').length;

/** The most specific pattern first, so a short one cannot swallow a full sentence. */
const COMPILED_TEMPLATES = [...SCREEN_TEMPLATES, ...PHRASE_TEMPLATES].sort((a, b) => fixedLength(b.source) - fixedLength(a.source)).map((template) => {
  const pattern = template.source
    .split(/\{\{(\d+)\}\}/)
    // A value glued to the text before it, like the end of "was better{{1}}.", may be empty.
    .map((part, index, parts) => (index % 2 === 0 ? escapeRegExp(part) : index > 1 && !/\s$/.test(parts[index - 1]) ? '(.*?)' : '(.+?)'))
    .join('');
  // "{{0}} games" is a count, so "A typical game" is not one.
  const counts = /^\{\{0\}\} [a-z ]+$/.test(template.source);
  return { regex: new RegExp(`^${pattern}$`), counts, values: template.values };
});

function exactPhrase(key: string, language: PhraseLanguage): string | undefined {
  // Style words also appear in lower case, inside a sentence.
  const found = SCREEN_PHRASES[key] ?? PHRASES[key] ?? (/^[a-z]+$/.test(key) ? PHRASES[key[0].toUpperCase() + key.slice(1)] : undefined);
  return found?.[PACK_INDEX[language]];
}

/** Moves such as Nf3, and scores, stay as they are on the board. */
const isMoveOrNumber = (value: string) => /^\S*\d\S*$/.test(value);

/**
 * Whether a value left in English means the pattern matched the wrong sentence:
 * a run of ordinary words, or a piece that starts in the middle of a sentence.
 */
function looksLikeEnglishText(value: string): boolean {
  return /^[,;:.]/.test(value) || (value.match(/(^|\s)[a-z]{2,}(?=[\s,.;]|$)/g) ?? []).length >= 2;
}

function fillTemplate(match: RegExpExecArray, translation: string, language: PhraseLanguage): string | null {
  const values = match.slice(1).map((value) => (isMoveOrNumber(value) ? value : translatePhrase(value, language)));
  if (values.some((value, i) => value === match[i + 1] && looksLikeEnglishText(value))) return null;
  return translation.replace(/\{\{\s*(\d+)\s*\}\}/g, (whole, number: string) => values[Number(number)] ?? whole);
}

/**
 * Translate one English phrase. A value inside a {{0}} placeholder is translated
 * too when it is a phrase of its own, such as "3 games". Text with no good match
 * stays in English as a whole, never half and half.
 */
export function translatePhrase(source: string, language: Language): string {
  if (language === 'en') return source;
  const key = source.replace(/\s+/g, ' ').trim();
  if (!key || !/[A-Za-z]/.test(key)) return source;
  const exact = exactPhrase(key, language);
  if (exact) return exact;
  if (!key.includes(' ')) return source;
  for (const { regex, counts, values } of COMPILED_TEMPLATES) {
    const match = regex.exec(key);
    if (!match || (counts && !/^[\d.,]+$/.test(match[1]))) continue;
    const filled = fillTemplate(match, values[PACK_INDEX[language]], language);
    if (filled !== null) return filled;
  }
  return source;
}

const cache = new Map<string, string>();
const CACHE_LIMIT = 5000;

/** Keep leading and trailing whitespace while translating the inner text. */
export function translateValue(value: string, language: Language): string {
  if (language === 'en') return value;
  const key = `${language}|${value}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(value);
  if (!match) return value;
  const [, before, inner, after] = match;
  const result = `${before}${translatePhrase(inner, language)}${after}`;
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, result);
  return result;
}
