import { Chess, type Move } from 'chess.js';
import type { Color, Termination } from '../types';
import { START_FEN, describeGameOver, moveToUci, uciToMove } from './chess';

export interface PlayedMove {
  san: string;
  uci: string;
  color: Color;
}

export interface BotGameResult {
  outcome: 'win' | 'loss' | 'draw';
  title: string;
  reason: string;
  termination: Termination;
}

export interface BotGameState {
  fen: string;
  moves: PlayedMove[];
  turn: Color;
  result: BotGameResult | null;
}

export type PromotionChoice = 'q' | 'r' | 'b' | 'n';

const TITLE = { win: 'You won', loss: 'You lost', draw: 'Draw' } as const;

export function otherColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function resultFor(chess: Chess, playerColor: Color): BotGameResult | null {
  const info = describeGameOver(chess);
  if (!info.over) return null;
  const whiteResult = info.result ?? 'draw';
  const outcome = whiteResult === 'draw' ? 'draw' : (whiteResult === 'win') === (playerColor === 'w') ? 'win' : 'loss';
  return { outcome, title: TITLE[outcome], reason: info.termination === 'checkmate' ? 'Checkmate' : info.reason, termination: info.termination };
}

/** Rebuild the full game, so threefold repetition is counted from the first move. */
export function replayGame(ucis: string[]): Chess {
  const chess = new Chess(START_FEN);
  for (const uci of ucis) chess.move(uciToMove(uci));
  return chess;
}

export function gameFrom(ucis: string[], playerColor: Color): BotGameState {
  const chess = new Chess(START_FEN);
  const moves = ucis.map((uci) => {
    const move = chess.move(uciToMove(uci));
    return { san: move.san, uci: moveToUci(move), color: move.color };
  });
  return { fen: chess.fen(), moves, turn: chess.turn(), result: resultFor(chess, playerColor) };
}

export function legalMoves(state: BotGameState, from: string, to: string): Move[] {
  return new Chess(state.fen).moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
}

export function playUci(state: BotGameState, uci: string, playerColor: Color): BotGameState {
  return gameFrom([...state.moves.map((m) => m.uci), uci], playerColor);
}

export function resignGame(state: BotGameState): BotGameState {
  return { ...state, result: { outcome: 'loss', title: TITLE.loss, reason: 'You resigned', termination: 'resignation' } };
}

/**
 * How many half-moves to keep so it is the player's turn again, one turn
 * earlier than now. Null when there is no earlier turn.
 */
export function pliesAfterUndo(state: BotGameState, playerColor: Color): number | null {
  for (let ply = state.moves.length - 1; ply >= 0; ply--) {
    if (state.moves[ply].color === playerColor) return ply;
  }
  return null;
}

const START_COUNT: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
export type CapturedPiece = 'p' | 'n' | 'b' | 'r' | 'q';

/** Pieces a colour has taken, and how many points it is ahead. */
export function capturesBy(color: Color, fen: string): { pieces: CapturedPiece[]; lead: number } {
  const board = fen.split(' ')[0];
  const count = (piece: string, side: Color) => board.split(side === 'w' ? piece.toUpperCase() : piece).length - 1;
  const victim = otherColor(color);
  const kinds = Object.keys(START_COUNT) as CapturedPiece[];
  return {
    pieces: kinds.flatMap((kind) => Array<CapturedPiece>(Math.max(0, START_COUNT[kind] - count(kind, victim))).fill(kind)),
    lead: kinds.reduce((sum, kind) => sum + VALUE[kind] * (count(kind, color) - count(kind, victim)), 0),
  };
}
