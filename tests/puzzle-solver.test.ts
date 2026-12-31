import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { replayMoves, uciToMove } from '../src/lib/chess';
import type { TrainerPuzzle } from '../src/lib/puzzleTrainer';
import {
  applySolverMove,
  initialSolverState,
  revealPuzzle,
} from '../src/lib/puzzleSolver';

function sanLine(fen: string, solution: string[]): string[] {
  const chess = new Chess(fen);
  return solution.map((uci) => {
    const move = chess.move(uciToMove(uci));
    if (!move) throw new Error(`illegal ${uci}`);
    return move.san;
  });
}

function dailyPuzzle(overrides: Partial<TrainerPuzzle> = {}): TrainerPuzzle {
  const fen = new Chess().fen();
  const solution = ['e2e4', 'e7e5', 'g1f3'];
  return {
    id: 'solver-daily',
    tier: 'beginner',
    rating: 1000,
    fen,
    solution,
    san: sanLine(fen, solution),
    themes: ['test'],
    source: 'open-pgn',
    sourceUrl: null,
    pgnUrl: null,
    side: 'w',
    ...overrides,
  };
}

describe('puzzle solver state machine', () => {
  it('starts a daily puzzle with the solver to move', () => {
    const puzzle = dailyPuzzle();
    const state = initialSolverState(puzzle);
    expect(state.fen).toBe(puzzle.fen);
    expect(state.step).toBe(0);
    expect(state.status).toBe('solving');
    expect(state.feedback).toBe('Find the best move for White.');
    expect(state.lastMove).toBeNull();
  });

  it('rejects wrong and illegal moves, allowing a retry', () => {
    const puzzle = dailyPuzzle();
    const start = initialSolverState(puzzle);
    const wrong = applySolverMove(puzzle, start, 'd2', 'd4');
    expect(wrong.solved).toBe(false);
    expect(wrong.state.status).toBe('wrong');
    expect(wrong.state.fen).toBe(start.fen);
    expect(wrong.state.step).toBe(0);
    expect(wrong.state.feedback).toContain('d4 does not match the puzzle line');

    const illegal = applySolverMove(puzzle, wrong.state, 'e2', 'e5');
    expect(illegal.state).toBe(wrong.state);
    expect(illegal.solved).toBe(false);

    const retry = applySolverMove(puzzle, wrong.state, 'e2', 'e4');
    expect(retry.state.status).toBe('solving');
    expect(retry.solved).toBe(false);
  });

  it('plays a multi-move daily line with forced opponent replies', () => {
    const puzzle = dailyPuzzle();
    const start = initialSolverState(puzzle);
    const afterFirst = applySolverMove(puzzle, start, 'e2', 'e4');
    expect(afterFirst.solved).toBe(false);
    expect(afterFirst.state.status).toBe('solving');
    expect(afterFirst.state.step).toBe(2);
    expect(afterFirst.state.feedback).toBe('Correct — e4. Opponent plays e5. Find the next move.');
    expect(afterFirst.state.lastMove).toEqual({ from: 'e7', to: 'e5' });
    expect(afterFirst.state.fen).toBe(replayMoves(['e4', 'e5']).finalFen);
    expect(new Chess(afterFirst.state.fen).turn()).toBe('w');

    const wrongSecond = applySolverMove(puzzle, afterFirst.state, 'd2', 'd4');
    expect(wrongSecond.state.status).toBe('wrong');
    expect(wrongSecond.state.step).toBe(2);
    expect(wrongSecond.state.fen).toBe(afterFirst.state.fen);

    const solved = applySolverMove(puzzle, wrongSecond.state, 'g1', 'f3');
    expect(solved.solved).toBe(true);
    expect(solved.state.status).toBe('solved');
    expect(solved.state.step).toBe(3);
    expect(solved.state.feedback).toBe('Solved — e4 e5 Nf3');
    expect(solved.state.lastMove).toEqual({ from: 'g1', to: 'f3' });
    expect(solved.state.fen).toBe(replayMoves(['e4', 'e5', 'Nf3']).finalFen);

    const afterSolve = applySolverMove(puzzle, solved.state, 'd2', 'd4');
    expect(afterSolve.state).toBe(solved.state);
    expect(afterSolve.solved).toBe(false);
  });

  it('solves a one-move puzzle and a black-to-move puzzle', () => {
    const oneMove = dailyPuzzle({ solution: ['e2e4'], san: ['e4'] });
    const result = applySolverMove(oneMove, initialSolverState(oneMove), 'e2', 'e4');
    expect(result.solved).toBe(true);
    expect(result.state.step).toBe(1);
    expect(result.state.feedback).toBe('Solved — e4');

    const blackFen = replayMoves(['e4']).finalFen;
    const blackPuzzle = dailyPuzzle({
      fen: blackFen,
      side: 'b',
      solution: ['e7e5'],
      san: sanLine(blackFen, ['e7e5']),
    });
    const blackStart = initialSolverState(blackPuzzle);
    expect(blackStart.feedback).toBe('Find the best move for Black.');
    const blackSolved = applySolverMove(blackPuzzle, blackStart, 'e7', 'e5');
    expect(blackSolved.solved).toBe(true);
    expect(blackSolved.state.fen).toBe(replayMoves(['e4', 'e5']).finalFen);
  });

  it('reveals the remaining line without marking the puzzle solved', () => {
    const puzzle = dailyPuzzle();
    const start = initialSolverState(puzzle);
    const afterFirst = applySolverMove(puzzle, start, 'e2', 'e4').state;
    const revealed = revealPuzzle(puzzle, afterFirst);
    expect(revealed.status).toBe('revealed');
    expect(revealed.fen).toBe(afterFirst.fen);
    expect(revealed.feedback).toBe('Best line from this position: Nf3. This puzzle is not counted as solved.');
    expect(revealed.feedback).toContain('not counted as solved');
    const afterReveal = applySolverMove(puzzle, revealed, 'g1', 'f3');
    expect(afterReveal.state).toBe(revealed);
    expect(afterReveal.solved).toBe(false);
  });

  it('accepts validated alternative moves and retries wrong moves in personal drills', () => {
    const fen = replayMoves(['f3', 'e5']).positions[2];
    const puzzle: TrainerPuzzle = {
      id: 'mistake:test',
      tier: null,
      rating: 1450,
      fen,
      solution: ['e2e4'],
      san: ['e4'],
      accepted: ['e2e4', 'b1c3'],
      themes: ['personal', 'blunder'],
      source: 'personal',
      sourceUrl: null,
      pgnUrl: null,
      side: 'w',
    };
    const start = initialSolverState(puzzle);
    expect(start.feedback).toBe('Find the best move for White.');

    const wrong = applySolverMove(puzzle, start, 'g2', 'g4');
    expect(wrong.state.status).toBe('wrong');
    expect(wrong.state.feedback).toContain('g4 is not the best move');
    expect(wrong.state.fen).toBe(fen);

    const alternative = applySolverMove(puzzle, wrong.state, 'b1', 'c3');
    expect(alternative.solved).toBe(true);
    expect(alternative.state.status).toBe('solved');
    expect(alternative.state.feedback).toBe('Solved — Nc3 is the engine\'s choice.');
    expect(alternative.state.fen).toBe(replayMoves(['f3', 'e5', 'Nc3']).finalFen);

    const best = applySolverMove(puzzle, start, 'e2', 'e4');
    expect(best.solved).toBe(true);
    expect(best.state.feedback).toBe('Solved — e4 is the engine\'s choice.');

    const revealed = revealPuzzle(puzzle, start);
    expect(revealed.status).toBe('revealed');
    expect(revealed.feedback).toBe("Engine's best move: e4. This puzzle is not counted as solved.");
    expect(applySolverMove(puzzle, revealed, 'e2', 'e4').state).toBe(revealed);

    expect(initialSolverState(puzzle)).toEqual(start);
  });
});
