import type { Chess, Move } from 'chess.js';
import type { Color, Termination, TimeClass } from '../../types';
import { START_FEN, describeGameOver, moveToUci } from '../../lib/chess';
import { playCheckmate, playSound } from '../../lib/sounds';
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

export function outcomeForPlayer(chess: Chess, playerColor: Color): PlayResult | null {
  const info = describeGameOver(chess);
  if (!info.over) return null;
  const whiteOutcome = info.result; // from White's point of view
  const outcome: Outcome = playerColor === 'w' ? whiteOutcome ?? 'draw' : whiteOutcome === 'win' ? 'loss' : whiteOutcome === 'loss' ? 'win' : 'draw';
  const reason = info.termination === 'checkmate' ? 'Checkmate' : info.reason;
  return {
    outcome,
    title: outcome === 'win' ? 'You win' : outcome === 'loss' ? 'You lose' : 'Draw',
    reason,
    termination: info.termination,
  };
}

export function playGameEndSound(outcome: Outcome, termination: Termination, enabled: boolean) {
  if (outcome === 'win' && termination === 'checkmate') playCheckmate(enabled);
  else playSound(outcome === 'win' ? 'win' : outcome === 'loss' ? 'lose' : 'draw', enabled);
}

export function commitMoveState(base: PlayState, chess: Chess, move: Move): PlayState {
  const uci = moveToUci(move);
  const over = outcomeForPlayer(chess, base.playerColor);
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
