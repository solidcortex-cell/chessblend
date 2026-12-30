/** Set once somebody leaves the welcome page. */
export const WELCOME_SEEN_KEY = 'chessblend.welcomeSeen';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Read through a function, because even touching localStorage throws when it is blocked. */
export function hasSeenWelcome(store: () => Store = () => window.localStorage): boolean {
  try {
    return store().getItem(WELCOME_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberWelcome(store: () => Store = () => window.localStorage): void {
  try {
    store().setItem(WELCOME_SEEN_KEY, '1');
  } catch {
    // Blocked storage: the page shows again next time, and the site still works.
  }
}

/** The welcome page is for new people, not for anyone with a player, a mix or a game here already. */
export function isNewHere(saved: { seen: boolean; lists: readonly { length: number }[] }): boolean {
  return !saved.seen && saved.lists.every((list) => list.length === 0);
}
