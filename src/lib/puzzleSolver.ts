import { Chess } from 'chess.js';
import type { Color } from '../types';
import { uciToMove } from './chess';
import type { TrainerPuzzle } from './puzzleTrainer';

export type SolverStatus = 'solving' | 'wrong' | 'solved' | 'revealed';

export interface SolverState {
  fen: string;
  /** Index of the next expected move in puzzle.solution. Always even on the user's turn. */
  step: number;
  status: SolverStatus;
  feedback: string;
  lastMove: { from: string; to: string } | null;
}

export interface MoveResult {
  state: SolverState;
  /** True only when this move completes the puzzle. */
  solved: boolean;
}

export function sideName(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

export function initialSolverState(puzzle: TrainerPuzzle): SolverState {
  return {
    fen: puzzle.fen,
    step: 0,
    status: 'solving',
    feedback: `Find the best move for ${sideName(puzzle.side)}.`,
    lastMove: null,
  };
}

export function revealPuzzle(puzzle: TrainerPuzzle, state: SolverState): SolverState {
  const line = puzzle.san.slice(state.step).join(' ') || puzzle.san.join(' ');
  return {
    ...state,
    status: 'revealed',
    feedback:
      puzzle.source === 'personal'
        ? `Engine's best move: ${line}. This puzzle is not counted as solved.`
        : `Best line from this position: ${line}. This puzzle is not counted as solved.`,
  };
}

/**
 * Apply one board move to a puzzle attempt.
 * - Illegal moves and moves after solved/revealed return the same state object.
 * - Wrong moves keep the board unchanged so the user can retry.
 * - Correct daily moves apply the forced opponent reply immediately.
 * - Personal drills accept any validated engine top move.
 */
export function applySolverMove(puzzle: TrainerPuzzle, state: SolverState, from: string, to: string): MoveResult {
  if (state.status !== 'solving' && state.status !== 'wrong') return { state, solved: false };
  const uci = `${from}${to}`;
  let chess: Chess;
  try {
    chess = new Chess(state.fen);
  } catch {
    return { state, solved: false };
  }
  let played: ReturnType<Chess['move']>;
  try {
    played = chess.move(uciToMove(uci));
  } catch {
    return { state, solved: false };
  }
  if (!played) return { state, solved: false };

  if (puzzle.source === 'personal') {
    const accepted = puzzle.accepted ?? puzzle.solution;
    if (accepted.includes(uci)) {
      return {
        state: {
          fen: chess.fen(),
          step: state.step + 1,
          status: 'solved',
          feedback: `Solved — ${played.san} is the engine's choice.`,
          lastMove: { from, to },
        },
        solved: true,
      };
    }
    return {
      state: {
        ...state,
        status: 'wrong',
        feedback: `${played.san} is not the best move. Try again, or show the answer.`,
      },
      solved: false,
    };
  }

  const expected = puzzle.solution[state.step];
  if (!expected || uci !== expected) {
    return {
      state: {
        ...state,
        status: 'wrong',
        feedback: `${played.san} does not match the puzzle line. Try again, or show the answer.`,
      },
      solved: false,
    };
  }

  const nextStep = state.step + 1;
  if (nextStep >= puzzle.solution.length) {
    return {
      state: {
        fen: chess.fen(),
        step: nextStep,
        status: 'solved',
        feedback: `Solved — ${puzzle.san.join(' ')}`,
        lastMove: { from, to },
      },
      solved: true,
    };
  }

  const replyUci = puzzle.solution[nextStep];
  let reply: ReturnType<Chess['move']>;
  try {
    reply = chess.move(uciToMove(replyUci));
  } catch {
    return { state, solved: false };
  }
  if (!reply) return { state, solved: false };
  const followingStep = nextStep + 1;
  const move = { from: replyUci.slice(0, 2), to: replyUci.slice(2, 4) };
  if (followingStep >= puzzle.solution.length) {
    return {
      state: {
        fen: chess.fen(),
        step: followingStep,
        status: 'solved',
        feedback: `Solved — ${puzzle.san.join(' ')}`,
        lastMove: move,
      },
      solved: true,
    };
  }
  return {
    state: {
      fen: chess.fen(),
      step: followingStep,
      status: 'solving',
      feedback: `Correct — ${played.san}. Opponent plays ${reply.san}. Find the next move.`,
      lastMove: move,
    },
    solved: false,
  };
}
