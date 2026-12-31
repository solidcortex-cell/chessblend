import { clamp } from '../chess';
import type { ScanResult } from './gameScan';
import { pct } from './gameScan';
import type { EndgameStats, PhaseReport, StyleIndex } from './types';

function level(value: number | null): 'high' | 'medium' | 'low' | 'unknown' {
  return value === null ? 'unknown' : value >= 67 ? 'high' : value >= 34 ? 'medium' : 'low';
}

function scoreWord(value: number | null): 'High' | 'Middle' | 'Low' | null {
  const band = level(value);
  return band === 'high' ? 'High' : band === 'medium' ? 'Middle' : band === 'low' ? 'Low' : null;
}

function pctText(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)}%`;
}

export function buildStyle(input: {
  phases: PhaseReport;
  endgame: EndgameStats;
}): StyleIndex[] {
  const { phases, endgame } = input;
  const all = phases.phases;

  // Aggression: frequency of forcing moves, plus extra weight for forcing
  // moves made when the position was level or worse (not objectively required).
  const playerMoves = all.reduce((sum, p) => sum + p.aggression.playerMoves, 0);
  const analyzedMoves = all.reduce((sum, p) => sum + p.aggression.analyzedMoves, 0);
  const forcingMoves = all.reduce((sum, p) => sum + p.aggression.forcingMoves, 0);
  const levelForcingMoves = all.reduce((sum, p) => sum + p.aggression.levelForcingMoves, 0);
  const checks = all.reduce((sum, p) => sum + p.aggression.checks, 0);
  const captures = all.reduce((sum, p) => sum + p.aggression.captures, 0);
  const threats = all.reduce((sum, p) => sum + p.aggression.threats, 0);
  const tradeMoves = all.reduce((sum, p) => sum + p.aggression.tradeMoves, 0);
  const forcingPct = pct(forcingMoves, playerMoves);
  const levelForcingPct = pct(levelForcingMoves, analyzedMoves);
  const levelComponent =
    analyzedMoves > 0 ? (levelForcingPct ?? 0) / 20 : (forcingPct ?? 0) / 20;
  const aggressionValue =
    playerMoves > 0
      ? Math.round(clamp(((forcingPct ?? 0) / 20) * 0.7 + levelComponent * 0.3, 0, 1) * 100)
      : null;

  // Tactical play: 70% tactical opportunities converted, 30% of created
  // motifs graded sound. Without opportunities it falls back to motif
  // soundness; without either it stays pending rather than inventing a score.
  const opportunities = all.reduce((sum, p) => sum + p.tactics.opportunities, 0);
  const converted = all.reduce((sum, p) => sum + p.tactics.converted, 0);
  const missed = all.reduce((sum, p) => sum + p.tactics.missed, 0);
  let motifCount = 0;
  let motifSound = 0;
  for (const phase of all) {
    for (const motif of phase.tactics.motifs) {
      motifCount += motif.count;
      motifSound += motif.sound;
    }
  }
  const conversionPct = pct(converted, opportunities);
  const motifSoundPct = pct(motifSound, motifCount);
  const tacticsValue =
    opportunities > 0 && conversionPct !== null && motifSoundPct !== null
      ? Math.round(clamp(conversionPct / 100 * 0.7 + motifSoundPct / 100 * 0.3, 0, 1) * 100)
      : opportunities > 0 && conversionPct !== null
        ? Math.round(conversionPct)
        : motifOnlyScore(motifCount, motifSoundPct);

  const endgameValue = endgame.conversionPct !== null ? Math.round(endgame.conversionPct) : null;

  const forcingLine = `${pctText(forcingPct)} of replayed moves were forcing; ${levelForcingMoves} forcing move${
    levelForcingMoves === 1 ? '' : 's'
  }${levelForcingPct !== null ? ` (${pctText(levelForcingPct)} of analyzed moves)` : ''} came in level or worse positions.`;
  const motifLine =
    motifCount > 0
      ? `${motifSound} of ${motifCount} created motifs stayed within 0.50 pawns of the best move.`
      : 'No created motif was counted in graded moves.';
  const tacticsLine =
    opportunities > 0
      ? `converted ${converted} of ${opportunities} tactical chances (${pctText(conversionPct)}); ${motifLine}`
      : `no direct engine tactical chance was found in ${analyzedMoves} analyzed moves; ${motifLine}`;
  const endgameLine = `won ${endgame.upWins} of ${endgame.upGames} games after reaching +2.00 (${pctText(
    endgame.conversionPct,
  )}); ${endgame.cleanWins} clean, ${endgame.immediateWins} short or interrupted, ${endgame.failedConversions} failed.`;

  const aggressionWord = scoreWord(aggressionValue);
  const tacticsWord = scoreWord(tacticsValue);
  const endgameWord = scoreWord(endgameValue);

  return [
    {
      key: 'aggression',
      label: 'Aggression',
      value: aggressionValue,
      description:
        'The share of player moves that are forcing: checks, captures, or threats to win a piece worth a knight or more. Extra weight goes to forcing moves when the position is level or worse, so the score is not driven by moves that the position already required. Scaled from 0 to 100.',
      explanation:
        aggressionWord === null
          ? 'Not enough replayed moves to measure aggression yet.'
          : `${aggressionWord} score: ${forcingLine}`,
      sample: `${forcingMoves} forcing moves in ${playerMoves} replayed moves (${pctText(forcingPct)}): ${checks} checks, ${captures} captures, ${threats} threats; ${levelForcingMoves} came in level or worse positions; ${tradeMoves} moves were recapturable trades.`,
    },
    {
      key: 'tactics',
      label: 'Tactical play',
      value: tacticsValue,
      description:
        'How well the player converts tactical chances. A tactical chance is a position where the engine best move is a direct blow: mate, fork, pin, skewer, discovered attack, sacrifice, or a capture that wins at least two pawns. 70% of the score is the share of chances converted; 30% is the share of motifs created in graded moves that stayed within 0.50 pawns of the engine best. Scaled from 0 to 100.',
      explanation:
        tacticsWord === null
          ? 'Not enough analyzed tactical chances or graded motifs to measure tactical play yet.'
          : `${tacticsWord} score: ${tacticsLine}`,
      sample:
        opportunities > 0
          ? `${converted} of ${opportunities} engine tactical chances converted; ${missed} missed; ${motifSound} of ${motifCount} created motifs sound (n=${analyzedMoves} analyzed moves).`
          : `${motifCount} created motifs in graded moves, ${motifSound} sound; no direct engine tactical chance was found in ${analyzedMoves} analyzed moves.`,
    },
    {
      key: 'endgame',
      label: 'Endgame Conversion Rate',
      value: endgameValue,
      description:
        'The share of analyzed games where the player reached a winning advantage of at least +2.00 (or a forced mate) from their own side, and then won. White and Black games are both included. Games without engine analysis are excluded.',
      explanation:
        endgameWord === null
          ? `No analyzed game reached a +2.00 advantage yet, so conversion cannot be measured. ${endgame.analyzedGames} game${endgame.analyzedGames === 1 ? '' : 's'} had engine analysis.`
          : `${endgameWord} score: ${endgameLine}`,
      sample: `${endgame.upWins} wins from ${endgame.upGames} analyzed games with a +2.00 advantage (${pctText(endgame.conversionPct)}); ${endgame.cleanWins} clean, ${endgame.immediateWins} short or interrupted; ${endgame.failedConversions} failed; n=${endgame.analyzedGames} analyzed games.`,
    },
  ];
}

function motifOnlyScore(motifCount: number, motifSoundPct: number | null): number | null {
  if (motifCount <= 0 || motifSoundPct === null) return null;
  return Math.round(clamp(motifSoundPct / 100, 0, 1) * 100);
}

export function buildTendencies(input: {
  scanTotals: ScanResult;
  castleOutcome: { kingside: number; queenside: number; none: number };
  playerMovesAll: number;
}): { label: string; value: string; detail: string }[] {
  const { scanTotals, castleOutcome, playerMovesAll } = input;
  const piecePrefs = Object.entries(scanTotals.pieceMoveCounts).sort((a, b) => b[1] - a[1]);
  const pieceLabels: Record<string, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
  const topPiece = piecePrefs[0];
  const castleTotal = castleOutcome.kingside + castleOutcome.queenside + castleOutcome.none;
  const castlePct = pct(castleOutcome.kingside, Math.max(1, castleTotal));
  const mating = [...scanTotals.matingPatterns.entries()].sort((a, b) => b[1] - a[1]);
  const tendencies = [
    {
      label: 'Castling',
      value: castleTotal > 0 && castlePct !== null ? `${castlePct.toFixed(0)}% kingside` : '—',
      detail: `${castleOutcome.kingside} kingside, ${castleOutcome.queenside} queenside, ${castleOutcome.none} games without castling (n=${castleTotal}).`,
    },
    {
      label: 'Most-moved piece',
      value: topPiece ? `${pieceLabels[topPiece[0]] ?? topPiece[0]} · ${(100 * topPiece[1]) / Math.max(1, playerMovesAll) < 1 ? '<1' : ((100 * topPiece[1]) / Math.max(1, playerMovesAll)).toFixed(0)}%` : '—',
      detail: topPiece
        ? `${topPiece[1]} of ${playerMovesAll} player moves were made by this piece type. Next: ${piecePrefs.slice(1, 3).map(([k, v]) => `${pieceLabels[k] ?? k} ${((100 * v) / Math.max(1, playerMovesAll)).toFixed(0)}%`).join(', ') || 'none'}.`
        : 'No moves replayed.',
    },
    {
      label: 'Early queen moves',
      value: `${scanTotals.earlyQueenMoves}`,
      detail: `Queen moves on the player’s first six turns (promotions not counted): ${scanTotals.earlyQueenMoves} in ${playerMovesAll} player moves. An early queen is not always wrong, but it can lose time.`,
    },
    {
      label: 'Promotions',
      value: `${scanTotals.promotions}`,
      detail: `Pawns promoted to a queen, rook, bishop or knight across the sample.`,
    },
    {
      label: 'Mating patterns',
      value: mating[0]?.[0] ?? 'None',
      detail: mating.length ? mating.map(([k, v]) => `${k}: ${v}`).join(' · ') : 'No checkmates delivered by the player in this sample.',
    },
  ];
  return tendencies;
}
