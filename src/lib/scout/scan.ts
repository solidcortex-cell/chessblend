import { Chess } from 'chess.js';
import type { Color, GameFilter, PlayerAccount, StoredGame, TimeClass } from '../../types';
import { summarizeGameElo } from '../analysis';
import { type ReplayResult } from '../chess';
import { isGambitName, openingFamily, openingVariation } from '../openings';
import { filterGames } from '../blend';
import { average, createScanResult, pct, scanGame, type ScanResult } from './gameScan';
import { computeClockStats, computeStreakStats } from './clocks';
import { scanAnalyzedGames } from './engineStats';
import { buildInsights } from './insights';
import { buildPsychology } from './psychology';
import { buildRivals } from './rivals';
import { buildStyle, buildTendencies } from './style';
import { buildTactics } from './tactics';
import type { CounterRow, EndgameStats, OpeningRow, ScoutData, ScoutSample, ScoutScanProgress, TrapRow } from './types';

/**
 * Run the Scout scan step by step. Each yielded value reports progress so the
 * Insights page can paint a progress bar and stay responsive; the generator
 * returns the finished ScoutData. buildScoutData drains it in one call.
 */
export function* scanScoutData(account: PlayerAccount, filter: GameFilter): Generator<ScoutScanProgress, ScoutData, void> {
  const allGames = account.games;
  const games = filterGames(allGames, filter);
  const tcCounts: Record<TimeClass, number> = { bullet: 0, blitz: 0, rapid: 0, classical: 0, correspondence: 0, other: 0 };
  const sampleWdl = { win: 0, draw: 0, loss: 0 };
  let whiteGames = 0;
  let blackGames = 0;
  let firstDate: number | null = null;
  let lastDate: number | null = null;
  for (const g of games) {
    sampleWdl[g.result]++;
    tcCounts[g.timeClass]++;
    if (g.playerColor === 'w') whiteGames++;
    else blackGames++;
    if (g.date) {
      if (firstDate === null || g.date < firstDate) firstDate = g.date;
      if (lastDate === null || g.date > lastDate) lastDate = g.date;
    }
  }
  const totalGames = games.length;
  yield { progress: 2, stage: 'Filtering games' };

  /* ---------------- openings and position book (raw counts) ---------------- */
  const famMap = new Map<string, OpeningRow>();
  const varMap = new Map<string, OpeningRow>();
  const positionMap = new Map<string, Map<string, number>>();
  const rivalMap = new Map<string, { opponent: string; games: StoredGame[] }>();
  const trapMap = new Map<string, TrapRow>();
  let analyzedGames = 0;
  let analyzedMoves = 0;

  const addOpeningRow = (map: Map<string, OpeningRow>, key: string, game: StoredGame, eco: string, name: string, family: string, variation: string) => {
    if (!map.has(key)) {
      map.set(key, {
        key,
        eco,
        name,
        family,
        variation,
        color: game.playerColor,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        scorePct: 0,
        winPct: 0,
        isGambit: isGambitName(name),
        gameRecordIds: [],
      });
    }
    const row = map.get(key)!;
    row.games++;
    if (game.result === 'win') row.wins++;
    else if (game.result === 'draw') row.draws++;
    else row.losses++;
    row.gameRecordIds.push(game.recordId);
    if (!row.eco && eco) row.eco = eco;
  };

  yield { progress: 5, stage: 'Scanning games' };
  let openingsScanned = 0;
  for (const game of games) {
    const openingName = game.opening || 'Unclassified';
    const family = openingFamily(openingName);
    const variation = openingVariation(openingName);
    const eco = game.eco || '';
    addOpeningRow(famMap, `${game.playerColor}|${family}`, game, eco, family, family, family);
    addOpeningRow(varMap, `${game.playerColor}|${openingName}`, game, eco, openingName, family, variation);

    // Opponent key for Rivals.
    const oppKey = (game.opponent || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (oppKey && !['anonymous', 'unknown', 'unknown player'].includes(oppKey)) {
      if (!rivalMap.has(oppKey)) rivalMap.set(oppKey, { opponent: game.opponent.trim(), games: [] });
      rivalMap.get(oppKey)!.games.push(game);
    }

    // Position top-move counts and think-time related work.
    let replay: ReplayResult | null = null;
    try {
      replay = replayMovesForScout(game);
    } catch {
      replay = null;
    }
    if (replay) {
      for (let i = 0; i < replay.ucis.length; i++) {
        if ((i % 2 === 0 ? 'w' : 'b') !== game.playerColor) continue;
        const key = fenKey(replay.positions[i]);
        if (!positionMap.has(key)) positionMap.set(key, new Map());
        const counts = positionMap.get(key)!;
        counts.set(replay.ucis[i], (counts.get(replay.ucis[i]) ?? 0) + 1);
      }
    }

    // Engine-verified opening traps: opponent blundered inside the first 16 plies,
    // and the player did not lose the game.
    if (game.analysis) {
      analyzedGames++;
      analyzedMoves += game.analysis.summary[game.playerColor]?.moves ?? 0;
      const opponent: Color = game.playerColor === 'w' ? 'b' : 'w';
      const opponentMoves = game.analysis.assessments[opponent] ?? [];
      const openingBlunders = opponentMoves.filter((a) => a.ply < 16 && a.cls === 'blunder');
      if (openingBlunders.length && game.result !== 'loss') {
        const key = `${eco}|${openingName}`;
        if (!trapMap.has(key)) {
          trapMap.set(key, {
            name: openingName,
            eco,
            games: 0,
            wins: 0,
            draws: 0,
            scorePct: 0,
            blunders: 0,
            gameRecordIds: [],
          });
        }
        const row = trapMap.get(key)!;
        row.games++;
        if (game.result === 'win') row.wins++;
        else row.draws++;
        row.blunders += openingBlunders.length;
        if (!row.gameRecordIds.includes(game.recordId)) row.gameRecordIds.push(game.recordId);
      }
    }
    openingsScanned++;
    yield { progress: Math.round(5 + (openingsScanned / Math.max(1, totalGames)) * 27), stage: 'Scanning games' };
  }

  const finalizeRows = (map: Map<string, OpeningRow>): OpeningRow[] =>
    [...map.values()]
      .map((row) => ({
        ...row,
        scorePct: ((row.wins + 0.5 * row.draws) / Math.max(1, row.games)) * 100,
        winPct: (row.wins / Math.max(1, row.games)) * 100,
      }))
      .sort((a, b) => b.games - a.games || b.scorePct - a.scorePct);

  const variations = finalizeRows(varMap);
  const families = finalizeRows(famMap);
  const whiteVariations = variations.filter((r) => r.color === 'w');
  const blackVariations = variations.filter((r) => r.color === 'b');
  const gambits = variations.filter((r) => r.isGambit);
  const traps = [...trapMap.values()]
    .map((t) => ({ ...t, scorePct: ((t.wins + 0.5 * t.draws) / Math.max(1, t.games)) * 100 }))
    .sort((a, b) => b.games - a.games || b.wins - a.wins);

  // Counters: opponent's first reply inside each opening family where the
  // player has at least three games and scores worst.
  const counterMap = new Map<string, CounterRow>();
  for (const game of games) {
    if (game.moves.length < 2) continue;
    const family = openingFamily(game.opening || 'Unclassified');
    const reply = game.playerColor === 'w' ? game.moves[1] : game.moves[0];
    const key = `${game.playerColor}|${family}|${reply}`;
    if (!counterMap.has(key)) {
      counterMap.set(key, {
        color: game.playerColor,
        family,
        reply,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        scorePct: 0,
        gameRecordIds: [],
      });
    }
    const row = counterMap.get(key)!;
    row.games++;
    if (game.result === 'win') row.wins++;
    else if (game.result === 'draw') row.draws++;
    else row.losses++;
    row.gameRecordIds.push(game.recordId);
  }
  const counters = [...counterMap.values()]
    .filter((r) => r.games >= 3)
    .map((r) => ({ ...r, scorePct: ((r.wins + 0.5 * r.draws) / r.games) * 100 }))
    .sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)
    .slice(0, 8);

  /* ---------------- scan every game: patterns and endgames ---------------- */
  const scanTotals: ScanResult = createScanResult();
  const endgame: EndgameStats = {
    games: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    scorePct: null,
    upGames: 0,
    upWins: 0,
    upDraws: 0,
    conversionPct: null,
    downGames: 0,
    downWins: 0,
    downDraws: 0,
    savePct: null,
    equalGames: 0,
    acpl: null,
    analyzedEndgameMoves: 0,
  };
  const castleOutcome = { kingside: 0, queenside: 0, none: 0 };
  let patternGamesScanned = 0;
  for (const game of games) {
    const scan = scanGame(game);
    scanTotals.playerMoves += scan.playerMoves;
    scanTotals.captures += scan.captures;
    scanTotals.checks += scan.checks;
    scanTotals.forks += scan.forks;
    scanTotals.pins += scan.pins;
    scanTotals.skewers += scan.skewers;
    scanTotals.promotions += scan.promotions;
    scanTotals.earlyQueenMoves += scan.earlyQueenMoves;
    scanTotals.advancedPawnMoves += scan.advancedPawnMoves;
    scanTotals.castlesKingside += scan.castlesKingside;
    scanTotals.castlesQueenside += scan.castlesQueenside;
    scanTotals.endgamePlayerMoves += scan.endgamePlayerMoves;
    for (const id of scan.castleGames) scanTotals.castleGames.add(id);
    for (const [k, v] of scan.matingPatterns) scanTotals.matingPatterns.set(k, (scanTotals.matingPatterns.get(k) ?? 0) + v);
    for (const [k, v] of Object.entries(scan.pieceMoveCounts)) scanTotals.pieceMoveCounts[k] = (scanTotals.pieceMoveCounts[k] ?? 0) + v;
    const style = scan.castlesByGame.get(game.recordId);
    if (style === 'k') castleOutcome.kingside++;
    else if (style === 'q') castleOutcome.queenside++;
    else if (scan.playerMoves > 0) castleOutcome.none++;

    if (scan.endgameStart.reached) {
      endgame.games++;
      if (game.result === 'win') endgame.wins++;
      else if (game.result === 'draw') endgame.draws++;
      else endgame.losses++;
      if (scan.endgameStart.up) {
        endgame.upGames++;
        if (game.result === 'win') endgame.upWins++;
        else if (game.result === 'draw') endgame.upDraws++;
      } else if (scan.endgameStart.down) {
        endgame.downGames++;
        if (game.result === 'win') endgame.downWins++;
        else if (game.result === 'draw') endgame.downDraws++;
      } else if (scan.endgameStart.equal) {
        endgame.equalGames++;
      }
    }
    patternGamesScanned++;
    yield { progress: Math.round(32 + (patternGamesScanned / Math.max(1, totalGames)) * 56), stage: 'Scanning games' };
  }
  endgame.scorePct = pct(endgame.wins + 0.5 * endgame.draws, endgame.games);
  endgame.conversionPct = pct(endgame.upWins, endgame.upGames);
  endgame.savePct = pct(endgame.downWins + endgame.downDraws, endgame.downGames);

  /* ---------------- clock usage, time trouble, psychology ---------------- */
  yield { progress: 89, stage: 'Reading clocks' };
  const clockStats = computeClockStats(games, totalGames);
  const streakStats = computeStreakStats(games);
  const { clockedMoves, troubleMoves, gamesWithClocks, timeoutLosses, resignationLosses, losses, timeTroubleRate, timeoutRate, resignationRateOfLosses } = clockStats;
  const { longestStreak, streakRuns3, recoveryN, recoveryRaw } = streakStats;

  /* ---------------- engine-based metrics ---------------- */
  yield { progress: 92, stage: 'Building insights' };
  const engineStats = scanAnalyzedGames(games);
  yield { progress: 96, stage: 'Building insights' };
  const { analyzed, brilliantMoves, sacrificeMoves, missedMates, blunders, mistakes, inaccuracies, classifiedMoves, brilliants, stabilitySd, stabilityMean, tiltSamples, tiltDrop, blunderRate, mistakeRate, inaccuracyRate, bestMoveRate, overallAcpl, overallAccuracy } = engineStats;

  /* ---------------- psychology radar and tiles ---------------- */
  const { radar, tiles } = buildPsychology({
    analyzedCount: analyzed.length,
    stabilityMean,
    stabilitySd,
    tiltDrop,
    tiltSampleCount: tiltSamples.length,
    recoveryRaw,
    recoveryN,
    clockedMoves,
    gamesWithClocks,
    timeTroubleRate,
    timeoutLosses,
    timeoutRate,
    resignationRateOfLosses,
    resignationLosses,
    losses,
    longestStreak,
    streakRuns3,
    totalGames,
  });

  /* ---------------- predictability, repertoire, style ---------------- */
  let topShareWeighted = 0;
  let shareWeight = 0;
  let repeatedPositions = 0;
  for (const counts of positionMap.values()) {
    const total = [...counts.values()].reduce((s, v) => s + v, 0);
    if (total < 2) continue;
    const top = Math.max(...counts.values());
    topShareWeighted += (top / total) * total;
    shareWeight += total;
    repeatedPositions++;
  }
  const predictabilityValue = shareWeight > 0 ? topShareWeighted / shareWeight : null;
  const playerMovesAll = scanTotals.playerMoves;
  const topFamilyRow = families.length ? [...families].sort((a, b) => b.games - a.games || b.games)[0] : null;
  const topFamilyShare = topFamilyRow ? topFamilyRow.games / Math.max(1, totalGames) : null;
  const distinctFamilies = families.filter((r) => r.games >= 2).length;
  const limited = totalGames >= 5 && (topFamilyShare !== null && topFamilyShare >= 0.6 || distinctFamilies <= 3);

  const scorePct = ((sampleWdl.win + 0.5 * sampleWdl.draw) / Math.max(1, totalGames)) * 100;
  const style = buildStyle({ scanTotals, scorePct, totalGames, classifiedMoves, blunderRate, endgame });

  /* ---------------- insights and advice ---------------- */
  const { strengths, weaknesses, advice, recommendations } = buildInsights({
    families,
    endgame,
    classifiedMoves,
    blunderRate,
    blunders,
    mistakes,
    inaccuracies,
    brilliantMoves,
    analyzedCount: analyzed.length,
    recoveryN,
    recoveryRaw,
    clockedMoves,
    troubleMoves,
    timeTroubleRate,
    timeoutLosses,
    totalGames,
    longestStreak,
    streakRuns3,
    missedMates,
    predictabilityValue,
    repeatedPositions,
    shareWeight,
    limited,
    topFamilyRow,
    topFamilyShare,
    counters,
    gambits,
  });

  /* ---------------- tendencies and endgame engine metrics ---------------- */
  const tendencies = buildTendencies({ scanTotals, castleOutcome, playerMovesAll });

  // Endgame ACPL from analyzed games: player moves after ply 40 are a stable
  // approximate endgame slice; this is separate from the endgame-entry stats.
  const endgameCpls: number[] = [];
  for (const game of games) {
    const list = game.analysis?.assessments[game.playerColor];
    if (!list) continue;
    for (const a of list) if (a.ply >= 40) endgameCpls.push(a.cpl);
  }
  endgame.analyzedEndgameMoves = endgameCpls.length;
  endgame.acpl = average(endgameCpls);

  /* ---------------- tactics/engine summary ---------------- */
  const tactics = buildTactics({
    scanTotals,
    playerMovesAll,
    analyzedCount: analyzed.length,
    classifiedMoves,
    blunderRate,
    mistakeRate,
    inaccuracyRate,
    bestMoveRate,
    brilliantMoves,
    brilliants,
    sacrificeMoves,
    missedMates,
    blunders,
    mistakes,
    overallAcpl,
    overallAccuracy,
  });

  /* ---------------- rivals ---------------- */
  const { frequent, toughest, all: allRivals } = buildRivals(rivalMap);


  const sample: ScoutSample = {
    games: totalGames,
    totalAccountGames: allGames.length,
    wins: sampleWdl.win,
    draws: sampleWdl.draw,
    losses: sampleWdl.loss,
    scorePct,
    analyzedGames,
    analyzedMoves,
    whiteGames,
    blackGames,
    firstDate,
    lastDate,
    tcCounts,
    clockedMoves,
    gamesWithClocks,
  };

  yield { progress: 99, stage: 'Finishing report' };
  return {
    sample,
    overview: {
      predictability: { value: predictabilityValue, topShare: predictabilityValue, positions: repeatedPositions, playerMoves: shareWeight },
      repetitiveness: { topFamily: topFamilyRow?.family ?? null, share: topFamilyShare, distinctFamilies, limited },
      style,
      strengths,
      weaknesses,
      advice,
      recommendations,
      tendencies,
    },
    psychology: { radar, tiles },
    openings: { variations: [...whiteVariations, ...blackVariations], families, gambits, traps, counters },
    tactics,
    endgames: endgame,
    rivals: { frequent, toughest, all: allRivals },
  };
}

/** Build the full Scout report in one synchronous call (used by Chess Wrapped and tests). */
export function buildScoutData(account: PlayerAccount, filter: GameFilter): ScoutData {
  const steps = scanScoutData(account, filter);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

function replayMovesForScout(game: StoredGame): ReplayResult {
  // Local import wrapper keeps the module's public imports clean for tests.
  const chess = new Chess(game.startFen || undefined);
  const positions = [chess.fen()];
  const ucis: string[] = [];
  const moves: any[] = [];
  for (const san of game.moves) {
    const m = chess.move(san);
    moves.push(m);
    ucis.push(`${m.from}${m.to}${m.promotion ?? ''}`);
    positions.push(chess.fen());
  }
  return { moves, positions, ucis, finalFen: chess.fen(), startFen: positions[0] };
}

function fenKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function estimateFromFilteredGames(account: PlayerAccount, filter: GameFilter) {
  return summarizeGameElo(filterGames(account.games, filter), filter.color);
}
