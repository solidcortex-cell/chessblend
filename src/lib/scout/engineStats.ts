import type { ColorAnalysis, GameAnalysis, StoredGame } from '../../types';
import { recklessAccuracy } from '../analysis';
import { average } from './gameScan';
import type { BrilliantExample } from './types';

export interface EngineStats {
  analyzed: { game: StoredGame; analysis: GameAnalysis; player: ColorAnalysis }[];
  brilliantMoves: number;
  sacrificeMoves: number;
  missedMates: number;
  blunders: number;
  mistakes: number;
  inaccuracies: number;
  bestMoves: number;
  classifiedMoves: number;
  brilliants: BrilliantExample[];
  stabilitySd: number | null;
  stabilityMean: number | null;
  tiltSamples: { before: number; after: number; drop: number; recordId: string }[];
  tiltDrop: number | null;
  blunderRate: number | null;
  mistakeRate: number | null;
  inaccuracyRate: number | null;
  bestMoveRate: number | null;
  overallAcpl: number;
  overallAccuracy: number;
}

export function scanAnalyzedGames(games: StoredGame[]): EngineStats {
  const analyzed: { game: StoredGame; analysis: GameAnalysis; player: ColorAnalysis }[] = [];
  let brilliantMoves = 0;
  let sacrificeMoves = 0;
  let missedMates = 0;
  let blunders = 0;
  let mistakes = 0;
  let inaccuracies = 0;
  let bestMoves = 0;
  let classifiedMoves = 0;
  let accSum = 0;
  let acplSum = 0;
  let acplN = 0;
  const brilliants: BrilliantExample[] = [];
  let stabilitySd: number | null = null;
  let stabilityMean: number | null = null;
  const tiltSamples: { before: number; after: number; drop: number; recordId: string }[] = [];

  for (const game of games) {
    const analysis = game.analysis;
    const summary = analysis?.summary[game.playerColor];
    if (!analysis || !summary || summary.moves === 0) continue;
    analyzed.push({ game, analysis, player: summary });
    blunders += summary.blunders;
    mistakes += summary.mistakes;
    inaccuracies += summary.inaccuracies;
    bestMoves += summary.bestMoves;
    brilliantMoves += summary.brilliants;
    accSum += summary.accuracy;
    acplSum += summary.acpl;
    acplN++;
    const list = analysis.assessments[game.playerColor] ?? [];
    classifiedMoves += list.length;
    for (const a of list) {
      if (a.sacrifice) sacrificeMoves++;
      if (a.evalBefore >= 9000 && a.evalAfter < 9000 && a.cls !== 'best') missedMates++;
      if (a.cls === 'brilliant') {
        brilliants.push({
          gameRecordId: game.recordId,
          opponent: game.opponent,
          date: game.date,
          opening: game.opening || 'Unclassified',
          color: game.playerColor,
          ply: a.ply,
          san: a.san,
          moveNumber: Math.floor(a.ply / 2) + 1,
          evalAfter: a.evalAfter,
          cpl: a.cpl,
          url: game.url,
        });
      }
    }
    // Tilt under pressure: accuracy after the player's first blunder in a game
    // compared with their accuracy before it.
    const firstBlunderIdx = list.findIndex((a) => a.cls === 'blunder');
    if (firstBlunderIdx >= 2) {
      const beforeAcc = average(list.slice(0, firstBlunderIdx).map((a) => recklessAccuracy(a.evalBefore, a.evalAfter, a.cls === 'best')));
      const afterAcc = average(list.slice(firstBlunderIdx + 1, firstBlunderIdx + 7).map((a) => recklessAccuracy(a.evalBefore, a.evalAfter, a.cls === 'best')));
      if (beforeAcc !== null && afterAcc !== null && list.length - firstBlunderIdx - 1 >= 2) {
        tiltSamples.push({ before: beforeAcc, after: afterAcc, drop: Math.max(0, beforeAcc - afterAcc), recordId: game.recordId });
      }
    }
  }
  const estElos = analyzed.map((x) => x.player.estElo);
  if (estElos.length >= 2) {
    stabilityMean = estElos.reduce((s, v) => s + v, 0) / estElos.length;
    stabilitySd = Math.sqrt(estElos.reduce((s, v) => s + (v - stabilityMean!) ** 2, 0) / estElos.length);
  }
  const tiltDrop = tiltSamples.length ? tiltSamples.reduce((s, v) => s + v.drop, 0) / tiltSamples.length : null;

  const blunderRate = classifiedMoves ? blunders / classifiedMoves : null;
  const mistakeRate = classifiedMoves ? mistakes / classifiedMoves : null;
  const inaccuracyRate = classifiedMoves ? inaccuracies / classifiedMoves : null;
  const bestMoveRate = classifiedMoves ? bestMoves / classifiedMoves : null;
  const overallAcpl = acplN ? acplSum / acplN : 0;
  const overallAccuracy = acplN ? accSum / acplN : 0;
  return {
    analyzed,
    brilliantMoves,
    sacrificeMoves,
    missedMates,
    blunders,
    mistakes,
    inaccuracies,
    bestMoves,
    classifiedMoves,
    brilliants,
    stabilitySd,
    stabilityMean,
    tiltSamples,
    tiltDrop,
    blunderRate,
    mistakeRate,
    inaccuracyRate,
    bestMoveRate,
    overallAcpl,
    overallAccuracy,
  };
}
