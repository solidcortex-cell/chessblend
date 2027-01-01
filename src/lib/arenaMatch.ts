import { Chess } from 'chess.js';
import { getLegend } from '../data/legends';
import {
  defaultBlendConfig,
  type BlendConfig,
  type Color,
  type PlayerAccount,
  type Termination,
} from '../types';
import type { ActiveGame } from './activeGames';
import { recklessAccuracy } from './analysis';
import { buildBlendData, summarizeBlendElo } from './blend';
import { chooseBotMove, type BotMoveRequest } from './bot';
import { START_FEN, describeGameOver, moveToUci, uciToMove } from './chess';
import { getReckless } from './engine';
import { explainMove } from './explain';
import type { HistoryGame, HistoryArenaSide } from './gameHistory';
import { buildLegendBook } from './legends';
import { liveQualityClass, qualityMarkerFor, type ReviewMarkerClass } from './moveQuality';
import { isKnownOpeningPosition } from './openings';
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

export interface ArenaMoveGrade {
  color: Color;
  accuracy: number;
  cls: ReviewMarkerClass;
  badge: { label: string; color: string } | null;
}

/** Input for one move grade. The runner passes it to the grader. */
export interface ArenaGradeInput {
  /** 1-based move number in the match. */
  ply: number;
  color: Color;
  fenBefore: string;
  fenAfter: string;
  san: string;
  uci: string;
}

export type ArenaMoveGrader = (input: ArenaGradeInput) => Promise<Omit<ArenaMoveGrade, 'color'>>;

export interface ArenaMatchState {
  matchId: string | null;
  /** Changes on every start, pause and resume, so old loops stop. */
  token: number;
  white: ArenaSide | null;
  black: ArenaSide | null;
  startedAt: number;
  /** Last move or control change, for the Active games timestamp. */
  updatedAt: number;
  fen: string;
  moves: ArenaMove[];
  lastMove: { from: string; to: string } | null;
  turn: Color;
  status: ArenaStatus;
  /** True while every remaining move is played at once without the turn waits. */
  simulating: boolean;
  thinkingSide: Color | null;
  result: ArenaResult | null;
  error: string | null;
  /** Accuracy and quality for each graded move, keyed by 1-based ply. */
  grades: Record<number, ArenaMoveGrade>;
}

export interface ArenaMatchDeps {
  getAccounts: () => PlayerAccount[];
  getSoundEnabled: () => boolean;
  /** Called once when a match ends. The game is ready for the History list. */
  onFinished: (game: HistoryGame) => void;
  /** Test hooks: replace the engine chooser/grader and the waits. */
  chooseMove?: (request: BotMoveRequest) => Promise<{ uci: string }>;
  gradeMove?: ArenaMoveGrader;
  minMoveIntervalMs?: number;
  betweenMoveMs?: number;
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** Minimum time for each side's turn so people can follow the match. */
export const MIN_ARENA_MOVE_INTERVAL_MS = 3000;
const BETWEEN_MOVES_MS = 250;
const GRADE_DEPTH = 8;

const IDLE_STATE: ArenaMatchState = {
  matchId: null,
  token: 0,
  white: null,
  black: null,
  startedAt: 0,
  updatedAt: 0,
  fen: START_FEN,
  moves: [],
  lastMove: null,
  turn: 'w',
  status: 'idle',
  simulating: false,
  thinkingSide: null,
  result: null,
  error: null,
  grades: {},
};

let state: ArenaMatchState = { ...IDLE_STATE };
let runtime: ArenaMatchDeps | null = null;
let abortRef: AbortController | null = null;
let viewCount = 0;
const listeners = new Set<() => void>();
const pendingGrades = new Set<string>();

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

/**
 * Mark the AI vs AI page as on screen. Sounds and the thinking view belong to
 * that page only; the app store also subscribes, so it must not count here.
 */
export function registerArenaMatchView(): () => void {
  viewCount += 1;
  return () => {
    viewCount = Math.max(0, viewCount - 1);
  };
}

/** True while at least one AI vs AI page is on screen. Sounds play only then. */
export function isArenaMatchViewed(): boolean {
  return viewCount > 0;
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

export function arenaSideName(side: ArenaSide): string {
  if (side.kind === 'legend') return getLegend(side.legendId)?.name ?? side.legendId;
  return side.name;
}

function arenaSideLegendId(side: ArenaSide): string | null {
  return side.kind === 'legend' ? side.legendId : null;
}

/** Mean accuracy per side from the graded moves, or null before a side has one. */
export function arenaAccuracy(grades: Record<number, ArenaMoveGrade>): { w: number | null; b: number | null } {
  const totals: Record<Color, { sum: number; count: number }> = {
    w: { sum: 0, count: 0 },
    b: { sum: 0, count: 0 },
  };
  for (const grade of Object.values(grades)) {
    totals[grade.color].sum += grade.accuracy;
    totals[grade.color].count += 1;
  }
  return {
    w: totals.w.count ? totals.w.sum / totals.w.count : null,
    b: totals.b.count ? totals.b.sum / totals.b.count : null,
  };
}

/** Grade one move with the same depth-8 formula as the AI vs AI page meters. */
const defaultGradeMove: ArenaMoveGrader = async (input) => {
  const exp = await explainMove({
    fenBefore: input.fenBefore,
    san: input.san,
    uci: input.uci,
    ply: input.ply,
    evaluate: (fen, depth) => getReckless().evaluate(fen, depth),
    depth: GRADE_DEPTH,
  });
  const cls = liveQualityClass({
    cls: exp.cls,
    cpl: exp.cpl,
    evalBefore: exp.evalBefore,
    evalAfter: exp.evalAfter,
    knownOpening: isKnownOpeningPosition(input.fenAfter),
  });
  const marker = qualityMarkerFor(cls);
  return {
    accuracy: recklessAccuracy(exp.evalBefore, exp.evalAfter, exp.isBest),
    cls,
    badge: marker ? { label: marker.label, color: marker.color } : null,
  };
};

function launchGrade(matchId: string, input: ArenaGradeInput): void {
  if (!matchId) return;
  const key = `${matchId}:${input.ply}`;
  if (pendingGrades.has(key)) return;
  const deps = runtime;
  if (!deps) return;
  pendingGrades.add(key);
  const grade = deps.gradeMove ?? defaultGradeMove;
  void grade(input)
    .then((result) => {
      pendingGrades.delete(key);
      // Pause and resume keep the same match id; a new match or a cancel does not.
      if (state.matchId !== matchId || !state.moves[input.ply - 1] || state.grades[input.ply]) return;
      setState({ ...state, grades: { ...state.grades, [input.ply]: { ...result, color: input.color } } });
    })
    .catch(() => {
      pendingGrades.delete(key);
    });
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
    botConfig: defaultBlendConfig(),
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

/** Build the Active games row for a live match. Finished or idle matches return null. */
export function buildArenaActiveGame(match: ArenaMatchState): ActiveGame | null {
  if (!match.matchId || !match.white || !match.black) return null;
  if (match.status !== 'playing' && match.status !== 'paused') return null;
  const whiteName = arenaSideName(match.white);
  const blackName = arenaSideName(match.black);
  const whiteLegend = arenaSideLegendId(match.white);
  return {
    id: match.matchId,
    createdAt: match.startedAt || Date.now(),
    updatedAt: match.updatedAt || Date.now(),
    playerColor: 'w',
    botColor: 'b',
    moves: match.moves,
    historyUcis: match.moves.map((move) => move.uci),
    fen: match.fen,
    turn: match.turn,
    lastMove: match.lastMove,
    botName: `${whiteName} vs ${blackName}`,
    legendId: whiteLegend,
    selectedBotId: '',
    activeBotName: null,
    config: defaultBlendConfig(),
    tcOverrides: {},
    sideChoice: 'w',
    botInfo: null,
    selfPlay: false,
    arena: true,
    arenaWhite: { name: whiteName, legendId: whiteLegend },
    arenaBlack: { name: blackName, legendId: arenaSideLegendId(match.black) },
    arenaAccuracy: arenaAccuracy(match.grades),
    arenaStatus: match.simulating ? 'simulating' : match.status === 'paused' ? 'paused' : 'playing',
  };
}

async function runLoop(token: number): Promise<void> {
  while (state.token === token && state.status === 'playing') {
    const live = state;
    const white = live.white;
    const black = live.black;
    const deps = runtime;
    if (!white || !black || !deps) return;
    const fast = live.simulating;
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
        skipThinkDelay: fast,
        signal: abort.signal,
      });
      if (abort.signal.aborted || state.token !== token) return;
      if (!fast) {
        const minInterval = deps.minMoveIntervalMs ?? MIN_ARENA_MOVE_INTERVAL_MS;
        const remaining = minInterval - (Date.now() - turnStartedAt);
        if (remaining > 0) {
          await (deps.wait ?? wait)(remaining, abort.signal);
          if (abort.signal.aborted || state.token !== token) return;
        }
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
      const uci = moveToUci(move);
      const moves = [...current.moves, { san: move.san, uci, color: move.color }];
      const next: ArenaMatchState = {
        ...current,
        fen: board.fen(),
        moves,
        lastMove: { from: move.from, to: move.to },
        turn: board.turn(),
        status: info.over ? 'over' : 'playing',
        simulating: info.over ? false : current.simulating,
        thinkingSide: null,
        result: outcome,
        error: null,
        updatedAt: Date.now(),
      };
      const matchId = next.matchId;
      const viewed = isArenaMatchViewed();
      setState(next);
      if (matchId) {
        launchGrade(matchId, {
          ply: moves.length,
          color: move.color,
          fenBefore: current.fen,
          fenAfter: next.fen,
          san: move.san,
          uci,
        });
      }
      const soundOn = viewed && deps.getSoundEnabled();
      if (info.over && outcome) {
        if (soundOn) playGameEndSound(outcome.winner === null ? 'draw' : 'win', info.termination, true);
        const record = buildArenaHistoryGame(next);
        if (record) deps.onFinished(record);
        return;
      }
      if (!fast) {
        if (soundOn) playMoveSound(board, move, true);
        await (deps.wait ?? wait)(deps.betweenMoveMs ?? BETWEEN_MOVES_MS, abort.signal);
        if (abort.signal.aborted || state.token !== token || state.status !== 'playing') return;
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError' || abort.signal.aborted || state.token !== token) return;
      const current = state;
      if (current.token !== token) return;
      setState({
        ...current,
        status: current.moves.length ? 'paused' : 'idle',
        simulating: false,
        thinkingSide: null,
        updatedAt: Date.now(),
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
  const now = Date.now();
  setState({
    matchId: newMatchId(),
    token,
    white: setup.white,
    black: setup.black,
    startedAt: now,
    updatedAt: now,
    fen: START_FEN,
    moves: [],
    lastMove: null,
    turn: 'w',
    status: 'playing',
    simulating: false,
    thinkingSide: null,
    result: null,
    error: null,
    grades: {},
  });
  void runLoop(token);
}

export function pauseArenaMatch(): void {
  const current = state;
  if (current.status !== 'playing' || current.simulating) return;
  abortRef?.abort();
  abortRef = null;
  setState({ ...current, token: current.token + 1, status: 'paused', thinkingSide: null, updatedAt: Date.now() });
}

export function resumeArenaMatch(): void {
  const current = state;
  if (current.status !== 'paused') return;
  const token = current.token + 1;
  setState({ ...current, token, status: 'playing', simulating: false, thinkingSide: null, error: null, updatedAt: Date.now() });
  void runLoop(token);
}

/**
 * Play every remaining move at once, without the 3 second turn waits. The
 * match ends as soon as the bots finish, and the result goes to History.
 */
export function simulateArenaMatchToEnd(): void {
  const current = state;
  if (!runtime || current.simulating) return;
  if (current.status !== 'playing' && current.status !== 'paused') return;
  abortRef?.abort();
  abortRef = null;
  const token = current.token + 1;
  setState({
    ...current,
    token,
    status: 'playing',
    simulating: true,
    thinkingSide: null,
    error: null,
    updatedAt: Date.now(),
  });
  void runLoop(token);
}

/** Stop a match without saving it, and clear the arena back to setup. */
export function cancelArenaMatch(): void {
  abortRef?.abort();
  abortRef = null;
  setState({ ...IDLE_STATE, token: state.token + 1 });
}
