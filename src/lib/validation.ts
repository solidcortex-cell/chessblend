import { Chess } from 'chess.js';
import type { BlendBook, WeightedGame } from './blend';
import { buildBlendData, buildBook, lookupBook } from './blend';
import { blendCandidates, effectiveMaiaElo } from './bot';
import type { MaiaClient } from './engine';
import { hashString, replayUcis, uciToMove } from './chess';

export interface ValidationProgress {
  done: number;
  total: number;
  detail: string;
}

export interface ValidationResult {
  positions: number;
  holdoutGames: number;
  trainingGames: number;
  bookCoverage: number;
  maiaTop1: number;
  maiaTop3: number;
  maiaLogLoss: number;
  blendTop1: number;
  blendTop3: number;
  blendLogLoss: number;
  maiaElo: number;
  baseElo: number;
  usedBaselineElo: boolean;
  note: string;
}

interface CandidatePosition {
  gameLabel: string;
  fen: string;
  startFen?: string;
  historyUcis: string[];
  legalUcis: string[];
  actualUci: string;
  san: string;
  sortKey: string;
}

function logLoss(p: number): number {
  return -Math.log(Math.max(p, 1e-9));
}

function pickMetrics(probabilities: Record<string, number>, actual: string): { top1: number; top3: number; loss: number } {
  const sorted = Object.entries(probabilities).sort((a, b) => b[1] - a[1]);
  const rank = sorted.findIndex(([uci]) => uci === actual);
  return {
    top1: rank === 0 ? 1 : 0,
    top3: rank >= 0 && rank < 3 ? 1 : 0,
    loss: logLoss(probabilities[actual] ?? 0),
  };
}

/**
 * Held-out move-prediction test, run with the real Maia-3 worker.
 *
 * Split: 20% of the selected games (deterministic hash order) are held out.
 * The history book is built only from the other 80%. For each sampled player
 * move, both raw Maia-3 and the book+Maia blend are scored top-1, top-3 and
 * log loss. Stockfish quality filtering is intentionally omitted so the test
 * measures move prediction, not search strength.
 */
export async function runHeldOutValidation(options: {
  weightedGames: WeightedGame[];
  maia: MaiaClient;
  baseElo: number | null;
  difficulty?: -600 | -400 | -200 | 0 | 200 | 400 | 600;
  maxPositions?: number;
  signal?: AbortSignal;
  onProgress?: (progress: ValidationProgress) => void;
}): Promise<ValidationResult> {
  const { weightedGames, maia } = options;
  const maxPositions = Math.max(1, Math.min(100, options.maxPositions ?? 24));
  const usable = weightedGames.filter((w) => w.weight > 0 && w.game.moves.length >= 6);
  if (usable.length < 2) throw new Error('Need at least two selected games with moves to make a held-out split.');

  // Deterministic 20% holdout, at least one game.
  const holdoutCount = Math.max(1, Math.round(usable.length * 0.2));
  const sortedByHash = [...usable].sort((a, b) =>
    hashString(`holdout:${a.game.recordId}`).localeCompare(hashString(`holdout:${b.game.recordId}`)),
  );
  const holdout = sortedByHash.slice(0, holdoutCount);
  const training = sortedByHash.slice(holdoutCount);
  const trainBook: BlendBook = buildBook(training);

  // Collect player-to-move positions from held-out games.
  const candidates: CandidatePosition[] = [];
  for (const item of holdout) {
    const game = item.game;
    let ucis = game.ucis;
    if (!ucis || ucis.length !== game.moves.length) continue;
    let positions: string[];
    try {
      positions = replayUcis(ucis, game.startFen).positions;
    } catch {
      continue;
    }
    for (let ply = 0; ply < ucis.length; ply++) {
      if ((ply % 2 === 0 ? 'w' : 'b') !== game.playerColor) continue;
      const fen = positions[ply];
      let legalUcis: string[];
      try {
        legalUcis = new Chess(fen).moves({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion ?? ''}`);
      } catch {
        continue;
      }
      if (legalUcis.length < 2 || !legalUcis.includes(ucis[ply])) continue;
      candidates.push({
        gameLabel: `${game.opponent} · ${new Date(game.date || 0).toISOString().slice(0, 10)}`,
        fen,
        startFen: game.startFen,
        historyUcis: ucis.slice(0, ply),
        legalUcis,
        actualUci: ucis[ply],
        san: game.moves[ply],
        sortKey: hashString(`pos:${game.recordId}:${ply}`),
      });
    }
  }
  if (!candidates.length) throw new Error('No testable player moves were found in the held-out games.');
  candidates.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const step = candidates.length / Math.min(maxPositions, candidates.length);
  const sampled: CandidatePosition[] = [];
  for (let i = 0; i < Math.min(maxPositions, candidates.length); i++) {
    sampled.push(candidates[Math.min(candidates.length - 1, Math.floor(i * step))]);
  }

  const baseElo = options.baseElo ?? 1500;
  const usedBaselineElo = options.baseElo === null;
  const difficulty = options.difficulty ?? 0;
  const maiaElo = effectiveMaiaElo(baseElo, difficulty);
  let maiaTop1 = 0;
  let maiaTop3 = 0;
  let maiaLoss = 0;
  let blendTop1 = 0;
  let blendTop3 = 0;
  let blendLoss = 0;
  let bookCoverage = 0;

  for (let i = 0; i < sampled.length; i++) {
    if (options.signal?.aborted) throw new DOMException('Validation cancelled.', 'AbortError');
    const c = sampled[i];
    options.onProgress?.({ done: i, total: sampled.length, detail: `Position ${i + 1} of ${sampled.length} · ${c.san}` });
    const maiaProbs = await maia.predict({
      fen: c.fen,
      startFen: c.startFen,
      historyUcis: c.historyUcis,
      legalUcis: c.legalUcis,
      selfElo: maiaElo,
      oppoElo: maiaElo,
    });
    const mm = pickMetrics(maiaProbs, c.actualUci);
    maiaTop1 += mm.top1;
    maiaTop3 += mm.top3;
    maiaLoss += mm.loss;

    const lookup = lookupBook(trainBook, c.fen, c.legalUcis);
    if (lookup.total > 0 && (lookup.moves[c.actualUci] ?? 0) > 0) bookCoverage++;
    const historyScale = Math.max(1, trainBook.sampleGames);
    const decision = blendCandidates(
      c.legalUcis.map((uci) => ({
        uci,
        san: uci === c.actualUci ? c.san : uci,
        maiaProb: maiaProbs[uci] ?? 0,
        cpl: 0,
        historyWeight: (lookup.moves[uci] ?? 0) * historyScale,
      })),
      difficulty,
      Math.random,
      trainBook.style.aggression,
    );
    const blendProbs: Record<string, number> = {};
    for (const cand of decision.candidates) blendProbs[cand.uci] = cand.probability;
    const bm = pickMetrics(blendProbs, c.actualUci);
    blendTop1 += bm.top1;
    blendTop3 += bm.top3;
    blendLoss += bm.loss;
  }
  options.onProgress?.({ done: sampled.length, total: sampled.length, detail: 'Held-out test complete' });
  const n = sampled.length;
  return {
    positions: n,
    holdoutGames: holdout.length,
    trainingGames: training.length,
    bookCoverage,
    maiaTop1: (maiaTop1 / n) * 100,
    maiaTop3: (maiaTop3 / n) * 100,
    maiaLogLoss: maiaLoss / n,
    blendTop1: (blendTop1 / n) * 100,
    blendTop3: (blendTop3 / n) * 100,
    blendLogLoss: blendLoss / n,
    maiaElo,
    baseElo,
    usedBaselineElo,
    note: usedBaselineElo
      ? 'No engine-estimated base Elo was available, so Maia-3 was conditioned on 1500. Run game analysis to condition on the blend estimate.'
      : 'Maia-3 was conditioned on the blend\'s engine-estimated base Elo at the selected difficulty offset.',
  };
}

/** Exposed for the validation panel: what split and weighting would be used. */
export function validationPreview(accounts: Parameters<typeof buildBlendData>[0], config: Parameters<typeof buildBlendData>[1]) {
  const data = buildBlendData(accounts, config);
  const games = data.weightedGames.filter((w) => w.game.moves.length >= 6);
  return {
    usableGames: games.length,
    holdoutGames: games.length >= 2 ? Math.max(1, Math.round(games.length * 0.2)) : 0,
    trainingGames: games.length >= 2 ? games.length - Math.max(1, Math.round(games.length * 0.2)) : games.length,
  };
}

// Keep the import alive for callers that convert UCI moves in UI helpers.
export { uciToMove };
