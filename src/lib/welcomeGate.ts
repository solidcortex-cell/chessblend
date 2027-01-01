/**
 * Decides when the ChessBlend landing page is shown.
 * The bare website address must always show the landing page, because the
 * Download for Mobile button lives there.
 */

export const WELCOME_SEEN_KEY = 'chessblend.welcomeSeen';

/** Returns the page id for a known hash, or null for the bare address. */
export function parsePageHash(hash: string, pageIds: readonly string[]): string | null {
  const raw = hash.replace(/^#\/?/, '').split('?')[0];
  return pageIds.includes(raw) ? raw : null;
}

export function shouldShowWelcome({
  hash,
  installed,
  welcomeSeen,
  pageIds,
}: {
  hash: string;
  installed: boolean;
  welcomeSeen: string | null;
  pageIds: readonly string[];
}): boolean {
  if (parsePageHash(hash, pageIds) !== null) return false;
  // Installed Android app and home-screen web app: show the landing page once, then open the dashboard.
  if (installed) return welcomeSeen !== '1';
  // On the website, the bare address is always the landing page, even after a first visit.
  return true;
}
