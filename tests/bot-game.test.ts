import { describe, expect, it } from 'vitest';
import { capturesBy, gameFrom, legalMoves, playUci, pliesAfterUndo, resignGame } from '../src/lib/botGame';

const MATE = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'];

describe('bot game rules', () => {
  it('starts with White to move and no result', () => {
    const game = gameFrom([], 'w');
    expect(game).toMatchObject({ turn: 'w', moves: [], result: null });
  });

  it('reports checkmate from the point of view of the player', () => {
    expect(gameFrom(MATE, 'w').result).toMatchObject({ outcome: 'win', title: 'You won', termination: 'checkmate' });
    expect(gameFrom(MATE, 'b').result).toMatchObject({ outcome: 'loss', title: 'You lost' });
  });

  it('counts repetition from the first move of a restored game', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    expect(gameFrom([...shuffle, ...shuffle], 'w').result).toMatchObject({ outcome: 'draw', reason: 'Threefold repetition' });
  });

  it('does not change the game it is given', () => {
    const before = gameFrom(['e2e4'], 'w');
    const copy = structuredClone(before);
    playUci(before, 'e7e5', 'w');
    expect(before).toEqual(copy);
  });

  it('offers every promotion piece', () => {
    const game = { ...gameFrom([], 'w'), fen: '8/P7/8/8/8/8/8/k1K5 w - - 0 1' };
    expect(legalMoves(game, 'a7', 'a8').map((m) => m.promotion).sort()).toEqual(['b', 'n', 'q', 'r']);
  });

  it('resigning is a loss', () => {
    expect(resignGame(gameFrom(['e2e4'], 'w')).result).toMatchObject({ outcome: 'loss', termination: 'resignation' });
  });

  it('undo returns to the turn before the last move by the player', () => {
    expect(pliesAfterUndo(gameFrom(['e2e4', 'e7e5'], 'w'), 'w')).toBe(0);
    expect(pliesAfterUndo(gameFrom(['e2e4', 'e7e5', 'g1f3'], 'w'), 'w')).toBe(2);
    expect(pliesAfterUndo(gameFrom(['e2e4'], 'b'), 'b')).toBeNull();
  });

  it('counts captured pieces and the lead', () => {
    const { fen } = gameFrom(['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5e5', 'f1e2', 'e5e2', 'g1e2'], 'w');
    expect(capturesBy('w', fen)).toEqual({ pieces: ['p', 'q'], lead: 6 });
    expect(capturesBy('b', fen)).toEqual({ pieces: ['p', 'b'], lead: -6 });
  });
});
