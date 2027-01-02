import { describe, expect, it } from 'vitest';
import { sanitizeHistoryGame } from '../src/lib/gameHistory';
import { defaultBlendConfig } from '../src/types';
import { buildMultiplayerHistoryGame } from '../src/lib/multiplayerHistory';

const ROOM = 'AbCdEfGh1234_-xy';
const MATE = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];
const BOT_BLEND = {
  name: 'Test Bot',
  accounts: [],
  legends: [{ legendId: 'fischer', percent: 100 }],
  tcInfluence: { ...defaultBlendConfig().tcInfluence },
};

describe('multiplayer games in History', () => {
  it('saves a friend match from the host side with moves and result', () => {
    const game = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'host',
      mode: 'friend',
      hostSide: 'w',
      moves: MATE,
      result: { winner: 'w', reason: 'Checkmate', termination: 'checkmate' },
      playedAt: 1700000000000,
    })!;
    expect(game.id).toBe(`multiplayer:${ROOM}:host`);
    expect(game.botName).toBe('Friend match');
    expect(game.online).toBe('friend');
    expect(game.spectator).toBeUndefined();
    expect(game.playerColor).toBe('w');
    expect(game.result).toBe('win');
    expect(game.title).toBe('You win');
    expect(game.reason).toBe('Checkmate');
    expect(game.termination).toBe('checkmate');
    expect(game.playedAt).toBe(1700000000000);
    expect(game.selfPlay).toBe(false);
    expect(game.moves.map((m) => `${m.color}:${m.san}`)).toEqual([
      'w:e4',
      'b:e5',
      'w:Bc4',
      'b:Nc6',
      'w:Qh5',
      'b:Nf6',
      'w:Qxf7#',
    ]);
    expect(game.moves.map((m) => m.uci)).toEqual(MATE);
  });

  it('saves a friend match from the guest side as a loss', () => {
    const game = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'guest',
      mode: 'friend',
      hostSide: 'w',
      moves: MATE,
      result: { winner: 'w', reason: 'Checkmate', termination: 'checkmate' },
    })!;
    expect(game.playerColor).toBe('b');
    expect(game.result).toBe('loss');
    expect(game.title).toBe('You lose');
    expect(game.online).toBe('friend');
  });

  it('saves a resignation with the right winner and reason', () => {
    const host = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'host',
      mode: 'friend',
      hostSide: 'w',
      moves: ['e2e4'],
      result: { winner: 'w', reason: 'Black resigned', termination: 'resignation' },
    })!;
    expect(host.result).toBe('win');
    expect(host.reason).toBe('Black resigned');
    expect(host.termination).toBe('resignation');

    const guest = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'guest',
      mode: 'friend',
      hostSide: 'w',
      moves: ['e2e4'],
      result: { winner: 'w', reason: 'Black resigned', termination: 'resignation' },
    })!;
    expect(guest.result).toBe('loss');
    expect(guest.title).toBe('You lose');
  });

  it('saves a bot challenge for the guest with the bot name and blend', () => {
    const game = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'guest',
      mode: 'bot',
      hostSide: 'b',
      moves: ['e2e4'],
      result: { winner: 'b', reason: 'Checkmate', termination: 'checkmate' },
      botName: 'Test Bot',
      botConfig: BOT_BLEND,
    })!;
    expect(game.botName).toBe('Test Bot');
    expect(game.online).toBe('bot');
    expect(game.spectator).toBeUndefined();
    expect(game.playerColor).toBe('w');
    expect(game.result).toBe('loss');
    expect(game.title).toBe('You lose');
    expect(game.botConfig.legends).toEqual([{ legendId: 'fischer', percent: 100 }]);
    expect(game.moves[0]).toMatchObject({ san: 'e4', uci: 'e2e4', color: 'w' });
  });

  it('saves a bot challenge on the host device as a hosted game', () => {
    const game = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'host',
      mode: 'bot',
      hostSide: 'b',
      moves: MATE,
      result: { winner: 'w', reason: 'Checkmate', termination: 'checkmate' },
      botName: 'Test Bot',
      botConfig: BOT_BLEND,
    })!;
    expect(game.spectator).toBe(true);
    expect(game.online).toBe('bot');
    expect(game.playerColor).toBe('w');
    expect(game.result).toBe('win');
    expect(game.title).toBe('White wins');
    expect(game.botName).toBe('Test Bot');
  });

  it('handles draws and rejects illegal move lists', () => {
    const draw = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'guest',
      mode: 'friend',
      hostSide: 'w',
      moves: ['e2e4', 'e7e5'],
      result: { winner: 'draw', reason: 'Stalemate', termination: 'draw' },
    })!;
    expect(draw.result).toBe('draw');
    expect(draw.title).toBe('Draw');

    const hostedDraw = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'host',
      mode: 'bot',
      hostSide: 'b',
      moves: [],
      result: { winner: 'draw', reason: 'Stalemate', termination: 'draw' },
      botName: 'Test Bot',
    })!;
    expect(hostedDraw.spectator).toBe(true);
    expect(hostedDraw.title).toBe('Draw');

    expect(
      buildMultiplayerHistoryGame({
        roomId: ROOM,
        role: 'guest',
        mode: 'friend',
        hostSide: 'w',
        moves: ['e2e5'],
        result: { winner: 'w', reason: 'Checkmate', termination: 'checkmate' },
      }),
    ).toBeNull();
    expect(
      buildMultiplayerHistoryGame({
        roomId: '',
        role: 'guest',
        mode: 'friend',
        hostSide: 'w',
        moves: [],
        result: { winner: 'draw', reason: 'Stalemate', termination: 'draw' },
      }),
    ).toBeNull();
  });

  it('keeps online and hosted fields when history is loaded again', () => {
    const game = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'host',
      mode: 'bot',
      hostSide: 'b',
      moves: ['e2e4'],
      result: { winner: 'w', reason: 'Checkmate', termination: 'checkmate' },
      botName: 'Test Bot',
      botConfig: BOT_BLEND,
    })!;
    const restored = sanitizeHistoryGame(JSON.parse(JSON.stringify(game)))!;
    expect(restored.online).toBe('bot');
    expect(restored.spectator).toBe(true);
    expect(restored.botName).toBe('Test Bot');
    expect(restored.moves).toEqual(game.moves);
    expect(restored.botConfig.legends).toEqual([{ legendId: 'fischer', percent: 100 }]);

    const friend = sanitizeHistoryGame({
      id: 'multiplayer:x',
      botName: 'Friend match',
      playerColor: 'b',
      result: 'loss',
      title: 'You lose',
      reason: 'Checkmate',
      termination: 'checkmate',
      moves: [{ san: 'e4', uci: 'e2e4', color: 'w' }],
      online: 'friend',
      spectator: true,
    })!;
    expect(friend.online).toBe('friend');
    // A friend match cannot be a hosted bot game.
    expect(friend.spectator).toBeUndefined();
  });

  it('keeps each rematch apart from the first game, with swapped colors', () => {
    const first = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'host',
      mode: 'friend',
      hostSide: 'w',
      moves: ['e2e4'],
      result: { winner: 'w', reason: 'Black resigned', termination: 'resignation' },
    })!;
    // After a rematch the host plays Black and the game counter goes up.
    const rematch = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'host',
      mode: 'friend',
      hostSide: 'b',
      moves: ['d2d4'],
      result: { winner: 'w', reason: 'Black resigned', termination: 'resignation' },
      gameNo: 2,
    })!;
    expect(first.id).toBe(`multiplayer:${ROOM}:host`);
    expect(rematch.id).toBe(`multiplayer:${ROOM}:host:2`);
    expect(rematch.playerColor).toBe('b');
    expect(rematch.result).toBe('loss');
    expect(rematch.title).toBe('You lose');
    expect(rematch.botName).toBe('Friend match');

    const guestDraw = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'guest',
      mode: 'friend',
      hostSide: 'b',
      moves: ['e2e4', 'e7e5'],
      result: { winner: 'draw', reason: 'Draw by agreement', termination: 'draw' },
      gameNo: 2,
    })!;
    expect(guestDraw.id).toBe(`multiplayer:${ROOM}:guest:2`);
    expect(guestDraw.result).toBe('draw');
    expect(guestDraw.title).toBe('Draw');
    expect(guestDraw.reason).toBe('Draw by agreement');
    expect(guestDraw.playerColor).toBe('w');
  });

  it('saves a bot challenge rematch with the human and bot colors swapped', () => {
    // First game: the bot plays Black, the guest plays White.
    const first = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'guest',
      mode: 'bot',
      hostSide: 'b',
      moves: ['e2e4'],
      result: { winner: 'b', reason: 'Checkmate', termination: 'checkmate' },
      botName: 'Test Bot',
    })!;
    expect(first.id).toBe(`multiplayer:${ROOM}:guest`);
    expect(first.playerColor).toBe('w');

    // Rematch: the bot plays White (hostSide 'w'), so the guest plays Black.
    const guestRematch = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'guest',
      mode: 'bot',
      hostSide: 'w',
      moves: ['d2d4', 'g8f6'],
      result: { winner: 'w', reason: 'Checkmate', termination: 'checkmate' },
      botName: 'Test Bot',
      gameNo: 2,
    })!;
    expect(guestRematch.id).toBe(`multiplayer:${ROOM}:guest:2`);
    expect(guestRematch.online).toBe('bot');
    expect(guestRematch.playerColor).toBe('b');
    expect(guestRematch.result).toBe('loss');
    expect(guestRematch.botName).toBe('Test Bot');

    const hostRematch = buildMultiplayerHistoryGame({
      roomId: ROOM,
      role: 'host',
      mode: 'bot',
      hostSide: 'w',
      moves: ['d2d4', 'g8f6'],
      result: { winner: 'w', reason: 'Checkmate', termination: 'checkmate' },
      botName: 'Test Bot',
      gameNo: 2,
    })!;
    expect(hostRematch.id).toBe(`multiplayer:${ROOM}:host:2`);
    expect(hostRematch.spectator).toBe(true);
    expect(hostRematch.online).toBe('bot');
    expect(hostRematch.playerColor).toBe('b');
    expect(hostRematch.title).toBe('White wins');
  });
});
