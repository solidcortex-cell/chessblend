import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { PHRASES, PHRASE_TEMPLATES, type PhraseLanguage } from './phrases';

export type Language = 'en' | PhraseLanguage;

export interface LanguageInfo {
  code: Language;
  label: string;
  dir: 'ltr' | 'rtl';
}

export const LANGUAGES: LanguageInfo[] = [
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'ar', label: 'العربية', dir: 'rtl' },
  { code: 'es', label: 'Español', dir: 'ltr' },
  { code: 'it', label: 'Italiano', dir: 'ltr' },
  { code: 'de', label: 'Deutsch', dir: 'ltr' },
  { code: 'fr', label: 'Français', dir: 'ltr' },
  { code: 'hu', label: 'Magyar', dir: 'ltr' },
  { code: 'id', label: 'Bahasa Indonesia', dir: 'ltr' },
  { code: 'my', label: 'မြန်မာ', dir: 'ltr' },
  { code: 'hi', label: 'हिन्दी', dir: 'ltr' },
];

const STORAGE_KEY = 'chessblend.language';
const PACK_INDEX: Record<PhraseLanguage, number> = { ar: 0, es: 1, it: 2, de: 3, fr: 4, hu: 5, id: 6, my: 7, hi: 8 };
const TEXT_ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'alt'] as const;
const ATTRIBUTE_SELECTOR = TEXT_ATTRIBUTES.map((name) => `[${name}]`).join(',');
const SKIP_SELECTOR = '[translate="no"], script, style, code, pre, textarea';

function isLanguage(value: string | null): value is Language {
  return LANGUAGES.some((item) => item.code === value);
}

function readLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return isLanguage(saved) ? saved : 'en';
  } catch {
    return 'en';
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function literalLength(source: string): number {
  return source.replace(/\{\{\d+\}\}/g, '').trim().length;
}

// Longer, more specific templates must match before short generic ones such as
// "{{0}} games", which would otherwise swallow "{{0}} of {{1}} games".
const COMPILED_TEMPLATES = [...PHRASE_TEMPLATES]
  .sort((a, b) => literalLength(b.source) - literalLength(a.source))
  .map((template) => {
    const pattern = template.source
      .split(/\{\{(\d+)\}\}/)
      .map((part, index) => (index % 2 === 0 ? escapeRegExp(part) : '(.+?)'))
      .join('');
    const literal = template.source.replace(/\{\{\d+\}\}/g, '').trim();
    return {
      regex: new RegExp(`^${pattern}$`),
      values: template.values,
      singleWord: !/\s/.test(literal),
    };
  });

const CHESS_NOTATION = /^(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|[a-h]x[a-h][1-8](?:=[QRBN])?[+#]?|[a-h][1-8](?:=[QRBN])?[+#]?|[O0]-[O0](?:-[O0])?)[!?]*$/;
const MOVE_NUMBER = /^\d+\.(?:\.[a-z]?\.?)?$/;
const PGN_RESULT = /^(?:1-0|0-1|1\/2-1\/2|\*)$/;
const PGN_TAG = /^\[[A-Za-z]+ "[^"]*"\]$/;

/** True for SAN moves, castling and PGN data: chess data that must never be translated. */
function isChessData(text: string): boolean {
  if (CHESS_NOTATION.test(text) || PGN_TAG.test(text)) return true;
  if (text.includes('[Event "') || text.includes('[White "') || text.includes('[Black "')) return true;
  const parts = text.split(/\s+/);
  return parts.length > 1 && parts.every((part) => MOVE_NUMBER.test(part) || PGN_RESULT.test(part) || CHESS_NOTATION.test(part));
}

/** Translate one English phrase. Values inside {{0}} placeholders are kept as-is. */
export function translatePhrase(source: string, language: Language): string {
  if (language === 'en') return source;
  const key = source.replace(/\s+/g, ' ').trim();
  if (!key || !/[A-Za-z]/.test(key)) return source;
  if (isChessData(key)) return source;

  const exact = PHRASES[key];
  if (exact) return exact[PACK_INDEX[language]];
  if (!key.includes(' ')) return source;

  for (const template of COMPILED_TEMPLATES) {
    const match = template.regex.exec(key);
    if (!match) continue;
    // A one-word template like "{{0}} move{{1}}" must not rewrite ordinary prose.
    if (template.singleWord && match.slice(1).some((part) => /\s/.test(part ?? ''))) continue;
    return template.values[PACK_INDEX[language]].replace(
      /\{\{\s*(\d+)\s*\}\}/g,
      (whole, number: string) => {
        const value = match[Number(number) + 1];
        if (value === undefined) return whole;
        return translatePhrase(value, language);
      },
    );
  }
  return source;
}

/** Keep leading and trailing whitespace while translating the inner text. */
function translateValue(value: string, language: Language): string {
  if (language === 'en') return value;
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(value);
  if (!match) return value;
  const [, before, inner, after] = match;
  return `${before}${translatePhrase(inner, language)}${after}`;
}

interface StoredText {
  source: string;
  rendered: string;
}

const textSources = new WeakMap<Text, StoredText>();
const attributeSources = new WeakMap<Element, Record<string, StoredText>>();

function skipped(node: Node): boolean {
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  return Boolean(element?.closest(SKIP_SELECTOR));
}

/** Tell our translated output from a fresh value written by React. */
function sourceText(current: string, stored: StoredText | undefined): string {
  if (!stored) return current;
  return current === stored.rendered || current === stored.source ? stored.source : current;
}

function applyText(node: Text, language: Language): void {
  if (skipped(node)) return;
  const current = node.nodeValue ?? '';
  if (!current.trim()) return;
  const source = sourceText(current, textSources.get(node));
  const rendered = translateValue(source, language);
  textSources.set(node, { source, rendered });
  if (current !== rendered) node.nodeValue = rendered;
}

function applyAttribute(element: Element, name: string, language: Language): void {
  if (skipped(element)) return;
  const current = element.getAttribute(name);
  if (current === null) return;
  const sources = attributeSources.get(element) ?? {};
  const source = sourceText(current, sources[name]);
  const rendered = translateValue(source, language);
  sources[name] = { source, rendered };
  attributeSources.set(element, sources);
  if (current !== rendered) element.setAttribute(name, rendered);
}

function applyAttributes(element: Element, language: Language): void {
  for (const name of TEXT_ATTRIBUTES) {
    if (element.hasAttribute(name)) applyAttribute(element, name, language);
  }
}

function translateTree(root: Node, language: Language): void {
  if (root.nodeType === Node.TEXT_NODE) {
    applyText(root as Text, language);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    applyText(current as Text, language);
    current = walker.nextNode();
  }

  if (root.nodeType === Node.ELEMENT_NODE) applyAttributes(root as Element, language);
  for (const element of (root as Element | DocumentFragment).querySelectorAll(ATTRIBUTE_SELECTOR)) {
    applyAttributes(element, language);
  }
}

function startTranslator(language: Language): () => void {
  translateTree(document.body, language);
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'characterData') {
        applyText(mutation.target as Text, language);
      } else if (mutation.type === 'attributes' && mutation.attributeName) {
        applyAttribute(mutation.target as Element, mutation.attributeName, language);
      } else {
        mutation.addedNodes.forEach((node) => translateTree(node, language));
      }
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...TEXT_ATTRIBUTES],
  });
  return () => observer.disconnect();
}

interface LanguageContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(readLanguage);

  useLayoutEffect(() => {
    const info = LANGUAGES.find((item) => item.code === language);
    document.documentElement.lang = language;
    document.documentElement.dir = info?.dir ?? 'ltr';
    try {
      window.localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // The app still works when localStorage is blocked.
    }
    return startTranslator(language);
  }, [language]);

  // The Weglot provider resets <html lang> in its own passive effect on mount.
  // This parent effect runs after it and keeps the chosen language attribute.
  useEffect(() => {
    const info = LANGUAGES.find((item) => item.code === language);
    document.documentElement.lang = language;
    document.documentElement.dir = info?.dir ?? 'ltr';
  }, [language]);

  const value = useMemo(() => ({ language, setLanguage }), [language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('useLanguage must be used inside LanguageProvider');
  return value;
}
