import { useEffect, useSyncExternalStore } from 'react';
import type { ThemeChoice } from '../types';

/** Also read by the inline script in index.html, so the first paint has the right theme. */
export const THEME_KEY = 'chessblend.theme';

const query = '(prefers-color-scheme: dark)';

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(query);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** Apply the chosen theme to the document and return the one in effect. */
export function useTheme(choice: ThemeChoice, ready: boolean): 'light' | 'dark' {
  const systemDark = useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
  const theme = choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#161d31' : '#fbfcff');
    try {
      localStorage.setItem(THEME_KEY, choice);
    } catch {
      /* Private mode: the theme still applies to this visit. */
    }
  }, [theme, choice, ready]);
  return theme;
}
