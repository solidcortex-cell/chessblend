/**
 * Mobile app helpers for ChessBlend.
 * The mobile app is an installable web app: a manifest, app icons and a
 * service worker that caches the app shell and local engines for offline use.
 */

export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/** True on iPhone, iPad and iPod. iPadOS Safari reports a Mac user agent with touch points. */
export function isIosDevice(
  userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  maxTouchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints,
): boolean {
  return /iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1);
}

/** True when the page runs inside the installed app window. */
export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  const displayMode =
    typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(displayMode || iosStandalone);
}

/** Start the service worker in the hosted production build (never in dev or the single-file build). */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;
  if ((window as Window & { __CHESSBLEND_STANDALONE__?: unknown }).__CHESSBLEND_STANDALONE__) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
      console.warn('ChessBlend mobile app cache could not start:', error);
    });
  });
}
