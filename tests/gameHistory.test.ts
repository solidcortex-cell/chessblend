import { describe, expect, it } from 'vitest';
import {
  MAX_HISTORY_GAMES,
  removeHistoryGameFromList,
  sanitizeHistoryGame,
  upsertHistoryGame,
  type HistoryGame,
} from '../src/lib/gameHistory';

function entry(id: string, playedAt: number): HistoryGame {
  return {
    id,
    playedAt,
    createdAt: playedAt,
    botName: 'Club Blend',
    legendId: null,
    selectedBotId: '',
    botConfig: { name: 'Club Blend', accounts: [{ accountId: 'a', percent: 100 }], legends: [], tcInfluence: { bullet: 100, blitz: 100, rapid: 100, classical: 100, correspondence: 100, other: 60 } },
    playerColor: 'w',
    result: 'win',
    title: 'You win',
    reason: 'Checkmate',
    termination: 'checkmate',
    moves: [{ san: 'e4', uci: 'e2e4', color: 'w' }],
  };
}

describe('game history records', () => {
  it('sanitizes a stored finished game and rejects broken records', () => {
    const clean = sanitizeHistoryGame({ ...entry('g1', 100), extra: 'ignored' });
    expect(clean).toMatchObject({ id: 'g1', botName: 'Club Blend', result: 'win' });
    expect(clean).not.toHaveProperty('difficulty');
    expect(clean!.botConfig.name).toBe('Club Blend');
    expect(sanitizeHistoryGame({ id: '', botName: 'x', playerColor: 'w', result: 'win', moves: [] })).toBeNull();
    expect(sanitizeHistoryGame({ id: 'x', botName: 'Bot', playerColor: 'w', result: 'nope', moves: [] })).toBeNull();
    expect(sanitizeHistoryGame({ id: 'x', botName: 'Bot', playerColor: 'w', result: 'win', moves: [{ san: 'e4' }] })).toBeNull();
  });

  it('upserts newest first, replaces the same game and keeps the list bounded', () => {
    const list = upsertHistoryGame([entry('old', 10)], entry('new', 20));
    expect(list.map((g) => g.id)).toEqual(['new', 'old']);
    const updated = upsertHistoryGame(list, { ...entry('old', 30), reason: 'You resigned' });
    expect(updated.map((g) => g.id)).toEqual(['old', 'new']);
    expect(updated[0].reason).toBe('You resigned');
    const many = Array.from({ length: MAX_HISTORY_GAMES + 5 }, (_, i) => entry(`g${i}`, i));
    expect(upsertHistoryGame(many, entry('latest', 9999))).toHaveLength(MAX_HISTORY_GAMES);
  });

  it('removes one game from the list', () => {
    const list = [entry('a', 1), entry('b', 2)];
    expect(removeHistoryGameFromList(list, 'a').map((g) => g.id)).toEqual(['b']);
    expect(removeHistoryGameFromList(list, 'missing')).toHaveLength(2);
  });
});
