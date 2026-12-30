import { describe, expect, it } from 'vitest';
import { WELCOME_SEEN_KEY, hasSeenWelcome, isNewHere, rememberWelcome } from '../src/lib/firstVisit';

function memoryStore() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
}
const blocked = () => { throw new Error('storage is blocked'); };

describe('first visit', () => {
  it('uses the same key as the earlier welcome page', () => {
    expect(WELCOME_SEEN_KEY).toBe('chessblend.welcomeSeen');
  });

  it('remembers that the welcome page was seen', () => {
    const store = memoryStore();
    expect(hasSeenWelcome(() => store)).toBe(false);
    rememberWelcome(() => store);
    expect(hasSeenWelcome(() => store)).toBe(true);
  });

  it('still works when storage is blocked', () => {
    expect(hasSeenWelcome(blocked)).toBe(false);
    expect(() => rememberWelcome(blocked)).not.toThrow();
  });

  it('greets new people only', () => {
    expect(isNewHere({ seen: false, lists: [[], []] })).toBe(true);
    expect(isNewHere({ seen: true, lists: [[], []] })).toBe(false);
    expect(isNewHere({ seen: false, lists: [[], ['a game']] })).toBe(false);
  });
});
