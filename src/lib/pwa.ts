/**
 * Mobile app helpers for ChessBlend.
 * The website is an installable web app: a manifest, app icons and a
 * service worker that caches the app shell and local engines for offline use.
 */

/** True when the page runs inside the installed app window. */
export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  const displayMode =
    typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    typeof navigator !== 'undefined' && (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(displayMode || iosStandalone);
}

/** True when the page runs inside the bundled Android app (see android/java/.../MainActivity.java). */
export function isNativeMobileApp(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /ChessBlendAndroid/i.test(userAgent);
}

/** Start the service worker in the hosted production build (never in dev or the single-file build). */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;
  if ((window as Window & { __CHESSBLEND_STANDALONE__?: unknown }).__CHESSBLEND_STANDALONE__) return;
  // The bundled Android app serves its files from the APK; a service worker is not needed there.
  if (isNativeMobileApp()) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
      console.warn('ChessBlend mobile app cache could not start:', error);
    });
  });
}
