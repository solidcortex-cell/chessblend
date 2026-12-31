import { describe, expect, it } from 'vitest';
import {
  MAX_ACTIVE_GAMES,
  removeActiveGameFromList,
  sanitizeActiveGame,
  turnColorLabel,
  turnLabel,
  upsertActiveGame,
  type ActiveGame,
} from '../src/lib/activeGames';
import { DEFAULT_TC_INFLUENCE } from '../src/types';

function makeGame(id: string, overrides: Partial<ActiveGame> = {}): ActiveGame {
  return {
    id,
    createdAt: 1000,
    updatedAt: 1000,
    playerColor: 'w',
    botColor: 'b',
    moves: [{ san: 'e4', uci: 'e2e4', color: 'w' }],
    historyUcis: ['e2e4'],
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    turn: 'b',
    lastMove: { from: 'e2', to: 'e4' },
    botName: 'Mikhail Tal',
    legendId: 'tal',
    selectedBotId: '',
    activeBotName: null,
    config: { accounts: [{ accountId: 'a1', percent: 100 }], tcInfluence: { ...DEFAULT_TC_INFLUENCE } },
    tcOverrides: {},
    sideChoice: 'w',
    botInfo: null,
    ...overrides,
  };
}

describe('active games list', () => {
  it('puts a new game first and keeps the older createdAt when it is updated', () => {
    const first = makeGame('a', { updatedAt: 1000 });
    const second = makeGame('b', { createdAt: 2000, updatedAt: 2000 });
    let list = upsertActiveGame([first], second);
    expect(list.map((g) => g.id)).toEqual(['b', 'a']);
    list = upsertActiveGame(list, { ...first, updatedAt: 3000, moves: [...first.moves, { san: 'e5', uci: 'e7e5', color: 'b' }] });
    expect(list.map((g) => g.id)).toEqual(['a', 'b']);
    expect(list[0].createdAt).toBe(1000);
    expect(list[0].moves).toHaveLength(2);
  });

  it('caps the list at the maximum number of games', () => {
    let list: ActiveGame[] = [];
    for (let i = 0; i < MAX_ACTIVE_GAMES + 5; i++) list = upsertActiveGame(list, makeGame(`g${i}`));
    expect(list).toHaveLength(MAX_ACTIVE_GAMES);
    expect(list[0].id).toBe(`g${MAX_ACTIVE_GAMES + 4}`);
  });

  it('removes one game and leaves the rest', () => {
    const list = [makeGame('a'), makeGame('b')];
    expect(removeActiveGameFromList(list, 'a').map((g) => g.id)).toEqual(['b']);
    expect(removeActiveGameFromList(list, 'missing')).toHaveLength(2);
  });

  it('says whose turn it is on the side of the game', () => {
    const player = makeGame('a', { playerColor: 'w', turn: 'w' });
    const bot = makeGame('b', { playerColor: 'w', turn: 'b' });
    expect(turnLabel(player)).toBe('Your turn');
    expect(turnLabel(bot)).toBe("Mikhail Tal's turn");
    expect(turnColorLabel('w')).toBe('White to move');
    expect(turnColorLabel('b')).toBe('Black to move');
  });

  it('rebuilds a valid saved record and rejects broken data', () => {
    const game = makeGame('keep', { updatedAt: 5000 });
    const restored = sanitizeActiveGame(JSON.parse(JSON.stringify(game)));
    expect(restored).not.toBeNull();
    expect(restored!.id).toBe('keep');
    expect(restored!.moves).toEqual(game.moves);
    expect(restored!.config.accounts).toEqual(game.config.accounts);
    expect(restored!.updatedAt).toBe(5000);

    expect(sanitizeActiveGame(null)).toBeNull();
    expect(sanitizeActiveGame({ id: 'x', fen: '', moves: [] })).toBeNull();
    expect(sanitizeActiveGame({ ...game, turn: 'x' })).toBeNull();
    expect(sanitizeActiveGame({ ...game, moves: [{ san: 'e4' }] })).toBeNull();
    expect(sanitizeActiveGame({ ...game, difficulty: 999 })).not.toHaveProperty('difficulty');
    // A live arena record cannot be resumed on Play, so it is never restored from storage.
    expect(sanitizeActiveGame({ ...game, arena: true })).toBeNull();
  });
});
