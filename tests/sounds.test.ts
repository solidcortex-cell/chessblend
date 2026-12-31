import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { moveSoundName } from '../src/lib/sounds';

function play(fen: string, ...moves: string[]) {
  const chess = fen ? new Chess(fen) : new Chess();
  let last = chess.move(moves[0]);
  for (const san of moves.slice(1)) last = chess.move(san);
  return { chess, move: last };
}

describe('move sound selection', () => {
  it('uses the quiet move sound for a normal move', () => {
    const { chess, move } = play('', 'e4');
    expect(moveSoundName(chess, move)).toBe('move');
  });

  it('uses the capture sound for a capture', () => {
    const { chess, move } = play('', 'e4', 'd5', 'exd5');
    expect(moveSoundName(chess, move)).toBe('capture');
  });

  it('uses the castle sound for kingside and queenside castling', () => {
    const kingside = play('', 'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O');
    expect(moveSoundName(kingside.chess, kingside.move)).toBe('castle');
    const queenside = play(
      '',
      'd4',
      'd5',
      'Nc3',
      'Nc6',
      'Bf4',
      'Bf5',
      'Qd2',
      'Qd7',
      'O-O-O',
    );
    expect(moveSoundName(queenside.chess, queenside.move)).toBe('castle');
  });

  it('uses the check sound when the move gives check', () => {
    const { chess, move } = play('', 'e4', 'f5', 'Qh5+');
    expect(moveSoundName(chess, move)).toBe('check');
  });

  it('uses the promotion sound for a promotion, even with capture', () => {
    const promote = play('1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a8=Q');
    expect(moveSoundName(promote.chess, promote.move)).toBe('promote');
    const capture = play('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'axb8=Q');
    expect(moveSoundName(capture.chess, capture.move)).toBe('promote');
  });
});
