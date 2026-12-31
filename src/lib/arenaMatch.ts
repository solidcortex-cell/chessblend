import { Chess } from 'chess.js';
import { getLegend } from '../data/legends';
import {
  DEFAULT_TC_INFLUENCE,
  TIME_CLASSES,
  type BlendConfig,
  type Color,
  type PlayerAccount,
  type Termination,
  type TimeClass,
} from '../types';
import { buildBlendData, summarizeBlendElo } from './blend';
import { chooseBotMove, type BotMoveRequest } from './bot';
import { START_FEN, describeGameOver, moveToUci, uciToMove } from './chess';
import type { HistoryGame, HistoryArenaSide } from './gameHistory';
import { buildLegendBook } from './legends';
import { playGameEndSound, playMoveSound } from './sounds';

/** One side of an AI vs AI match. It is a plain snapshot, so it survives page changes. */
export type ArenaSide =
  | { kind: 'legend'; legendId: string }
  | { kind: 'custom'; name: string; detail: string; config: BlendConfig; elo: number | null };

export interface ArenaMove {
  san: string;
  uci: string;
  color: Color;
}

export interface ArenaResult {
  winner: Color | null;
  title: string;
  reason: string;
  termination: Termination;
}

export type ArenaStatus = 'idle' | 'playing' | 'paused' | 'over';

export interface ArenaMatchState {
  matchId: string | null;
  /** Changes on every start, pause and resume, so old loops stop. */
  token: number;
  white: ArenaSide | null;
  black: ArenaSide | null;
  startedAt: number;
  fen: string;
  moves: ArenaMove[];
  lastMove: { from: string; to: string } | null;
  turn: Color;
  status: ArenaStatus;
  thinkingSide: Color | null;
  result: ArenaResult | null;
  error: string | null;
}

export interface ArenaMatchDeps {
  getAccounts: () => PlayerAccount[];
  getSoundEnabled: () => boolean;
  /** Called once when a match ends. The game is ready for the History list. */
  onFinished: (game: HistoryGame) => void;
  /** Test hooks: replace the engine chooser and the waits. */
  chooseMove?: (request: BotMoveRequest) => Promise<{ uci: string }>;
  minMoveIntervalMs?: number;
  betweenMoveMs?: number;
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** Minimum time for each side's turn so people can follow the match. */
export const MIN_ARENA_MOVE_INTERVAL_MS = 3000;
const BETWEEN_MOVES_MS = 250;

const IDLE_STATE: ArenaMatchState = {
  matchId: null,
  token: 0,
  white: null,
  black: null,
  startedAt: 0,
  fen: START_FEN,
  moves: [],
  lastMove: null,
  turn: 'w',
  status: 'idle',
  thinkingSide: null,
  result: null,
  error: null,
};

let state: ArenaMatchState = { ...IDLE_STATE };
let runtime: ArenaMatchDeps | null = null;
let abortRef: AbortController | null = null;
const listeners = new Set<() => void>();

function setState(next: ArenaMatchState): void {
  state = next;
  for (const listener of [...listeners]) listener();
}

export function subscribeArenaMatch(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getArenaMatchState(): ArenaMatchState {
  return state;
}

/** True while at least one AI vs AI page is on screen. Sounds play only then. */
export function isArenaMatchViewed(): boolean {
  return listeners.size > 0;
}

/** Connect the runner to the app (accounts, sounds, History). Safe to call again. */
export function configureArenaMatch(deps: ArenaMatchDeps): void {
  runtime = deps;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (ms <= 0 || signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }
    function onAbort() {
      clearTimeout(timer);
      resolve();
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function newMatchId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `arena-${crypto.randomUUID()}`;
    }
  } catch {
    /* fall back to a time-based id */
  }
  return `arena-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function emptyConfig(): BlendConfig {
  const tcInfluence = {} as Record<TimeClass, number>;
  for (const tc of TIME_CLASSES) tcInfluence[tc] = DEFAULT_TC_INFLUENCE[tc];
  return { accounts: [], legends: [], tcInfluence };
}

export function arenaSideName(side: ArenaSide): string {
  if (side.kind === 'legend') return getLegend(side.legendId)?.name ?? side.legendId;
  return side.name;
}

function arenaSideLegendId(side: ArenaSide): string | null {
  return side.kind === 'legend' ? side.legendId : null;
}

/** Build the compact History record for a finished AI vs AI match. */
export function buildArenaHistoryGame(match: ArenaMatchState): HistoryGame | null {
  if (!match.matchId || !match.white || !match.black || match.status !== 'over' || !match.result) return null;
  const whiteName = arenaSideName(match.white);
  const blackName = arenaSideName(match.black);
  const arenaWhite: HistoryArenaSide = { name: whiteName, legendId: arenaSideLegendId(match.white) };
  const arenaBlack: HistoryArenaSide = { name: blackName, legendId: arenaSideLegendId(match.black) };
  const winner = match.result.winner;
  return {
    id: match.matchId,
    playedAt: Date.now(),
    createdAt: match.startedAt || Date.now(),
    botName: `${whiteName} vs ${blackName}`,
    legendId: null,
    selectedBotId: '',
    botConfig: emptyConfig(),
    // Arena results are stored from White's point of view; the History UI
    // treats arena games as neutral and never shows "You" for them.
    playerColor: 'w',
    result: winner === 'w' ? 'win' : winner === 'b' ? 'loss' : 'draw',
    title: match.result.title,
    reason: match.result.reason,
    termination: match.result.termination,
    moves: match.moves,
    arena: true,
    arenaWhite,
    arenaBlack,
  };
}

async function runLoop(token: number): Promise<void> {
  while (state.token === token && state.status === 'playing') {
    const live = state;
    const white = live.white;
    const black = live.black;
    const deps = runtime;
    if (!white || !black || !deps) return;
    const turn: Color = live.turn;
    const turnStartedAt = Date.now();
    setState({ ...live, thinkingSide: turn, error: null });
    const abort = new AbortController();
    abortRef = abort;
    try {
      const bot = turn === 'w' ? white : black;
      let book;
      let baseElo: number;
      if (bot.kind === 'legend') {
        const legend = getLegend(bot.legendId);
        if (!legend) throw new Error('The legend bot was not found.');
        book = buildLegendBook(legend, turn);
        baseElo = legend.strength;
      } else {
        const blend = buildBlendData(deps.getAccounts(), bot.config, { botColor: turn });
        book = blend.book;
        baseElo = summarizeBlendElo(blend)?.elo ?? 1500;
      }
      const pickMove = deps.chooseMove ?? chooseBotMove;
      const pick = await pickMove({
        chess: new Chess(live.fen),
        book,
        baseElo,
        historyUcis: live.moves.map((move) => move.uci),
        remainingSec: null,
        thinkMode: 'quick',
        signal: abort.signal,
      });
      if (abort.signal.aborted || state.token !== token) return;
      const minInterval = deps.minMoveIntervalMs ?? MIN_ARENA_MOVE_INTERVAL_MS;
      const remaining = minInterval - (Date.now() - turnStartedAt);
      if (remaining > 0) {
        await (deps.wait ?? wait)(remaining, abort.signal);
        if (abort.signal.aborted || state.token !== token) return;
      }
      const current = state;
      if (current.token !== token || current.status !== 'playing') return;
      const board = new Chess(current.fen);
      const move = board.move(uciToMove(pick.uci));
      const info = describeGameOver(board);
      let outcome: ArenaResult | null = null;
      if (info.over) {
        if (info.result === 'draw' || !info.result) {
          outcome = { winner: null, title: 'Draw', reason: info.reason, termination: info.termination };
        } else {
          const winner: Color = info.result === 'win' ? 'w' : 'b';
          const winnerName = winner === 'w' ? arenaSideName(white) : arenaSideName(black);
          outcome = { winner, title: `${winnerName} wins`, reason: info.reason, termination: info.termination };
        }
      }
      const moves = [...current.moves, { san: move.san, uci: moveToUci(move), color: move.color }];
      const next: ArenaMatchState = {
        ...current,
        fen: board.fen(),
        moves,
        lastMove: { from: move.from, to: move.to },
        turn: board.turn(),
        status: info.over ? 'over' : 'playing',
        thinkingSide: null,
        result: outcome,
        error: null,
      };
      const viewed = listeners.size > 0;
      setState(next);
      const soundOn = viewed && deps.getSoundEnabled();
      if (info.over && outcome) {
        if (soundOn) playGameEndSound(outcome.winner === null ? 'draw' : 'win', info.termination, true);
        const record = buildArenaHistoryGame(next);
        if (record) deps.onFinished(record);
        return;
      }
      if (soundOn) playMoveSound(board, move, true);
      await (deps.wait ?? wait)(deps.betweenMoveMs ?? BETWEEN_MOVES_MS, abort.signal);
      if (abort.signal.aborted || state.token !== token || state.status !== 'playing') return;
    } catch (err) {
      if ((err as Error).name === 'AbortError' || abort.signal.aborted || state.token !== token) return;
      const current = state;
      if (current.token !== token) return;
      setState({
        ...current,
        status: current.moves.length ? 'paused' : 'idle',
        thinkingSide: null,
        error: (err as Error).message || 'The bots could not complete the move.',
      });
      return;
    } finally {
      if (abortRef === abort) abortRef = null;
    }
  }
}

/** Start a fresh match. Any running match is stopped and not saved. */
export function startArenaMatch(setup: { white: ArenaSide; black: ArenaSide }): void {
  if (!runtime) return;
  abortRef?.abort();
  abortRef = null;
  const token = state.token + 1;
  setState({
    matchId: newMatchId(),
    token,
    white: setup.white,
    black: setup.black,
    startedAt: Date.now(),
    fen: START_FEN,
    moves: [],
    lastMove: null,
    turn: 'w',
    status: 'playing',
    thinkingSide: null,
    result: null,
    error: null,
  });
  void runLoop(token);
}

export function pauseArenaMatch(): void {
  const current = state;
  if (current.status !== 'playing') return;
  abortRef?.abort();
  abortRef = null;
  setState({ ...current, token: current.token + 1, status: 'paused', thinkingSide: null });
}

export function resumeArenaMatch(): void {
  const current = state;
  if (current.status !== 'paused') return;
  const token = current.token + 1;
  setState({ ...current, token, status: 'playing', thinkingSide: null, error: null });
  void runLoop(token);
}

/** Stop a match without saving it, and clear the arena back to setup. */
export function cancelArenaMatch(): void {
  abortRef?.abort();
  abortRef = null;
  setState({ ...IDLE_STATE, token: state.token + 1 });
}
