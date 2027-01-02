import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildInviteLink,
  createRoomId,
  inviteBaseFrom,
  mergeMoveList,
  normalizeMoves,
  opposite,
  parseInviteHash,
  parseRoomMessage,
  resultTitle,
  ROOM_ID_PATTERN,
  viewForMoves,
} from '../src/lib/multiplayer';

const ROOM = 'AbCdEfGh1234_-xy';

describe('multiplayer invite links', () => {
  it('creates random room codes that fit the link pattern', () => {
    const a = createRoomId();
    const b = createRoomId();
    expect(a).toMatch(ROOM_ID_PATTERN);
    expect(b).toMatch(ROOM_ID_PATTERN);
    expect(a).not.toBe(b);
  });

  it('builds a shareable link at the site address', () => {
    expect(buildInviteLink('https://chessblend.vercel.app/', ROOM)).toBe(
      `https://chessblend.vercel.app/#multiplayer?join=${ROOM}`,
    );
    // An old hash on the address is replaced, not appended.
    expect(buildInviteLink('https://chessblend.vercel.app/#dashboard', ROOM)).toBe(
      `https://chessblend.vercel.app/#multiplayer?join=${ROOM}`,
    );
  });

  it('uses a friend-openable site address for the app and offline builds', () => {
    expect(inviteBaseFrom({ protocol: 'https:', origin: 'https://chessblend.vercel.app', pathname: '/' }, false)).toBe(
      'https://chessblend.vercel.app/',
    );
    // Android app assets and file:// offline files cannot be opened by a friend.
    expect(
      inviteBaseFrom({ protocol: 'https:', origin: 'https://appassets.androidplatform.net', pathname: '/assets/' }, true),
    ).toBe('https://chessblend.vercel.app/');
    expect(inviteBaseFrom({ protocol: 'file:', origin: 'null', pathname: '/tmp/ChessBlend.html' }, false)).toBe(
      'https://chessblend.vercel.app/',
    );
  });

  it('reads the room code from an invite link hash', () => {
    expect(parseInviteHash(`#multiplayer?join=${ROOM}`)).toBe(ROOM);
    expect(parseInviteHash('#multiplayer')).toBeNull();
    expect(parseInviteHash('#multiplayer?join=short')).toBeNull();
    expect(parseInviteHash('#multiplayer?join=bad%20code%20with%20spaces')).toBeNull();
    expect(parseInviteHash(`#play?join=${ROOM}`)).toBeNull();
  });
});

describe('multiplayer move sync', () => {
  it('replays legal UCI moves and rejects illegal lists', () => {
    expect(normalizeMoves(['e2e4', 'e7e5', 'g1f3'])).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(normalizeMoves([])).toEqual([]);
    expect(normalizeMoves(['e2e4', 'e2e4'])).toBeNull();
    expect(normalizeMoves(['e2e5'])).toBeNull();
    expect(normalizeMoves(['not-a-move'])).toBeNull();
    expect(normalizeMoves('e2e4')).toBeNull();
    expect(normalizeMoves(Array(600).fill('e2e4'))).toBeNull();
  });

  it('accepts only a longer legal continuation of the current game', () => {
    const current = ['e2e4', 'e7e5'];
    expect(mergeMoveList(current, ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e2e4', 'e7e5', 'g1f3']);
    // A player who missed a reply catches up when the next full list arrives.
    expect(mergeMoveList(current, ['e2e4', 'e7e5', 'g1f3', 'b8c6'])).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    // Same position again, a different first move, or an illegal list is not applied.
    expect(mergeMoveList(current, ['e2e4', 'e7e5'])).toBeNull();
    expect(mergeMoveList(current, ['d2d4', 'd7d5', 'g1f3'])).toBeNull();
    expect(mergeMoveList(current, ['e2e4', 'e7e5', 'g1f3', 'g1f3'])).toBeNull();
    expect(mergeMoveList(current, ['e2e4', 'e7e5', 'e1e8'])).toBeNull();
  });

  it('turns a move list into a board view with turn, last move and result', () => {
    const view = viewForMoves(['e2e4', 'e7e5', 'g1f3']);
    expect(view.turn).toBe('b');
    expect(view.lastMove).toEqual({ from: 'g1', to: 'f3' });
    expect(view.over).toBe(false);
    expect(view.result).toBeNull();

    // Scholar's mate: White wins by checkmate.
    const mate = viewForMoves(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7']);
    expect(mate.over).toBe(true);
    expect(mate.result).toMatchObject({ winner: 'w', termination: 'checkmate', reason: 'Checkmate' });
    expect(mate.check).toBe(true);
  });

  it('ends the game when one side resigns', () => {
    const view = viewForMoves(['e2e4'], 'b');
    expect(view.over).toBe(true);
    expect(view.result).toEqual({ winner: 'w', reason: 'Black resigned', termination: 'resignation' });
    expect(resultTitle(view.result!, 'w')).toBe('You win');
    expect(resultTitle(view.result!, 'b')).toBe('You lose');
    expect(resultTitle(view.result!, null)).toBe('White wins');
    expect(opposite('w')).toBe('b');
  });

  it('ends the game as a draw when both players agree', () => {
    const view = viewForMoves(['e2e4', 'e7e5'], null, true);
    expect(view.over).toBe(true);
    expect(view.result).toEqual({ winner: 'draw', reason: 'Draw by agreement', termination: 'draw' });
    expect(resultTitle(view.result!, 'w')).toBe('Draw');
    expect(resultTitle(view.result!, 'b')).toBe('Draw');
    expect(resultTitle(view.result!, null)).toBe('Draw');
    // A pending game stays live when no draw was agreed.
    expect(viewForMoves(['e2e4', 'e7e5'], null, false).over).toBe(false);
  });
});

describe('multiplayer room messages', () => {
  it('parses hello, state, move and resign messages', () => {
    const hello = parseRoomMessage({ v: 1, from: 'guest1', kind: 'hello', role: 'guest' });
    expect(hello).toEqual({ v: 1, from: 'guest1', kind: 'hello', role: 'guest' });
    expect(parseRoomMessage(JSON.stringify({ v: 1, from: 'guest1', kind: 'hello', role: 'guest', ack: true }))).toMatchObject({
      kind: 'hello',
      ack: true,
    });

    const state = parseRoomMessage({
      v: 1,
      from: 'host1',
      kind: 'state',
      session: 's1',
      mode: 'bot',
      hostSide: 'b',
      botName: 'My Bot',
      moves: ['e2e4'],
      resignedBy: null,
    });
    expect(state).toMatchObject({ kind: 'state', mode: 'bot', hostSide: 'b', botName: 'My Bot', moves: ['e2e4'] });

    expect(parseRoomMessage({ v: 1, from: 'host1', kind: 'move', moves: ['e2e4'] })).toMatchObject({
      kind: 'move',
      moves: ['e2e4'],
    });
    expect(parseRoomMessage({ v: 1, from: 'host1', kind: 'resign', color: 'w' })).toMatchObject({
      kind: 'resign',
      color: 'w',
    });
    expect(parseRoomMessage({ v: 1, from: 'host1', kind: 'draw-offer', gameNo: 2 })).toEqual({
      v: 1,
      from: 'host1',
      kind: 'draw-offer',
      gameNo: 2,
    });
    expect(parseRoomMessage({ v: 1, from: 'guest1', kind: 'draw-accept' })).toMatchObject({ kind: 'draw-accept' });
    expect(parseRoomMessage({ v: 1, from: 'guest1', kind: 'draw-decline', gameNo: 1 })).toMatchObject({
      kind: 'draw-decline',
      gameNo: 1,
    });
    expect(parseRoomMessage({ v: 1, from: 'guest1', kind: 'rematch', gameNo: 1 })).toMatchObject({
      kind: 'rematch',
      gameNo: 1,
    });
    expect(
      parseRoomMessage({ v: 1, from: 'host1', kind: 'move', moves: ['e2e4'], gameNo: 2 }),
    ).toMatchObject({ kind: 'move', moves: ['e2e4'], gameNo: 2 });
    const rematchState = parseRoomMessage({
      v: 1,
      from: 'host1',
      kind: 'state',
      session: 's1',
      mode: 'friend',
      hostSide: 'b',
      moves: [],
      resignedBy: null,
      gameNo: 2,
      drawAgreed: true,
    });
    expect(rematchState).toMatchObject({ kind: 'state', hostSide: 'b', moves: [], gameNo: 2, drawAgreed: true });
  });

  it('rejects wrong versions, bad fields and illegal move lists', () => {
    expect(parseRoomMessage(null)).toBeNull();
    expect(parseRoomMessage('not json')).toBeNull();
    expect(parseRoomMessage({ v: 2, from: 'x', kind: 'hello', role: 'guest' })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: '', kind: 'hello', role: 'guest' })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'hello', role: 'host' })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'move', moves: [] })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'move', moves: ['e2e5'] })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'resign', color: 'red' })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'state', session: 's', mode: 'friend', hostSide: 'w', moves: ['e2e4', 'e2e4'] })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'state', session: '', mode: 'friend', hostSide: 'w', moves: [] })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'state', session: 's', mode: 'team', hostSide: 'w', moves: [] })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'rematch', gameNo: 0 })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'draw-offer', gameNo: 1.5 })).toBeNull();
    expect(parseRoomMessage({ v: 1, from: 'x', kind: 'draw-accept', gameNo: '2' })).toBeNull();
    expect(
      parseRoomMessage({ v: 1, from: 'x', kind: 'state', session: 's', mode: 'friend', hostSide: 'w', moves: [], gameNo: -1 }),
    ).toBeNull();
  });

  it('wires the Multiplayer menu entry and both match modes in the app', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const page = readFileSync('src/pages/Multiplayer.tsx', 'utf8');
    const nav = readFileSync('src/nav.ts', 'utf8');
    expect(nav).toContain("'multiplayer'");
    expect(app).toContain("id: 'multiplayer', label: 'Multiplayer'");
    expect(app).toContain('<Multiplayer onNavigate={navigate} />');
    expect(page).toContain("startHostRoom('friend'");
    expect(page).toContain("startHostRoom('bot'");
    expect(page).toContain('Create game link');
    expect(page).toContain('Create bot challenge link');
    expect(page).toContain('buildInviteLink');
    expect(page).toContain('parseInviteHash');
    expect(page).toContain('Offer draw');
    expect(page).toContain("kind: 'draw-offer'");
    expect(page).toContain("kind: 'draw-accept'");
    expect(page).toContain("kind: 'draw-decline'");
    expect(page).toContain('Accept draw');
    expect(page).toContain('startHostRematch');
    expect(page).toContain("kind: 'rematch'");
    expect(page).toContain('Rematch (colors swapped)');
    expect(page).toContain('Start rematch (colors swapped)');
    expect(page).toContain('Your friend and the bot swap colors.');
    expect(page).toContain('Your move was not sent.');
    expect(page).toContain('Your resignation was not sent.');
    expect(page).toContain('Your draw offer was not sent.');
    expect(page).toContain('Your rematch request was not sent.');
    expect(page).toContain('The rematch could not be sent.');
    expect(page).toContain('Retry send');
    expect(page).toContain('data-mp-retry-send');
    expect(page).toContain('ntfy.adminforge.de');
  });
});
