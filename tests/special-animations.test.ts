import { describe, expect, it } from 'vitest';
import { pickSpecialAnimation } from '../src/lib/specialAnimations';

const FORK_FEN = '2q1k3/8/8/5N2/8/8/8/4K3 w - - 0 1';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('special move animations', () => {
  it('shows a fork animation when a great move forks the king and queen', () => {
    expect(pickSpecialAnimation({ cls: 'great', fenBefore: FORK_FEN, uci: 'f5d6' })).toMatchObject({
      kind: 'fork-great',
      from: 'f5',
      to: 'd6',
      color: 'w',
      targets: ['c8', 'e8'],
    });
  });

  it('ignores a great move that forks fewer than two pieces', () => {
    expect(pickSpecialAnimation({ cls: 'great', fenBefore: FORK_FEN, uci: 'f5g7' })).toBeNull();
  });

  it('ignores a fork worth less than the moved piece', () => {
    // Qd3 forks two knights (6 points in total). A queen is worth 9 points.
    const fen = 'k7/8/8/1n3n2/8/8/8/K2Q4 w - - 0 1';
    expect(pickSpecialAnimation({ cls: 'great', fenBefore: fen, uci: 'd1d3' })).toBeNull();
  });

  it('does not show the fork animation for a non-great move', () => {
    expect(pickSpecialAnimation({ cls: 'best', fenBefore: FORK_FEN, uci: 'f5d6' })).toBeNull();
  });

  it('shows the queen capture animation when the enemy queen is taken', () => {
    const fen = '4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1';
    expect(pickSpecialAnimation({ cls: 'best', fenBefore: fen, uci: 'd1d5' })).toMatchObject({
      kind: 'queen-capture',
      from: 'd1',
      to: 'd5',
      color: 'w',
      targets: [],
    });
  });

  it('gives a brilliant move priority over a queen capture', () => {
    const fen = '4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1';
    expect(pickSpecialAnimation({ cls: 'brilliant', fenBefore: fen, uci: 'd1d5' })?.kind).toBe('brilliant');
  });

  it('shows the brilliant animation for a brilliant quiet move', () => {
    expect(pickSpecialAnimation({ cls: 'brilliant', fenBefore: START_FEN, uci: 'e2e4' })).toMatchObject({
      kind: 'brilliant',
      from: 'e2',
      to: 'e4',
      color: 'w',
      targets: [],
    });
  });

  it('returns null for an illegal move or an ordinary move', () => {
    expect(pickSpecialAnimation({ cls: 'brilliant', fenBefore: START_FEN, uci: 'e2e5' })).toBeNull();
    expect(pickSpecialAnimation({ cls: 'excellent', fenBefore: START_FEN, uci: 'e2e4' })).toBeNull();
  });
});
