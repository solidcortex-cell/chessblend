import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { WeglotProvider, useWeglotContext } from '@weglot/translate-react/react';
import { apiLocales, sourceLocale } from '@weglot/translate-react/virtual/config';
import { LANGUAGES as OWN_LANGUAGES, extraLanguages, isOwnLanguage, pickLanguage, type Language } from './languages';

/**
 * Every language in the menu. The five in languages.ts are translated in this
 * folder. A build with a WEGLOT_API_KEY adds the others from that Weglot project.
 */
export const LANGUAGES = [...OWN_LANGUAGES, ...extraLanguages(Object.keys(apiLocales))];

/** What Weglot should show: its own language, or plain English for ours to translate. */
const weglotLocale = (code: string) => (isOwnLanguage(code) ? sourceLocale : code) as typeof sourceLocale;

const STORAGE_KEY = 'chessblend.language';
const TEXT_ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'alt'] as const;
const ATTRIBUTE_SELECTOR = TEXT_ATTRIBUTES.map((name) => `[${name}]`).join(',');
const SKIP_SELECTOR = '[translate="no"], script, style, code, pre, textarea';

function readLanguage(): string {
  try {
    return pickLanguage(window.localStorage.getItem(STORAGE_KEY), window.navigator.language, LANGUAGES);
  } catch {
    return 'en';
  }
}

/** Loaded with the phrase pack, which only people who need it download. */
type Translate = (value: string, language: Language) => string;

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

function applyText(node: Text, language: Language, translate: Translate): void {
  if (skipped(node)) return;
  const current = node.nodeValue ?? '';
  if (!current.trim()) return;
  const source = sourceText(current, textSources.get(node));
  const rendered = translate(source, language);
  textSources.set(node, { source, rendered });
  if (current !== rendered) node.nodeValue = rendered;
}

function applyAttribute(element: Element, name: string, language: Language, translate: Translate): void {
  if (skipped(element)) return;
  const current = element.getAttribute(name);
  if (current === null) return;
  const sources = attributeSources.get(element) ?? {};
  const source = sourceText(current, sources[name]);
  const rendered = translate(source, language);
  sources[name] = { source, rendered };
  attributeSources.set(element, sources);
  if (current !== rendered) element.setAttribute(name, rendered);
}

function applyAttributes(element: Element, language: Language, translate: Translate): void {
  for (const name of TEXT_ATTRIBUTES) {
    if (element.hasAttribute(name)) applyAttribute(element, name, language, translate);
  }
}

function translateTree(root: Node, language: Language, translate: Translate): void {
  if (root.nodeType === Node.TEXT_NODE) {
    applyText(root as Text, language, translate);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    applyText(current as Text, language, translate);
    current = walker.nextNode();
  }

  if (root.nodeType === Node.ELEMENT_NODE) applyAttributes(root as Element, language, translate);
  for (const element of (root as Element | DocumentFragment).querySelectorAll(ATTRIBUTE_SELECTOR)) {
    applyAttributes(element, language, translate);
  }
}

function startTranslator(language: Language, translate: Translate): () => void {
  translateTree(document.body, language, translate);
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'characterData') {
        applyText(mutation.target as Text, language, translate);
      } else if (mutation.type === 'attributes' && mutation.attributeName) {
        applyAttribute(mutation.target as Element, mutation.attributeName, language, translate);
      } else {
        mutation.addedNodes.forEach((node) => translateTree(node, language, translate));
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
  language: string;
  setLanguage: (language: string) => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(readLanguage);
  const translated = useRef(false);

  useLayoutEffect(() => {
    const info = LANGUAGES.find((item) => item.code === language);
    document.documentElement.dir = info?.dir ?? 'ltr';
    try {
      window.localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // The app still works when localStorage is blocked.
    }
    // Back to English also needs the pack once, to restore text already changed on this page.
    const own = isOwnLanguage(language) ? language : 'en';
    if (own === 'en' && !translated.current) return;
    let stop = () => {};
    let cancelled = false;
    void import('./translate').then(({ translateValue }) => {
      if (cancelled) return;
      translated.current = true;
      stop = startTranslator(own, translateValue);
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [language]);

  // WeglotProvider sets the page language to English in its own effect. This one
  // belongs to its parent, so it runs after that and has the last word.
  useEffect(() => { document.documentElement.lang = language; }, [language]);

  const value = useMemo(() => ({ language, setLanguage }), [language]);

  return (
    <LanguageContext.Provider value={value}>
      <WeglotProvider initialLocale={weglotLocale(language)}>{children}</WeglotProvider>
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const value = useContext(LanguageContext);
  const { setLocale } = useWeglotContext();
  if (!value) throw new Error('useLanguage must be used inside LanguageProvider');
  return {
    language: value.language,
    setLanguage: (language) => {
      if (language === value.language) return;
      void setLocale(weglotLocale(language));
      value.setLanguage(language);
    },
  };
}
