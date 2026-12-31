import type { Chess, Move } from 'chess.js';
import type { Color, Termination, TimeClass } from '../../types';
import { START_FEN, describeGameOver, moveToUci } from '../../lib/chess';
import type { BotMoveResult } from '../../lib/bot';
import type { MoveExplanation } from '../../lib/explain';

export const TC_LABEL: Record<TimeClass, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Correspondence',
  other: 'Other',
};

export const BOARD_ZOOM_MIN = 0.7;
export const BOARD_ZOOM_MAX = 1.5;
export const BOARD_ZOOM_STEP = 0.1;

export function stepBoardZoom(value: number, delta: number): number {
  const next = Math.round((value + delta) * 10) / 10;
  return Math.min(BOARD_ZOOM_MAX, Math.max(BOARD_ZOOM_MIN, next));
}

export function boardZoomPercent(value: number): number {
  return Math.round(value * 100);
}

export type Outcome = 'win' | 'loss' | 'draw';

export interface PlayMove {
  san: string;
  uci: string;
  color: Color;
}

export interface PlayResult {
  outcome: Outcome;
  title: string;
  reason: string;
  termination: Termination;
}

export interface PlayState {
  token: number;
  fen: string;
  moves: PlayMove[];
  historyUcis: string[];
  lastMove: { from: string; to: string } | null;
  turn: Color;
  status: 'playing' | 'over';
  result: PlayResult | null;
  playerColor: Color;
  botColor: Color;
  premove: { from: string; to: string } | null;
}

export function makeInitialState(playerColor: Color, token: number): PlayState {
  return {
    token,
    fen: START_FEN,
    moves: [],
    historyUcis: [],
    lastMove: null,
    turn: 'w',
    status: 'playing',
    result: null,
    playerColor,
    botColor: playerColor === 'w' ? 'b' : 'w',
    premove: null,
  };
}

function resultFor(outcome: Outcome, title: string, termination: Termination, reason: string): PlayResult {
  return {
    outcome,
    title,
    reason: termination === 'checkmate' ? 'Checkmate' : reason,
    termination,
  };
}

function outcomeFromWhite(whiteOutcome: 'win' | 'loss' | 'draw' | null, playerColor: Color): Outcome {
  if (playerColor === 'w') return whiteOutcome ?? 'draw';
  return whiteOutcome === 'win' ? 'loss' : whiteOutcome === 'loss' ? 'win' : 'draw';
}

export function outcomeForPlayer(chess: Chess, playerColor: Color): PlayResult | null {
  const info = describeGameOver(chess);
  if (!info.over) return null;
  const outcome = outcomeFromWhite(info.result, playerColor);
  return resultFor(
    outcome,
    outcome === 'win' ? 'You win' : outcome === 'loss' ? 'You lose' : 'Draw',
    info.termination,
    info.reason,
  );
}

/** Result for a local two-player game where the player controls both sides. */
export function outcomeForSelf(chess: Chess, playerColor: Color): PlayResult | null {
  const info = describeGameOver(chess);
  if (!info.over) return null;
  const title = info.result === 'win' ? 'White wins' : info.result === 'loss' ? 'Black wins' : 'Draw';
  return resultFor(outcomeFromWhite(info.result, playerColor), title, info.termination, info.reason);
}

/** Result when the side to move resigns a local two-player game. */
export function outcomeForSelfResignation(resigningColor: Color, boardSide: Color): PlayResult {
  const winner: Color = resigningColor === 'w' ? 'b' : 'w';
  const winnerName = winner === 'w' ? 'White' : 'Black';
  const resigningName = resigningColor === 'w' ? 'White' : 'Black';
  return {
    outcome: winner === boardSide ? 'win' : 'loss',
    title: `${winnerName} wins`,
    reason: `${resigningName} resigned`,
    termination: 'resignation',
  };
}

export function commitMoveState(base: PlayState, chess: Chess, move: Move, selfPlay = false): PlayState {
  const uci = moveToUci(move);
  const over = selfPlay ? outcomeForSelf(chess, base.playerColor) : outcomeForPlayer(chess, base.playerColor);
  return {
    ...base,
    fen: chess.fen(),
    moves: [...base.moves, { san: move.san, uci, color: move.color }],
    historyUcis: [...base.historyUcis, uci],
    lastMove: { from: move.from, to: move.to },
    turn: chess.turn(),
    status: over ? 'over' : 'playing',
    result: over,
    premove: over ? null : base.premove,
  };
}

export type BotInfo = BotMoveResult & { warnings: string[] };

export interface ExplanationView {
  targetPly: number;
  targetMove: PlayMove;
  exp: MoveExplanation | undefined;
  pending: boolean;
  err: string | undefined;
  shownPly: number;
  shownExp: MoveExplanation | undefined;
  shownMove: PlayMove;
}

export interface BlendMember {
  key: string;
  name: string;
  kind: string;
  detail: string;
  elo: number | null;
  approx: boolean;
  weight: number;
}
