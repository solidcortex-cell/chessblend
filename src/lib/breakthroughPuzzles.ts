import { Chess } from 'chess.js';
import {
  EMPTY_FILTER,
  type GameAnalysis,
  type GameFilter,
  type MoveAssessment,
  type PlayerAccount,
  type StoredGame,
} from '../types';
import { filterGames } from './blend';
import {
  formatEval,
  hashString,
  moveToUci,
  normalizeFenKey,
  parseTimeControl,
  replayMoves,
  uciToMove,
} from './chess';
import type { BreakthroughInfo, TrainerPuzzle } from './puzzleTrainer';

/** Maximum number of breakthrough puzzles returned for one player and filter. */
export const MAX_BREAKTHROUGH_PUZZLES = 12;
/** Maximum number of plies shown in an engine-verified breakthrough line. */
export const MAX_BREAKTHROUGH_LINE_PLIES = 5;

const STRUGGLE_CPL_THRESHOLD = 80;
const LONG_THINK_MIN_SECONDS = 12;
const LONG_THINK_MEDIAN_FACTOR = 2;
const WIN_CP = 150;
const LOSS_CP = -150;
const SLIPPAGE_MIN_DROP = 80;
const DECLINE_SEQUENCE_MIN_DROP = 100;
const DECLINE_SEQUENCE_MIN_MOVES = 2;
const PLAIN_UCI = /^[a-h][1-8][a-h][1-8]$/;

const LOW_QUALITY = 'Low move quality';
const LONG_THINK = 'Long think';
const BACKTRACKING = 'Repeated backtracking';

type SlippageKind = 'win-to-draw' | 'draw-to-loss' | 'win-to-loss' | 'declining';

export interface BreakthroughAnalysis {
  analyzedGames: number;
  puzzles: TrainerPuzzle[];
}

interface GameData {
  game: StoredGame;
  positions: string[];
  moves: ReturnType<typeof replayMoves>['moves'];
  assessments: MoveAssessment[];
  clocks: (number | null)[];
  initialClock: number | null;
  increment: number;
  firstSeen: Map<string, number>;
}

interface Visit {
  game: StoredGame;
  assessment: MoveAssessment;
  fen: string;
  best: { uci: string; san: string };
  positionKey: string;
  thinkTime: number | null;
  longThink: boolean;
  lowQuality: boolean;
  backtrack: boolean;
  patterns: string[];
  direct: SlippageKind | null;
}

interface SlippageEvent {
  visit: Visit;
  kind: SlippageKind;
  drop: number;
  sequenceLength: number;
}

interface StalemateGroup {
  key: string;
  occurrences: number;
  visits: number;
  games: Set<string>;
  patterns: Set<string>;
  maxCpl: number;
  bestScore: number;
  representative: Visit | null;
}

interface SlippageGroup {
  key: string;
  occurrences: number;
  visits: number;
  games: Set<string>;
  patterns: Set<string>;
  maxDrop: number;
  hasWinToLoss: boolean;
  bestScore: number;
  representative: SlippageEvent | null;
}

interface Candidate {
  kind: 'stalemate' | 'slippage';
  score: number;
  group: StalemateGroup | SlippageGroup;
}

function moveLabel(ply0: number, san: string): string {
  const moveNumber = Math.floor(ply0 / 2) + 1;
  return ply0 % 2 === 0 ? `${moveNumber}. ${san}` : `${moveNumber}... ${san}`;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function advantageRank(cp: number): 0 | 1 | 2 {
  if (cp >= WIN_CP) return 2;
  if (cp <= LOSS_CP) return 0;
  return 1;
}

function classifySlippage(a: MoveAssessment): { kind: SlippageKind; drop: number } | null {
  const beforeRank = advantageRank(a.evalBefore);
  const afterRank = advantageRank(a.evalAfter);
  if (afterRank >= beforeRank) return null;
  const drop = Math.min(Math.max(0, a.evalBefore - a.evalAfter), 1200);
  if (drop < SLIPPAGE_MIN_DROP) return null;
  if (beforeRank === 2 && afterRank === 1) return { kind: 'win-to-draw', drop };
  if (beforeRank === 1 && afterRank === 0) return { kind: 'draw-to-loss', drop };
  if (beforeRank === 2 && afterRank === 0) return { kind: 'win-to-loss', drop };
  return null;
}

/** A piece returns to a square it left on a recent move. */
function isBacktrackMove(moves: GameData['moves'], ply: number): boolean {
  const move = moves[ply];
  if (!move || move.captured || move.promotion) return false;
  for (let j = ply - 2; j >= Math.max(0, ply - 8); j -= 2) {
    const prev = moves[j];
    if (!prev || prev.color !== move.color) continue;
    if (prev.from === move.to && prev.to === move.from) return true;
    if (prev.to === move.to && prev.piece === move.piece) return true;
  }
  return false;
}

/** First legal plain move from the stored engine answer, with its SAN. */
function bestAnswer(analysis: GameAnalysis, fen: string, ply: number): { uci: string; san: string } | null {
  const candidates = [analysis.bestMoves?.[ply], ...(analysis.topMoves?.[ply] ?? [])];
  for (const uci of candidates) {
    if (typeof uci !== 'string' || !PLAIN_UCI.test(uci)) continue;
    try {
      const chess = new Chess(fen);
      const move = chess.move(uciToMove(uci));
      if (move) return { uci: moveToUci(move), san: move.san };
    } catch {
      /* try the next stored engine move */
    }
  }
  return null;
}

/**
 * Take only the legal plain-move prefix of a list of UCI moves starting at `fen`.
 * The list must come from an engine analysis of that exact position, not from
 * stored moves for later positions in the original game.
 */
function verifiedLinePrefix(
  fen: string,
  ucis: string[],
  maxPlies = MAX_BREAKTHROUGH_LINE_PLIES,
): { ucis: string[]; sans: string[] } | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  const outUcis: string[] = [];
  const outSans: string[] = [];
  for (const raw of ucis) {
    if (outUcis.length >= maxPlies) break;
    if (typeof raw !== 'string' || !PLAIN_UCI.test(raw)) break;
    try {
      const probe = new Chess(chess.fen());
      const move = probe.move(uciToMove(raw));
      if (!move || move.promotion) break;
      chess = probe;
      outUcis.push(moveToUci(move));
      outSans.push(move.san);
    } catch {
      break;
    }
    if (chess.isGameOver()) break;
  }
  return outUcis.length ? { ucis: outUcis, sans: outSans } : null;
}

export type BreakthroughLineEvaluator = (fen: string) => Promise<string[]>;

/**
 * Verify and extend every puzzle line with engine output computed from the puzzle
 * position itself. Only the legal prefix is kept. When the engine fails or returns
 * no legal move, the puzzle keeps its single verified move from the stored analysis
 * of the puzzle position. Later stored game moves are never used.
 */
export async function verifyBreakthroughLines(
  puzzles: TrainerPuzzle[],
  evaluateLine: BreakthroughLineEvaluator,
  maxPlies = MAX_BREAKTHROUGH_LINE_PLIES,
): Promise<TrainerPuzzle[]> {
  return Promise.all(
    puzzles.map(async (puzzle) => {
      try {
        const pv = await evaluateLine(puzzle.fen);
        const line = verifiedLinePrefix(puzzle.fen, Array.isArray(pv) ? pv : [], maxPlies);
        if (!line) return puzzle;
        return { ...puzzle, solution: line.ucis, san: line.sans };
      } catch {
        return puzzle;
      }
    }),
  );
}

function thinkTimeFor(
  ply: number,
  clocks: (number | null)[],
  initial: number | null,
  increment: number,
): number | null {
  const after = clocks[ply];
  if (typeof after !== 'number' || !Number.isFinite(after)) return null;
  const before = ply >= 2 ? clocks[ply - 2] : initial;
  if (typeof before !== 'number' || !Number.isFinite(before)) return null;
  const spent = before + increment - after;
  if (!Number.isFinite(spent) || spent < 0 || spent > 6 * 3600) return null;
  return spent;
}

function collectGameData(game: StoredGame, allThinkTimes: number[]): GameData | null {
  const analysis = game.analysis;
  if (!analysis) return null;
  let replay: ReturnType<typeof replayMoves>;
  try {
    replay = replayMoves(game.moves, game.startFen);
  } catch {
    return null;
  }
  const assessments = [...(analysis.assessments?.[game.playerColor] ?? [])].sort((a, b) => a.ply - b.ply);
  if (!assessments.length) return null;

  const tc = parseTimeControl(game.timeControl);
  const clocks = game.clocks ?? [];
  const initialClock = game.initialClock ?? tc.initial;
  const increment = game.increment ?? tc.increment;

  const firstSeen = new Map<string, number>();
  for (let i = 0; i < replay.positions.length; i++) {
    const key = normalizeFenKey(replay.positions[i]);
    if (!firstSeen.has(key)) firstSeen.set(key, i);
  }
  for (const a of assessments) {
    if (a.ply < 0 || a.ply >= replay.moves.length) continue;
    const think = thinkTimeFor(a.ply, clocks, initialClock, increment);
    if (think !== null) allThinkTimes.push(think);
  }
  return {
    game,
    positions: replay.positions,
    moves: replay.moves,
    assessments,
    clocks,
    initialClock,
    increment,
    firstSeen,
  };
}

const PATTERN_THEME: Record<string, string> = {
  [LOW_QUALITY]: 'lowQuality',
  [LONG_THINK]: 'longThink',
  [BACKTRACKING]: 'backtracking',
  'Win to draw': 'winToDraw',
  'Draw to loss': 'drawToLoss',
  'Win to loss': 'winToLoss',
  'Declining evaluation': 'declining',
};

const KIND_LABEL: Record<SlippageKind, string> = {
  'win-to-draw': 'Win to draw',
  'draw-to-loss': 'Draw to loss',
  'win-to-loss': 'Win to loss',
  declining: 'Declining evaluation',
};

function countText(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function explainStalemate(group: StalemateGroup, visit: Visit): string {
  const games = Math.max(1, group.games.size);
  const visits = Math.max(1, group.visits);
  const details: string[] = [];
  if (visit.lowQuality) {
    details.push(
      `Your move ${visit.assessment.san} lost ${(Math.min(visit.assessment.cpl, 1000) / 100).toFixed(2)} pawns.`,
    );
  }
  if (visit.longThink && visit.thinkTime !== null) {
    details.push(`You spent ${Math.round(visit.thinkTime)} seconds thinking here.`);
  }
  if (visit.backtrack) details.push('You moved a piece back or repeated the position.');
  const patternText = details.length ? ` ${details.join(' ')}` : '';
  return `This board state appeared ${countText(visits, 'time')} across ${countText(games, 'analyzed game')}, and you struggled here ${countText(group.occurrences, 'time')}.${patternText} Finding the best move here helps you make progress when this position returns.`;
}

function explainSlippage(group: SlippageGroup, event: SlippageEvent): string {
  const a = event.visit.assessment;
  const before = formatEval(a.evalBefore);
  const after = formatEval(a.evalAfter);
  let transition: string;
  if (event.kind === 'win-to-draw') {
    transition = `You were winning (${before}) before ${a.san}, and after it the game was level (${after}).`;
  } else if (event.kind === 'draw-to-loss') {
    transition = `You were level (${before}) before ${a.san}, and after it you were losing (${after}).`;
  } else if (event.kind === 'win-to-loss') {
    transition = `You were winning (${before}) before ${a.san}, and after it you were losing (${after}).`;
  } else {
    transition = `Your evaluation fell for ${countText(event.sequenceLength, 'consecutive move')}, starting with ${a.san} (${before} to ${after}).`;
  }
  const games = Math.max(1, group.games.size);
  const visits = Math.max(1, group.visits);
  return `${transition} This position appeared ${countText(visits, 'time')} across ${countText(games, 'analyzed game')}, and you slipped here ${countText(group.occurrences, 'time')}. This is a critical moment: finding the best move keeps your advantage or avoids the loss.`;
}

function fillGroupStats<T extends { key: string; visits: number; games: Set<string> }>(
  groups: Iterable<T>,
  positionVisits: Map<string, { visits: number; games: Set<string> }>,
): void {
  for (const group of groups) {
    const pv = positionVisits.get(group.key);
    group.visits = pv?.visits ?? 0;
    group.games = pv?.games ?? new Set();
  }
}

function buildPuzzle(
  account: PlayerAccount,
  kind: 'stalemate' | 'slippage',
  group: StalemateGroup | SlippageGroup,
): TrainerPuzzle | null {
  let visit: Visit;
  let explanation: string;
  let severity: number;
  if (kind === 'stalemate') {
    const stalemate = group as StalemateGroup;
    if (!stalemate.representative) return null;
    visit = stalemate.representative;
    explanation = explainStalemate(stalemate, visit);
    severity = Math.min(stalemate.maxCpl, 1000) / 100;
  } else {
    const slippage = group as SlippageGroup;
    const event = slippage.representative;
    if (!event) return null;
    visit = event.visit;
    explanation = explainSlippage(slippage, event);
    severity = slippage.maxDrop / 100;
  }

  const a = visit.assessment;
  const game = visit.game;
  const patterns = [...group.patterns];
  const info: BreakthroughInfo = {
    kind,
    patterns,
    explanation,
    accountName: account.displayName,
    opponent: game.opponent || 'Unknown',
    moveLabel: moveLabel(a.ply, a.san),
    playedSan: a.san,
    cpl: a.cpl,
    evalBefore: a.evalBefore,
    evalAfter: a.evalAfter,
    frequency: group.occurrences,
    severity,
  };
  const themes = ['breakthrough', kind];
  for (const pattern of patterns) {
    const theme = PATTERN_THEME[pattern];
    if (theme) themes.push(theme);
  }
  return {
    id: `breakthrough:${kind}:${account.id}:${hashString(group.key)}`,
    tier: null,
    rating: game.playerRating ?? null,
    fen: visit.fen,
    solution: [visit.best.uci],
    san: [visit.best.san],
    themes,
    source: 'breakthrough',
    sourceUrl: game.url ?? null,
    pgnUrl: null,
    side: game.playerColor,
    breakthrough: info,
  };
}

/**
 * Analyze one player's imported games and turn recurring stuck positions
 * ("stalemate positions") and evaluation slippage points into puzzle positions.
 * Only games with stored Stockfish analysis can become puzzles. Games are
 * filtered with the same GameFilter as the rest of Player Insights.
 */
export function analyzeBreakthroughPositions(
  account: PlayerAccount,
  filter: GameFilter = EMPTY_FILTER,
  limit = MAX_BREAKTHROUGH_PUZZLES,
): BreakthroughAnalysis {
  const allThinkTimes: number[] = [];
  const gameData: GameData[] = [];
  for (const game of filterGames(account.games, filter)) {
    const data = collectGameData(game, allThinkTimes);
    if (data) gameData.push(data);
  }
  const analyzedGames = gameData.length;
  const maxPuzzles = Math.max(0, Math.floor(limit));
  if (!analyzedGames || !maxPuzzles) return { analyzedGames, puzzles: [] };

  const thinkMedian = median(allThinkTimes);
  const longThinkThreshold =
    allThinkTimes.length >= 4
      ? Math.max(LONG_THINK_MIN_SECONDS, thinkMedian * LONG_THINK_MEDIAN_FACTOR)
      : LONG_THINK_MIN_SECONDS;

  const positionVisits = new Map<string, { visits: number; games: Set<string> }>();
  const visits: Visit[] = [];
  const slippageEvents: SlippageEvent[] = [];

  for (const data of gameData) {
    const { game, positions, moves, assessments, clocks, initialClock, increment, firstSeen } = data;
    const analysis = game.analysis!;
    let streakStart: Visit | null = null;
    let streakLength = 0;
    let streakDrop = 0;
    const flushStreak = () => {
      // A direct slip already records this visit. Do not count it again as the
      // start of a declining sequence.
      if (
        streakStart &&
        !streakStart.direct &&
        streakLength >= DECLINE_SEQUENCE_MIN_MOVES &&
        streakDrop >= DECLINE_SEQUENCE_MIN_DROP
      ) {
        slippageEvents.push({ visit: streakStart, kind: 'declining', drop: streakDrop, sequenceLength: streakLength });
      }
      streakStart = null;
      streakLength = 0;
      streakDrop = 0;
    };

    for (const a of assessments) {
      if (a.ply < 0 || !positions[a.ply] || !positions[a.ply + 1]) {
        flushStreak();
        continue;
      }
      const fen = positions[a.ply];
      const key = normalizeFenKey(fen);
      let pv = positionVisits.get(key);
      if (!pv) {
        pv = { visits: 0, games: new Set() };
        positionVisits.set(key, pv);
      }
      pv.visits++;
      pv.games.add(game.recordId);

      let visit: Visit | null = null;
      if (a.cpl >= 30) {
        const best = bestAnswer(analysis, fen, a.ply);
        if (best && best.san !== a.san) {
          const thinkTime = thinkTimeFor(a.ply, clocks, initialClock, increment);
          const longThink = thinkTime !== null && thinkTime >= longThinkThreshold;
          const lowQuality = a.cpl >= STRUGGLE_CPL_THRESHOLD || a.cls === 'mistake' || a.cls === 'blunder';
          const afterKey = normalizeFenKey(positions[a.ply + 1]);
          const first = firstSeen.get(afterKey);
          const backtrack = Boolean(isBacktrackMove(moves, a.ply) || (first !== undefined && first < a.ply));
          const patterns: string[] = [];
          if (lowQuality) patterns.push(LOW_QUALITY);
          if (longThink) patterns.push(LONG_THINK);
          if (backtrack) patterns.push(BACKTRACKING);
          const direct = classifySlippage(a);
          visit = {
            game,
            assessment: a,
            fen,
            best,
            positionKey: key,
            thinkTime,
            longThink,
            lowQuality,
            backtrack,
            patterns,
            direct: direct?.kind ?? null,
          };
          visits.push(visit);
          if (direct) slippageEvents.push({ visit, kind: direct.kind, drop: direct.drop, sequenceLength: 1 });

          if (a.evalAfter < a.evalBefore) {
            if (!streakLength) streakStart = visit;
            streakLength++;
            streakDrop += Math.min(Math.max(0, a.evalBefore - a.evalAfter), 1000);
          } else {
            flushStreak();
          }
          continue;
        }
      }
      flushStreak();
    }
    flushStreak();
  }

  const stalemateMap = new Map<string, StalemateGroup>();
  for (const visit of visits) {
    if (!visit.patterns.length) continue;
    let group = stalemateMap.get(visit.positionKey);
    if (!group) {
      group = {
        key: visit.positionKey,
        occurrences: 0,
        visits: 0,
        games: new Set(),
        patterns: new Set(),
        maxCpl: 0,
        bestScore: -Infinity,
        representative: null,
      };
      stalemateMap.set(visit.positionKey, group);
    }
    group.occurrences++;
    group.maxCpl = Math.max(group.maxCpl, visit.assessment.cpl);
    for (const pattern of visit.patterns) group.patterns.add(pattern);
    const visitSeverity =
      visit.assessment.cpl / 100 +
      (visit.longThink ? 0.5 : 0) +
      (visit.backtrack ? 0.3 : 0) +
      (visit.assessment.cls === 'blunder' ? 0.5 : 0);
    if (visitSeverity > group.bestScore) {
      group.bestScore = visitSeverity;
      group.representative = visit;
    }
  }

  const slippageMap = new Map<string, SlippageGroup>();
  for (const event of slippageEvents) {
    const visit = event.visit;
    let group = slippageMap.get(visit.positionKey);
    if (!group) {
      group = {
        key: visit.positionKey,
        occurrences: 0,
        visits: 0,
        games: new Set(),
        patterns: new Set(),
        maxDrop: 0,
        hasWinToLoss: false,
        bestScore: -Infinity,
        representative: null,
      };
      slippageMap.set(visit.positionKey, group);
    }
    group.occurrences++;
    group.maxDrop = Math.max(group.maxDrop, event.drop);
    if (event.kind === 'win-to-loss') group.hasWinToLoss = true;
    group.patterns.add(KIND_LABEL[event.kind]);
    const kindBonus = event.kind === 'win-to-loss' ? 1.0 : event.kind === 'declining' ? 0.4 : 0.8;
    const eventSeverity = Math.min(event.drop, 1500) / 100 + kindBonus;
    if (eventSeverity > group.bestScore) {
      group.bestScore = eventSeverity;
      group.representative = event;
    }
  }

  fillGroupStats(stalemateMap.values(), positionVisits);
  fillGroupStats(slippageMap.values(), positionVisits);

  const candidates: Candidate[] = [];
  for (const group of stalemateMap.values()) {
    // A position that also caused a clear win→draw or draw→loss transition is
    // presented as a slippage point, which is the more precise lesson.
    if (slippageMap.has(group.key)) continue;
    // A recurring position (visited at least twice) or one position with several
    // struggle signals (low quality, long think, backtracking) qualifies.
    if (!group.representative || (group.visits < 2 && group.patterns.size < 2)) continue;
    const score =
      group.occurrences * 14 +
      group.visits * 6 +
      group.patterns.size * 8 +
      Math.min(group.maxCpl, 1000) / 50 +
      group.games.size * 3;
    candidates.push({ kind: 'stalemate', score, group });
  }
  for (const group of slippageMap.values()) {
    if (!group.representative) continue;
    const score =
      group.occurrences * 14 +
      group.visits * 6 +
      group.maxDrop / 25 +
      group.games.size * 3 +
      (group.hasWinToLoss ? 10 : 0);
    candidates.push({ kind: 'slippage', score, group });
  }
  candidates.sort((a, b) => b.score - a.score || a.group.key.localeCompare(b.group.key));

  const puzzles: TrainerPuzzle[] = [];
  for (const candidate of candidates) {
    if (puzzles.length >= maxPuzzles) break;
    const puzzle = buildPuzzle(account, candidate.kind, candidate.group);
    if (puzzle) puzzles.push(puzzle);
  }
  return { analyzedGames, puzzles };
}
