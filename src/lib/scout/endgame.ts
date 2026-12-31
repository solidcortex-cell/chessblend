import { Chess } from 'chess.js';
import type { Color, MoveAssessment, StoredGame } from '../../types';
import { formatEval, replayMoves } from '../chess';
import { average, pct } from './gameScan';
import type {
  ConversionExample,
  ConversionFailureKind,
  ConversionSplit,
  EndgameStats,
  EndgameTypeStats,
} from './types';

const WIN_ADVANTAGE_CP = 200;
const CLEAN_HOLD_MOVES = 5;

const TYPE_DEFS = [
  { key: 'rook', label: 'Rook endings' },
  { key: 'pawn', label: 'Pawn endings' },
  { key: 'minor', label: 'Minor-piece endings' },
  { key: 'queen', label: 'Queen endings' },
  { key: 'mixed', label: 'Mixed-piece endings' },
] as const;

type EndgameTypeKey = (typeof TYPE_DEFS)[number]['key'];

const FAILURE_LABELS: Record<string, string> = {
  'time-trouble': 'Time trouble',
  stalemate: 'Stalemate',
  'perpetual-check': 'Perpetual check',
  'rook-technique': 'Rook-ending technique',
  'pawn-race': 'Pawn-ending or pawn-race error',
  'minor-technique': 'Minor-piece technique',
  technique: 'Insufficient technique',
};

function otherColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function labelForPly(ply0: number, san: string): string {
  const moveNumber = Math.floor(ply0 / 2) + 1;
  return ply0 % 2 === 0 ? `${moveNumber}. ${san}` : `${moveNumber}... ${san}`;
}

/** Endgame family at a position, from the pieces left on the board. */
export function classifyEndgameType(fen: string): EndgameTypeKey {
  const placement = fen.split(' ')[0];
  let whiteRooks = 0;
  let blackRooks = 0;
  let queens = 0;
  let minors = 0;
  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (lower === 'q') queens++;
    else if (lower === 'r') {
      if (ch === 'R') whiteRooks++;
      else blackRooks++;
    } else if (lower === 'n' || lower === 'b') minors++;
  }
  if (queens > 0) return 'queen';
  if (whiteRooks > 0 && blackRooks > 0) return 'rook';
  if (whiteRooks + blackRooks === 0 && minors === 0) return 'pawn';
  if (whiteRooks + blackRooks === 0 && minors > 0) return 'minor';
  return 'mixed';
}

/**
 * Player-point-of-view evaluation after each position (0..n plies). Uses the
 * stored per-position evaluations when present, otherwise the per-move
 * assessments. Returns null for positions with no usable value.
 */
function playerEvaluations(game: StoredGame): (number | null)[] {
  const n = game.moves.length;
  const seq: (number | null)[] = Array.from({ length: n + 1 }, () => null);
  const analysis = game.analysis;
  if (!analysis) return seq;
  let positions: string[];
  try {
    positions = replayMoves(game.moves, game.startFen).positions;
  } catch {
    return seq;
  }
  if (analysis.evals && analysis.evals.length >= n + 1) {
    let any = false;
    for (let i = 0; i <= n; i++) {
      const raw = analysis.evals[i];
      if (!Number.isFinite(raw)) continue;
      any = true;
      const turn = positions[i].split(' ')[1] === 'b' ? 'b' : 'w';
      seq[i] = turn === game.playerColor ? raw : -raw;
    }
    if (any) return seq;
  }
  const byPly = new Map<number, { a: MoveAssessment; mover: Color }>();
  for (const color of ['w', 'b'] as const) {
    for (const a of analysis.assessments[color] ?? []) byPly.set(a.ply, { a, mover: color });
  }
  const first = byPly.get(0);
  if (first) seq[0] = first.mover === game.playerColor ? first.a.evalBefore : -first.a.evalBefore;
  for (let ply = 0; ply < n; ply++) {
    const entry = byPly.get(ply);
    if (!entry) continue;
    seq[ply + 1] = entry.mover === game.playerColor ? entry.a.evalAfter : -entry.a.evalAfter;
  }
  return seq;
}

function emptySplit(color: Color): ConversionSplit {
  return {
    color,
    label: color === 'w' ? 'White' : 'Black',
    analyzedGames: 0,
    winAdvGames: 0,
    wins: 0,
    conversionPct: null,
    cleanWins: 0,
    immediateWins: 0,
  };
}

function emptyEndgame(): EndgameStats {
  return {
    games: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    scorePct: null,
    upGames: 0,
    upWins: 0,
    upDraws: 0,
    conversionPct: null,
    cleanWins: 0,
    immediateWins: 0,
    opponentAssistedWins: 0,
    failedConversions: 0,
    analyzedGames: 0,
    byColor: { w: emptySplit('w'), b: emptySplit('b') },
    failures: [],
    types: TYPE_DEFS.map((def) => ({
      key: def.key,
      label: def.label,
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      scorePct: null,
      analyzedGames: 0,
      winAdvGames: 0,
      winAdvWins: 0,
      conversionPct: null,
    })),
    conversionExamples: [],
    downGames: 0,
    downWins: 0,
    downDraws: 0,
    savePct: null,
    acpl: null,
    analyzedEndgameMoves: 0,
  };
}

/**
 * Build endgame statistics. Endgame Conversion Rate = games where the analyzed
 * player reached +2.00 (or a forced mate) and then won / all analyzed games
 * where they reached +2.00. Unanalyzed games are excluded from conversion.
 */
export function buildEndgameStats(games: StoredGame[]): EndgameStats {
  const stats = emptyEndgame();
  const typeMap = new Map<string, EndgameTypeStats>(stats.types.map((t) => [t.key, t]));
  const failureMap = new Map<string, ConversionFailureKind>();
  const endgameCpls: number[] = [];

  for (const game of games) {
    const player = game.playerColor;
    const opponent = otherColor(player);
    const analysis = game.analysis;
    let replay: ReturnType<typeof replayMoves>;
    try {
      replay = replayMoves(game.moves, game.startFen);
    } catch {
      continue;
    }
    const n = replay.moves.length;
    const positions = replay.positions;

    // Average loss on player moves from ply 40 on (move 21).
    const list = analysis?.assessments[player] ?? [];
    if (list.length) {
      for (const a of list) if (a.ply >= 40) endgameCpls.push(a.cpl);
    }

    // First material endgame position (after move 12).
    let endgamePos = -1;
    for (let p = 0; p <= n; p++) {
      if (p === 0 && !game.startFen) continue;
      if (p < 24) continue;
      let nonPawn = 0;
      for (const ch of positions[p].split(' ')[0]) {
        const lower = ch.toLowerCase();
        if (lower === 'n' || lower === 'b') nonPawn += 3;
        else if (lower === 'r') nonPawn += 5;
        else if (lower === 'q') nonPawn += 9;
      }
      if (nonPawn <= 13) {
        endgamePos = p;
        break;
      }
    }
    let endgameType: EndgameTypeKey | null = null;
    if (endgamePos >= 0) {
      endgameType = classifyEndgameType(positions[endgamePos]);
      stats.games++;
      if (game.result === 'win') stats.wins++;
      else if (game.result === 'draw') stats.draws++;
      else stats.losses++;
      const typeRow = typeMap.get(endgameType)!;
      typeRow.games++;
      if (game.result === 'win') typeRow.wins++;
      else if (game.result === 'draw') typeRow.draws++;
      else typeRow.losses++;

      // Material balance at endgame entry for the old fair/save stats.
      let whiteBalance = 0;
      for (const ch of positions[endgamePos].split(' ')[0]) {
        const lower = ch.toLowerCase();
        const value = lower === 'p' ? 1 : lower === 'n' || lower === 'b' ? 3 : lower === 'r' ? 5 : lower === 'q' ? 9 : 0;
        whiteBalance += ch === lower ? -value : value;
      }
      const balance = player === 'w' ? whiteBalance : -whiteBalance;
      if (balance <= -2) {
        stats.downGames++;
        if (game.result === 'win') stats.downWins++;
        else if (game.result === 'draw') stats.downDraws++;
      }
    }

    // Conversion needs engine evaluations, so unanalyzed games are excluded.
    const seq = playerEvaluations(game);
    if (!seq.some((v) => v !== null)) continue;
    const split = stats.byColor[player];
    stats.analyzedGames++;
    split.analyzedGames++;
    if (endgameType) typeMap.get(endgameType)!.analyzedGames++;

    const advPos = seq.findIndex((v) => v !== null && v >= WIN_ADVANTAGE_CP);
    if (advPos < 0) continue;

    stats.upGames++;
    split.winAdvGames++;
    if (endgameType) typeMap.get(endgameType)!.winAdvGames++;
    const evalAtReach = seq[advPos] as number;
    const reachedSan = advPos > 0 ? replay.moves[advPos - 1]?.san ?? '' : '';
    const reachedLabel = advPos > 0 ? labelForPly(advPos - 1, reachedSan) : 'Starting position';
    const reachedPly = advPos;

    if (game.result !== 'win') {
      stats.failedConversions++;
      if (game.result === 'draw') stats.upDraws++;
      const initial = game.initialClock ?? 0;
      let timeTrouble = game.termination === 'timeout' && game.result === 'loss';
      if (!timeTrouble && initial > 0 && game.clocks) {
        for (let j = advPos; j < n; j++) {
          if (replay.moves[j].color !== player) continue;
          const remaining = game.clocks[j];
          if (remaining !== null && remaining !== undefined && remaining < 0.2 * initial) {
            timeTrouble = true;
            break;
          }
        }
      }
      let stalemate = false;
      let perpetual = false;
      try {
        const finalChess = new Chess(replay.finalFen);
        stalemate = game.result === 'draw' && finalChess.isStalemate();
      } catch {
        stalemate = false;
      }
      if (game.result === 'draw') {
        const lastMoves = replay.moves.slice(-8);
        const checks = lastMoves.filter((m) => m.color === opponent && (m.san.includes('+') || m.san.includes('#'))).length;
        perpetual = checks >= 3;
      }
      let key = 'technique';
      if (timeTrouble) key = 'time-trouble';
      else if (stalemate) key = 'stalemate';
      else if (perpetual) key = 'perpetual-check';
      else if (endgameType === 'rook' || classifyEndgameType(replay.finalFen) === 'rook') key = 'rook-technique';
      else if (endgameType === 'pawn' || classifyEndgameType(replay.finalFen) === 'pawn') key = 'pawn-race';
      else if (endgameType === 'minor') key = 'minor-technique';
      const label = FAILURE_LABELS[key] ?? 'Insufficient technique';
      const failure = failureMap.get(key) ?? { key, label, count: 0, examples: [] };
      failure.count++;
      const note = `Failed to win after reaching ${formatEval(evalAtReach)} at ${reachedLabel}; result: ${game.result}. Failure type: ${label}.`;
      const example: ConversionExample = {
        gameRecordId: game.recordId,
        opponent: game.opponent || 'Unknown opponent',
        date: game.date,
        color: player,
        opening: game.opening || 'Unclassified opening',
        result: game.result,
        reachedLabel,
        reachedPly,
        evalAtReach,
        note,
      };
      if (failure.examples.length < 2) failure.examples.push(example);
      failureMap.set(key, failure);
      if (stats.conversionExamples.length < 16) stats.conversionExamples.push(example);
      continue;
    }

    // Win after reaching a winning advantage.
    stats.upWins++;
    split.wins++;
    if (endgameType) typeMap.get(endgameType)!.winAdvWins++;

    // Clean conversion: the player made at least five further moves and kept
    // at least +2.00 after each of those moves.
    const playerMoveIndexes: number[] = [];
    for (let j = advPos; j < n; j++) if (replay.moves[j].color === player) playerMoveIndexes.push(j);
    const firstFive = playerMoveIndexes.slice(0, CLEAN_HOLD_MOVES);
    const clean =
      firstFive.length >= CLEAN_HOLD_MOVES &&
      firstFive.every((j) => {
        const v = seq[j + 1];
        return v !== null && v >= WIN_ADVANTAGE_CP;
      });
    if (clean) {
      stats.cleanWins++;
      split.cleanWins++;
    } else {
      stats.immediateWins++;
      split.immediateWins++;
    }

    // Did the opponent blunder or make a mistake right after the advantage was reached?
    let opponentAssisted = false;
    if (advPos < n && replay.moves[advPos].color === opponent) {
      const oppA = (analysis?.assessments[opponent] ?? []).find((a) => a.ply === advPos);
      const nextEval = seq[advPos + 1];
      if ((oppA && oppA.cpl >= 100) || (nextEval !== null && nextEval >= WIN_ADVANTAGE_CP + 200)) {
        opponentAssisted = true;
        stats.opponentAssistedWins++;
      }
    }

    const note = `Won after reaching ${formatEval(evalAtReach)} at ${reachedLabel}. ${
      clean
        ? `Clean conversion: held at least +2.00 for ${CLEAN_HOLD_MOVES} player moves before the win.`
        : `Short conversion: fewer than ${CLEAN_HOLD_MOVES} player moves at +2.00 before the win.`
    }${opponentAssisted ? ' The opponent made a mistake or blunder right after the advantage was reached.' : ''}`;
    if (stats.conversionExamples.length < 16) {
      stats.conversionExamples.push({
        gameRecordId: game.recordId,
        opponent: game.opponent || 'Unknown opponent',
        date: game.date,
        color: player,
        opening: game.opening || 'Unclassified opening',
        result: game.result,
        reachedLabel,
        reachedPly,
        evalAtReach,
        note,
      });
    }
  }

  stats.scorePct = pct(stats.wins + 0.5 * stats.draws, stats.games);
  stats.conversionPct = pct(stats.upWins, stats.upGames);
  stats.savePct = pct(stats.downWins + stats.downDraws, stats.downGames);
  stats.byColor.w.conversionPct = pct(stats.byColor.w.wins, stats.byColor.w.winAdvGames);
  stats.byColor.b.conversionPct = pct(stats.byColor.b.wins, stats.byColor.b.winAdvGames);
  stats.types = [...typeMap.values()]
    .map((row) => ({
      ...row,
      scorePct: pct(row.wins + 0.5 * row.draws, row.games),
      conversionPct: pct(row.winAdvWins, row.winAdvGames),
    }))
    .sort((a, b) => b.games - a.games || b.analyzedGames - a.analyzedGames);
  stats.failures = [...failureMap.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  stats.analyzedEndgameMoves = endgameCpls.length;
  stats.acpl = average(endgameCpls);
  return stats;
}

