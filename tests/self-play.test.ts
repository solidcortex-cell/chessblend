import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { commitMoveState, makeInitialState, outcomeForSelf, outcomeForSelfResignation } from '../src/pages/play/playCore';
import { sanitizeActiveGame, turnLabel } from '../src/lib/activeGames';
import { sanitizeHistoryGame } from '../src/lib/gameHistory';
import { DEFAULT_TC_INFLUENCE } from '../src/types';

function foolsMate(): Chess {
  const chess = new Chess();
  for (const san of ['f3', 'e5', 'g4', 'Qh4#']) chess.move(san);
  return chess;
}

describe('local two-player (self) games', () => {
  it('names the winner by color and keeps the result relative to the chosen side', () => {
    const chess = foolsMate();
    const asWhite = outcomeForSelf(chess, 'w');
    expect(asWhite).toMatchObject({ title: 'Black wins', outcome: 'loss', termination: 'checkmate', reason: 'Checkmate' });
    const asBlack = outcomeForSelf(chess, 'b');
    expect(asBlack).toMatchObject({ title: 'Black wins', outcome: 'win', termination: 'checkmate' });
    expect(outcomeForSelf(new Chess(), 'w')).toBeNull();
  });

  it('uses the neutral result title when a move ends a self-play game', () => {
    const chess = new Chess();
    for (const san of ['f3', 'e5', 'g4']) chess.move(san);
    const before = { ...makeInitialState('w', 1), fen: chess.fen(), moves: [], historyUcis: [], turn: chess.turn() };
    const move = chess.move('Qh4#');
    const next = commitMoveState(before, chess, move, true);
    expect(next.status).toBe('over');
    expect(next.result?.title).toBe('Black wins');
    expect(next.result?.termination).toBe('checkmate');
  });

  it('labels self-play turns by color', () => {
    expect(turnLabel({ turn: 'w', playerColor: 'w', botName: 'Yourself', selfPlay: true })).toBe('White to move');
    expect(turnLabel({ turn: 'b', playerColor: 'w', botName: 'Yourself', selfPlay: true })).toBe('Black to move');
  });

  it('names the winner and the resigning side when a self-play side resigns', () => {
    expect(outcomeForSelfResignation('w', 'w')).toEqual({
      outcome: 'loss',
      title: 'Black wins',
      reason: 'White resigned',
      termination: 'resignation',
    });
    expect(outcomeForSelfResignation('w', 'b')).toMatchObject({ outcome: 'win', title: 'Black wins', reason: 'White resigned' });
    expect(outcomeForSelfResignation('b', 'w')).toMatchObject({ outcome: 'win', title: 'White wins', reason: 'Black resigned' });
  });

  it('keeps the self-play flag when saved active and history games are rebuilt', () => {
    const active = sanitizeActiveGame({
      id: 'self-1',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: [],
      playerColor: 'w',
      botColor: 'b',
      turn: 'w',
      botName: 'Yourself',
      config: { accounts: [], legends: [], tcInfluence: { ...DEFAULT_TC_INFLUENCE } },
      selfPlay: true,
    });
    expect(active?.selfPlay).toBe(true);
    const history = sanitizeHistoryGame({
      id: 'self-1',
      botName: 'Yourself',
      playerColor: 'w',
      result: 'win',
      title: 'White wins',
      reason: 'Checkmate',
      termination: 'checkmate',
      moves: [],
      selfPlay: true,
    });
    expect(history?.selfPlay).toBe(true);
  });
});
