import { TIME_CLASSES, type GameFilter, type GameResult, type MoveClass, type PlayerAccount, type StoredGame, type TimeClass } from '../types';
import { filterGames } from './blend';
import { buildScoutData, type ScoutData } from './scout';
import { classifyArchetype, type Archetype, type ArchetypeId, type ArchetypeResult } from './archetypes';
import { replayMoves } from './chess';

export interface WrappedComeback {
  gameRecordId: string;
  opponent: string;
  date: number;
  opening: string;
  result: GameResult;
  /** How far behind the player was at the worst point, in centipawns (capped at 1000). */
  deficitCp: number;
  /** Position index (0-based plies) where the player's evaluation was lowest. */
  worstPly: number;
  url?: string;
}

export interface WrappedUpset {
  gameRecordId: string;
  opponent: string;
  date: number;
  opening: string;
  playerRating: number;
  opponentRating: number;
  /** Opponent rating minus player rating. */
  ratingGap: number;
  url?: string;
}

export interface WrappedRivalOpening {
  name: string;
  games: number;
  scorePct: number;
}

export interface WrappedNemesisOpponent {
  opponent: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  openings: WrappedRivalOpening[];
}

export interface WrappedNemesisOpening {
  key: string;
  name: string;
  family: string;
  eco: string;
  color: 'w' | 'b';
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
}

export interface WrappedNemesis {
  opponent: WrappedNemesisOpponent | null;
  opening: WrappedNemesisOpening | null;
}

export interface WrappedMistake {
  gameRecordId: string;
  opponent: string;
  date: number;
  opening: string;
  result: GameResult;
  ply: number;
  /** e.g. "23... Qxb2". */
  moveLabel: string;
  san: string;
  cls: MoveClass;
  cpl: number;
  /** Evaluations from the mover's point of view. */
  evalBefore: number;
  evalAfter: number;
  url?: string;
}

export interface WrappedIdentity {
  title: string;
  summary: string;
  traits: string[];
}

/** Performance with the player's White games or Black games. */
export interface WrappedColorSplit {
  color: 'w' | 'b';
  label: 'White' | 'Black';
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Match score in this colour: win = 1, draw = 0.5. Null when no games. */
  scorePct: number | null;
  analyzedGames: number;
  /** Mean per-game Stockfish accuracy, 0..100. Null when no analyzed games. */
  accuracy: number | null;
  /** Mean per-game average centipawn loss. Null when no analyzed games. */
  acpl: number | null;
  blunders: number;
}

export interface WrappedPerformanceComponent {
  key: string;
  label: string;
  /** Component score 0..100. */
  score: number;
  /** Weight in the final score, as a percent of 100. */
  weightPct: number;
  /** Weighted points this part adds to the final score (score × weight / 100). */
  points: number;
  /** Short display of the raw value, for example "78%" or "64/100". */
  value: string;
  detail: string;
}

export interface WrappedPerformance {
  score: number;
  grade: string;
  title: string;
  summary: string;
  usedAnalysis: boolean;
  /** The weighted parts that build the final score. Weights add up to 100. */
  components: WrappedPerformanceComponent[];
  white: WrappedColorSplit;
  black: WrappedColorSplit;
  accuracy: number | null;
  acpl: number | null;
  bestMoveRate: number | null;
  estElo: number | null;
  analyzedGames: number;
  analyzedMoves: number;
  highlights: string[];
  methodology: string[];
}

export type WrappedTimeControl = 'all' | 'bullet' | 'blitz' | 'rapid';

/** Wrapped-only controls. They work inside the current Scout filter. */
export interface WrappedFilters {
  /** 'all' keeps the Scout filter's time controls. */
  timeControl: WrappedTimeControl;
  /** Keep only the most recent N games. Null keeps every matching game. */
  gameLimit: number | null;
}

export interface WrappedReport {
  playerName: string;
  gameCount: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  firstDate: number | null;
  lastDate: number | null;
  topTimeClass: TimeClass | null;
  personality: ArchetypeResult;
  identity: WrappedIdentity;
  comeback: WrappedComeback | null;
  upset: WrappedUpset | null;
  nemesis: WrappedNemesis;
  mistake: WrappedMistake | null;
  performance: WrappedPerformance;
}

const IDENTITY_TITLES: Record<ArchetypeId, [string, string, string]> = {
  aggressor: ['The Chaos Pilot', 'The Attack Architect', 'The Sacrifice Artist'],
  boa: ['The Silent Python', 'The Positional Squeezer', 'The Slow Strangler'],
  universal: ['The All-Round Virtuoso', 'The Chameleon', 'The Complete Player'],
  'iron-wall': ['The Quiet Guardian', 'The Stone Wall', 'The Unbreakable Fortress'],
  endgame: ['The Simplifier', 'The Cold Finisher', 'The Technical Assassin'],
  romantic: ['The Centre Stormer', 'The Rapid Raider', 'The Open-File Romantic'],
};

/** Move label for a 0-based ply index, e.g. "11. Qxh7+" or "12... Nf6". */
export function wrappedMoveLabel(ply: number, san: string): string {
  if (ply % 2 === 0) return `${ply / 2 + 1}. ${san}`;
  return `${Math.floor(ply / 2) + 1}... ${san}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Find the most impressive recovery from a losing position in the analyzed
 * games. A recovery is a win (or a draw) after the player's Stockfish
 * evaluation fell to at least 1.5 pawns below zero.
 */
function findComeback(games: StoredGame[]): WrappedComeback | null {
  let best: WrappedComeback | null = null;
  for (const game of games) {
    const analysis = game.analysis;
    if (!analysis || analysis.evals.length < 2) continue;
    if (game.result !== 'win' && game.result !== 'draw') continue;
    let replay;
    try {
      replay = replayMoves(game.moves, game.startFen);
    } catch {
      continue;
    }
    let minEval = 0;
    let minIdx = -1;
    for (let i = 0; i < analysis.evals.length && i < replay.positions.length; i++) {
      const raw = analysis.evals[i];
      if (!Number.isFinite(raw)) continue;
      const turn = replay.positions[i].split(' ')[1] === 'b' ? 'b' : 'w';
      const forPlayer = turn === game.playerColor ? raw : -raw;
      if (forPlayer < minEval) {
        minEval = forPlayer;
        minIdx = i;
      }
    }
    const deficitCp = Math.max(0, Math.min(1000, Math.round(-minEval)));
    if (minIdx < 1 || deficitCp < 150) continue;
    const candidate: WrappedComeback = {
      gameRecordId: game.recordId,
      opponent: game.opponent || 'Unknown opponent',
      date: game.date,
      opening: game.opening || 'Unclassified opening',
      result: game.result,
      deficitCp,
      worstPly: minIdx,
      url: game.url,
    };
    const rank = (c: WrappedComeback) => (c.result === 'win' ? 1_000_000 : 0) + c.deficitCp;
    if (!best || rank(candidate) > rank(best)) best = candidate;
  }
  return best;
}

/** Best win against a higher-rated opponent (largest positive rating gap). */
function findUpset(games: StoredGame[]): WrappedUpset | null {
  let best: WrappedUpset | null = null;
  for (const game of games) {
    if (game.result !== 'win') continue;
    const opp = game.opponentRating;
    const me = game.playerRating;
    if (typeof opp !== 'number' || typeof me !== 'number' || !Number.isFinite(opp) || !Number.isFinite(me)) continue;
    if (opp <= 0 || me <= 0) continue;
    const gap = opp - me;
    if (gap <= 0) continue;
    if (!best || gap > best.ratingGap) {
      best = {
        gameRecordId: game.recordId,
        opponent: game.opponent || 'Unknown opponent',
        date: game.date,
        opening: game.opening || 'Unclassified opening',
        playerRating: me,
        opponentRating: opp,
        ratingGap: gap,
        url: game.url,
      };
    }
  }
  return best;
}

/** Repeated opponent or opening family where the player scored below 50%. */
function findNemesis(scout: ScoutData): WrappedNemesis {
  const rivals = scout.rivals.all.filter((r) => r.games >= 2 && r.scorePct < 50);
  const rival = [...rivals].sort(
    (a, b) => a.scorePct - b.scorePct || b.games - a.games || b.losses - a.losses,
  )[0];
  const openings = scout.openings.families.filter((o) => o.games >= 2 && o.scorePct < 50);
  const opening = [...openings].sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)[0];
  return {
    opponent: rival
      ? {
          opponent: rival.opponent,
          games: rival.games,
          wins: rival.wins,
          draws: rival.draws,
          losses: rival.losses,
          scorePct: rival.scorePct,
          openings: rival.openings.map((o) => ({ name: o.name, games: o.games, scorePct: o.scorePct })),
        }
      : null,
    opening: opening
      ? {
          key: opening.key,
          name: opening.name,
          family: opening.family,
          eco: opening.eco,
          color: opening.color,
          games: opening.games,
          wins: opening.wins,
          draws: opening.draws,
          losses: opening.losses,
          scorePct: opening.scorePct,
        }
      : null,
  };
}

/** Costliest analyzed move by the player: a blunder first, else the biggest loss. */
function findMistake(games: StoredGame[]): WrappedMistake | null {
  let best: WrappedMistake | null = null;
  for (const game of games) {
    const analysis = game.analysis;
    if (!analysis) continue;
    const list = analysis.assessments[game.playerColor] ?? [];
    for (const a of list) {
      if (a.cls !== 'blunder' && a.cpl < 50) continue;
      if (best && a.cls !== 'blunder' && best.cls === 'blunder') continue;
      if (best && a.cpl <= best.cpl) continue;
      best = {
        gameRecordId: game.recordId,
        opponent: game.opponent || 'Unknown opponent',
        date: game.date,
        opening: game.opening || 'Unclassified opening',
        result: game.result,
        ply: a.ply,
        moveLabel: wrappedMoveLabel(a.ply, a.san),
        san: a.san,
        cls: a.cls,
        cpl: a.cpl,
        evalBefore: a.evalBefore,
        evalAfter: a.evalAfter,
        url: game.url,
      };
    }
  }
  return best;
}

function buildColorSplit(games: StoredGame[], color: 'w' | 'b'): WrappedColorSplit {
  const list = games.filter((g) => g.playerColor === color);
  const wins = list.filter((g) => g.result === 'win').length;
  const draws = list.filter((g) => g.result === 'draw').length;
  const losses = list.filter((g) => g.result === 'loss').length;
  const scorePct = list.length > 0 ? ((wins + 0.5 * draws) / list.length) * 100 : null;
  let analyzedGames = 0;
  let accSum = 0;
  let acplSum = 0;
  let blunders = 0;
  for (const game of list) {
    const s = game.analysis?.summary[color];
    if (!s || s.moves === 0) continue;
    analyzedGames++;
    accSum += s.accuracy;
    acplSum += s.acpl;
    blunders += s.blunders;
  }
  return {
    color,
    label: color === 'w' ? 'White' : 'Black',
    games: list.length,
    wins,
    draws,
    losses,
    scorePct,
    analyzedGames,
    accuracy: analyzedGames > 0 ? accSum / analyzedGames : null,
    acpl: analyzedGames > 0 ? acplSum / analyzedGames : null,
    blunders,
  };
}

/**
 * Colour accuracy parts. With data for both colours each colour gets 10%.
 * With data for one colour, that colour carries the full 20% colour weight.
 */
function colorAccuracyComponents(
  white: WrappedColorSplit,
  black: WrappedColorSplit,
  overallAccuracy: number,
): Omit<WrappedPerformanceComponent, 'points'>[] {
  const describe = (split: WrappedColorSplit, note?: string): string =>
    `${split.analyzedGames} ${split.label.toLowerCase()} game${split.analyzedGames === 1 ? '' : 's'} analyzed · average loss ${((split.acpl ?? 0) / 100).toFixed(2)} pawns per move · ${split.blunders} blunder${split.blunders === 1 ? '' : 's'}${note ? ` · ${note}` : ''}`;
  if (white.accuracy !== null && black.accuracy !== null) {
    return [
      { key: 'white-accuracy', label: 'Accuracy as White', score: white.accuracy, weightPct: 10, value: `${Math.round(white.accuracy)}%`, detail: describe(white) },
      { key: 'black-accuracy', label: 'Accuracy as Black', score: black.accuracy, weightPct: 10, value: `${Math.round(black.accuracy)}%`, detail: describe(black) },
    ];
  }
  const onlyWhite = white.accuracy !== null;
  const onlyBlack = black.accuracy !== null;
  if (onlyWhite || onlyBlack) {
    const split = onlyWhite ? white : black;
    const other = onlyWhite ? 'Black' : 'White';
    const value = split.accuracy ?? overallAccuracy;
    return [
      {
        key: onlyWhite ? 'white-accuracy' : 'black-accuracy',
        label: `Accuracy as ${split.label}`,
        score: clamp(value, 0, 100),
        weightPct: 20,
        value: `${Math.round(value)}%`,
        detail: describe(split, `no analyzed ${other} games, so this part carries the full 20% colour weight`),
      },
    ];
  }
  // Defensive fallback if an analysis has no usable colour summary.
  return [
    {
      key: 'accuracy-colour',
      label: 'Accuracy by colour',
      score: clamp(overallAccuracy, 0, 100),
      weightPct: 20,
      value: `${Math.round(overallAccuracy)}%`,
      detail: 'No colour split available; overall accuracy carries the 20% colour weight',
    },
  ];
}

function buildPerformance(games: StoredGame[], scout: ScoutData): WrappedPerformance {
  const styleValue = (key: string): number | null => scout.overview.style.find((s) => s.key === key)?.value ?? null;
  const consistency = clamp(styleValue('consistency') ?? 50, 0, 100);
  const tactics = clamp(styleValue('tactics') ?? 50, 0, 100);
  const endgame = clamp(styleValue('endgame') ?? 50, 0, 100);
  const sample = scout.sample;
  const hasAnalysis = sample.analyzedMoves > 0;
  const accuracy = hasAnalysis ? scout.tactics.analysis.accuracy : null;
  const acpl = hasAnalysis ? scout.tactics.analysis.acpl : null;
  const white = buildColorSplit(games, 'w');
  const black = buildColorSplit(games, 'b');

  // Overall best-move rate and estimated performance across all filtered games.
  let allMoves = 0;
  let allBestMoves = 0;
  let eloSum = 0;
  let eloCount = 0;
  for (const game of games) {
    const s = game.analysis?.summary[game.playerColor];
    if (!s || s.moves === 0) continue;
    allMoves += s.moves;
    allBestMoves += s.bestMoves;
    eloSum += s.estElo;
    eloCount++;
  }
  const bestMoveRate = allMoves > 0 ? (allBestMoves / allMoves) * 100 : null;
  const estElo = eloCount > 0 ? eloSum / eloCount : null;

  const blunderRate = scout.tactics.analysis.blunderRate ?? 0;
  const mistakeRate = scout.tactics.analysis.mistakeRate ?? 0;
  const inaccuracyRate = scout.tactics.analysis.inaccuracyRate ?? 0;
  // Blunder control: 100 minus a penalty for each share of costly moves.
  const blunderControl = clamp(100 - blunderRate * 100 * 6 - mistakeRate * 100 * 2 - inaccuracyRate * 100 * 0.5, 0, 100);
  const resultsPart = (weightPct: number): Omit<WrappedPerformanceComponent, 'points'> => ({
    key: 'results',
    label: 'Results',
    score: clamp(sample.scorePct, 0, 100),
    weightPct,
    value: `${sample.scorePct.toFixed(0)}%`,
    detail: `${sample.wins}W ${sample.draws}D ${sample.losses}L in ${sample.games} games · win = 1, draw = 0.5`,
  });
  const stylePart = (
    key: string,
    label: string,
    score: number,
    weightPct: number,
    detail: string,
  ): Omit<WrappedPerformanceComponent, 'points'> => ({
    key,
    label,
    score,
    weightPct,
    value: `${Math.round(score)}/100`,
    detail,
  });

  const base: Omit<WrappedPerformanceComponent, 'points'>[] = hasAnalysis
    ? [
        resultsPart(20),
        {
          key: 'accuracy',
          label: 'Move accuracy',
          score: clamp(accuracy ?? 50, 0, 100),
          weightPct: 20,
          value: `${Math.round(accuracy ?? 0)}%`,
          detail: `Average game accuracy across ${sample.analyzedGames} analyzed game${sample.analyzedGames === 1 ? '' : 's'} · average loss ${((acpl ?? 0) / 100).toFixed(2)} pawns per move`
        },
        ...colorAccuracyComponents(white, black, accuracy ?? 0),
        stylePart('consistency', 'Consistency', consistency, 12, 'Score rate and avoidance of blunders'),
        {
          key: 'blunder-control',
          label: 'Blunder control',
          score: blunderControl,
          weightPct: 12,
          value: `${Math.round(blunderControl)}/100`,
          detail: `${(blunderRate * 100).toFixed(1)}% blunders, ${(mistakeRate * 100).toFixed(1)}% mistakes, ${(inaccuracyRate * 100).toFixed(1)}% inaccuracies per analyzed move`,
        },
        stylePart('tactics', 'Tactical play', tactics, 8, 'New forks, pins and skewers created'),
        stylePart('endgame', 'Endgame frequency', endgame, 8, 'How often your games reach an endgame'),
      ]
    : [
        resultsPart(45),
        stylePart('consistency', 'Consistency', consistency, 25, 'Score rate and avoidance of blunders'),
        stylePart('tactics', 'Tactical play', tactics, 15, 'New forks, pins and skewers created'),
        stylePart('endgame', 'Endgame frequency', endgame, 15, 'How often your games reach an endgame'),
      ];

  const components: WrappedPerformanceComponent[] = base.map((c) => ({
    ...c,
    score: round1(c.score),
    points: round1((c.score * c.weightPct) / 100),
  }));
  const rawScore = components.reduce((sum, c) => sum + (c.score * c.weightPct) / 100, 0);
  const score = Math.round(clamp(rawScore, 0, 100));
  const grade = score >= 85 ? 'S' : score >= 75 ? 'A' : score >= 65 ? 'B' : score >= 55 ? 'C' : 'D';
  const title =
    score >= 85
      ? 'Tournament Titan'
      : score >= 75
        ? 'Sharp Competitor'
        : score >= 65
          ? 'Solid Campaigner'
          : score >= 55
            ? 'Steady Improver'
            : 'Developing Player';

  const weightList = components.map((c) => `${c.label.toLowerCase()} ${c.weightPct}%`).join(', ');
  const summary = hasAnalysis
    ? `A weighted score from ${components.length} parts: ${weightList}. Each part is scored 0–100 and adds its score times its weight. This is a fun summary of this sample, not a rating or a prediction.`
    : `A results-only score from ${components.length} parts: ${weightList}. Analyze the games in this filter to add move accuracy, separate White and Black accuracy, and blunder control.`;

  const highlights: string[] = [];
  const byScore = [...components].sort((a, b) => b.score - a.score || b.weightPct - a.weightPct);
  if (byScore.length >= 2) {
    highlights.push(`Best part: ${byScore[0].label} (${byScore[0].score.toFixed(0)}/100, ${byScore[0].weightPct}% weight).`);
    const weakest = byScore[byScore.length - 1];
    highlights.push(`Lowest part: ${weakest.label} (${weakest.score.toFixed(0)}/100, ${weakest.weightPct}% weight).`);
  }
  if (hasAnalysis) {
    const largest = [...components].sort((a, b) => b.points - a.points)[0];
    highlights.push(`Largest contribution: ${largest.label} adds ${largest.points.toFixed(1)} points.`);
    if (white.accuracy !== null && black.accuracy !== null) {
      const diff = white.accuracy - black.accuracy;
      highlights.push(
        diff === 0
          ? `Accuracy is equal with White and Black (${Math.round(white.accuracy)}%).`
          : `You are ${Math.abs(diff).toFixed(1)} accuracy points sharper with ${diff > 0 ? 'White' : 'Black'} (${Math.round(white.accuracy)}% White vs ${Math.round(black.accuracy)}% Black).`,
      );
    } else if (white.accuracy !== null || black.accuracy !== null) {
      highlights.push(
        white.accuracy !== null
          ? `Only White games are analyzed so far: ${Math.round(white.accuracy)}% average accuracy.`
          : `Only Black games are analyzed so far: ${Math.round(black.accuracy!)}% average accuracy.`,
      );
    }
  }

  const methodology = hasAnalysis
    ? [
        'Results = your match score: win = 1, draw = 0.5, loss = 0. Scaled to 0–100 and given 20% weight.',
        'Move accuracy = average per-game Stockfish accuracy using the Lichess accuracy formula. Given 20% weight.',
        'Accuracy as White and as Black = average per-game accuracy in games with that colour. Each colour has 10% weight. If only one colour has analyzed games, that colour gets the full 20% colour weight.',
        'Consistency, tactical play and endgame frequency are the Player Insights style scores (0–100), with 12%, 8% and 8% weight.',
        'Blunder control = 100 − (6 × blunder % + 2 × mistake % + 0.5 × inaccuracy %) across your analyzed moves. Given 12% weight.',
        'Final score = sum of each part score × its weight. Grades: S ≥ 85, A ≥ 75, B ≥ 65, C ≥ 55, else D.',
        'This score is a summary for fun and review. It is not a rating, a prediction, or proof of skill. Small samples are less reliable.',
      ]
    : [
        'Results = your match score: win = 1, draw = 0.5, loss = 0. Scaled to 0–100 and given 45% weight.',
        'Consistency, tactical play and endgame frequency are the Player Insights style scores (0–100), with 25%, 15% and 15% weight.',
        'Engine analysis adds move accuracy, separate White and Black accuracy, blunder control and estimated performance. You can run it from the banner above or the Analysis page.',
        'Final score = sum of each part score × its weight. Grades: S ≥ 85, A ≥ 75, B ≥ 65, C ≥ 55, else D.',
        'This score is a summary for fun and review. It is not a rating, a prediction, or proof of skill. Small samples are less reliable.',
      ];

  return {
    score,
    grade,
    title,
    summary,
    usedAnalysis: hasAnalysis,
    components,
    white,
    black,
    accuracy,
    acpl,
    bestMoveRate,
    estElo,
    analyzedGames: sample.analyzedGames,
    analyzedMoves: sample.analyzedMoves,
    highlights,
    methodology,
  };
}

function buildIdentity(report: {
  archetype: Archetype;
  scout: ScoutData;
  titles: [string, string, string];
}): WrappedIdentity {
  const { archetype, scout } = report;
  const sample = scout.sample;
  const variant = sample.scorePct >= 60 ? 2 : sample.scorePct >= 45 ? 1 : 0;
  const title = report.titles[variant];
  const strongest = [...scout.overview.style]
    .filter((s) => s.value !== null)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))[0];
  const topFamily = [...scout.openings.families].sort((a, b) => b.games - a.games || b.scorePct - a.scorePct)[0];
  const strongestText = strongest ? `${strongest.label.toLowerCase()} at ${strongest.value}/100` : 'balanced play across all styles';
  const summary = `You are ${title} — ${archetype.tagline.toLowerCase()}. In this sample you scored ${sample.scorePct.toFixed(0)}% (${sample.wins}W ${sample.draws}D ${sample.losses}L). Your strongest signal was ${strongestText}${topFamily ? `, with the ${topFamily.family} as your most played opening` : ''}. ${archetype.legend} is the model player for this style, not a direct comparison.`;
  const traits = [
    archetype.name.replace(/^The /, ''),
    `${archetype.legend} model`,
    ...(strongest ? [strongest.label] : []),
    ...(topFamily ? [topFamily.family] : []),
  ];
  return { title, summary, traits };
}

/** Games selected for Wrapped: the Scout filter plus optional Wrapped-only controls. */
export function wrappedGamesFor(
  account: PlayerAccount,
  filter: GameFilter,
  filters: Partial<WrappedFilters> = {},
): StoredGame[] {
  const timeControl = filters.timeControl ?? 'all';
  const games = filterGames(account.games, {
    ...filter,
    timeClasses: timeControl === 'all' ? filter.timeClasses : [timeControl],
  });
  const limit = filters.gameLimit ?? 0;
  if (limit <= 0 || games.length <= limit) return games;
  return [...games].sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, limit);
}

/**
 * Build the Chess Wrapped report for one player and the current Scout filter.
 * Every chapter uses only the imported games in the filter. A chapter is null
 * when the data it needs is not in the sample yet (ratings, analysis, repeated
 * opponents or openings).
 */
export function buildChessWrapped(
  account: PlayerAccount,
  filter: GameFilter,
  filters: Partial<WrappedFilters> = {},
): WrappedReport {
  const games = wrappedGamesFor(account, filter, filters);
  // The selected games already pass the Scout filter, so reset it here to avoid filtering twice.
  const scout = buildScoutData({ ...account, games }, {
    ...filter,
    color: 'all',
    from: '',
    to: '',
    timeClasses: TIME_CLASSES,
  });
  const personality = classifyArchetype(scout);

  const tcCounts = Object.entries(scout.sample.tcCounts) as [TimeClass, number][];
  const topTc = [...tcCounts].sort((a, b) => b[1] - a[1])[0];
  const topTimeClass = topTc && topTc[1] > 0 ? topTc[0] : null;

  const identity = buildIdentity({
    archetype: personality.archetype,
    scout,
    titles: IDENTITY_TITLES[personality.archetype.id],
  });

  return {
    playerName: account.displayName || account.username,
    gameCount: scout.sample.games,
    wins: scout.sample.wins,
    draws: scout.sample.draws,
    losses: scout.sample.losses,
    scorePct: scout.sample.scorePct,
    firstDate: scout.sample.firstDate,
    lastDate: scout.sample.lastDate,
    topTimeClass,
    personality,
    identity,
    comeback: findComeback(games),
    upset: findUpset(games),
    nemesis: findNemesis(scout),
    mistake: findMistake(games),
    performance: buildPerformance(games, scout),
  };
}

