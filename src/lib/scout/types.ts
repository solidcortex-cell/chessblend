import type { Color, GamePhase, GameResult, TimeClass } from '../../types';

export interface Insight {
  title: string;
  detail: string;
  tone: 'positive' | 'negative' | 'info';
}

export interface Advice {
  title: string;
  detail: string;
}

export interface StyleIndex {
  key: string;
  label: string;
  value: number | null;
  description: string;
  /** Plain-language reading of what the current score says about the player. */
  explanation: string;
  sample: string;
}

export interface BeatRecommendations {
  responses: CounterRow[];
  openings: OpeningRow[];
  gambits: OpeningRow[];
}

export interface OpeningRow {
  key: string;
  eco: string;
  name: string;
  family: string;
  variation: string;
  color: 'w' | 'b';
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  winPct: number;
  isGambit: boolean;
  gameRecordIds: string[];
}

export interface TrapRow {
  name: string;
  eco: string;
  games: number;
  wins: number;
  draws: number;
  scorePct: number;
  blunders: number;
  gameRecordIds: string[];
}

export interface CounterRow {
  color: 'w' | 'b';
  family: string;
  reply: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  gameRecordIds: string[];
}

/** A concrete move from a game that supports a phase finding. */
export interface PhaseEvidence {
  gameRecordId: string;
  opponent: string;
  date: number;
  color: Color;
  opening: string;
  result: GameResult;
  /** 1-based ply, ready for the game viewer. */
  ply: number;
  /** e.g. "12. Nf3" or "12... Nf3". */
  moveLabel: string;
  san: string;
  evalBefore: number;
  evalAfter: number;
  cpl: number;
  note: string;
}

export interface PhaseFinding {
  title: string;
  detail: string;
  examples: PhaseEvidence[];
}

export interface PhaseAggression {
  /** Player moves replayed from the games, analyzed or not. */
  playerMoves: number;
  /** Player moves with an engine grade. */
  analyzedMoves: number;
  forcingMoves: number;
  forcingPct: number | null;
  checks: number;
  captures: number;
  threats: number;
  /** Forcing moves made when the engine evaluation was level or worse (≤ +0.50 for the player). */
  levelForcingMoves: number;
  levelForcingPct: number | null;
  /** Captures that the opponent could recapture on the destination square. */
  tradeMoves: number;
  tradePct: number | null;
  tendency: 'Sharp' | 'Simplifies' | 'Balanced' | 'No data';
  /** Forcing moves within 0.50 pawns of the best engine move. */
  calculatedMoves: number;
  /** Forcing moves in level or worse positions graded mistake or blunder (more than 1.00 pawn lost). */
  prematureMoves: number;
  /** Accuracy on analyzed forcing moves. */
  forcingAccuracy: number | null;
  /** Average centipawn loss on analyzed forcing moves (severity). */
  forcingAvgCpl: number | null;
  /** Average centipawn loss of premature forcing moves. */
  prematureAvgCpl: number | null;
  /** Mean forcing share in games with each result. */
  winForcingPct: number | null;
  drawForcingPct: number | null;
  lossForcingPct: number | null;
  /** Games split at 25% forcing moves. */
  sharpGames: number;
  sharpScorePct: number | null;
  quietGames: number;
  quietScorePct: number | null;
  calculatedExamples: PhaseEvidence[];
  prematureExamples: PhaseEvidence[];
}

export interface PhaseMotif {
  key: string;
  label: string;
  /** Graded player moves that created the motif. */
  count: number;
  /** Motif moves that stayed within 0.50 pawns of the best engine move. */
  sound: number;
  soundPct: number | null;
}

export interface PhaseBlindSpot {
  key: string;
  label: string;
  count: number;
  detail: string;
  examples: PhaseEvidence[];
}

export interface PhaseDepth {
  key: '2' | '3' | '4+';
  label: string;
  /** Consecutive forcing sequences of this length. */
  sequences: number;
  /** Sequences where every forcing move stayed within 0.50 pawns of the engine best. */
  sound: number;
  successPct: number | null;
}

export interface PhaseTactics {
  analyzedMoves: number;
  /** Accuracy of player moves that are part of a forcing sequence. */
  forcingAccuracy: number | null;
  /** Positions where the engine best move is a direct tactical blow. */
  opportunities: number;
  converted: number;
  missed: number;
  conversionPct: number | null;
  /** Mean move accuracy in tactical-opportunity positions. */
  opportunityAccuracy: number | null;
  /** Missed opportunities that had clock data, and how many were played in low time. */
  missedWithClock: number;
  missedLowTime: number;
  motifs: PhaseMotif[];
  blindSpots: PhaseBlindSpot[];
  depth: PhaseDepth[];
  missedExamples: PhaseEvidence[];
  convertedExamples: PhaseEvidence[];
}

export interface PhaseStats {
  phase: GamePhase;
  label: string;
  /** Games with at least one player move in this phase. */
  games: number;
  /** Player moves with an engine grade in this phase. */
  moves: number;
  /** All replayed player moves in this phase, including unanalyzed games. */
  allPlayerMoves: number;
  accuracy: number | null;
  acpl: number | null;
  estElo: number | null;
  errors: { inaccuracies: number; mistakes: number; blunders: number };
  strengths: PhaseFinding[];
  weaknesses: PhaseFinding[];
  /** Plain statement of what the engine measured in this phase. */
  engineNote: string;
  /** Limit of the engine view: practical difficulty that the grades do not measure. */
  practicalNote: string;
  aggression: PhaseAggression;
  tactics: PhaseTactics;
}

export interface PhaseReport {
  phases: PhaseStats[];
  totalGames: number;
  analyzedGames: number;
  unanalyzedGames: number;
  analyzedMoves: number;
}

export interface ConversionSplit {
  color: Color;
  label: 'White' | 'Black';
  analyzedGames: number;
  winAdvGames: number;
  wins: number;
  conversionPct: number | null;
  cleanWins: number;
  immediateWins: number;
}

export interface ConversionExample {
  gameRecordId: string;
  opponent: string;
  date: number;
  color: Color;
  opening: string;
  result: GameResult;
  /** Position where the player first reached +2.00, labelled with the move that created it. */
  reachedLabel: string;
  /** Ply to open on the board: 1-based, or 0 for the starting position. */
  reachedPly: number;
  evalAtReach: number;
  note: string;
}

export interface ConversionFailureKind {
  key: string;
  label: string;
  count: number;
  examples: ConversionExample[];
}

export interface EndgameTypeStats {
  key: string;
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number | null;
  analyzedGames: number;
  winAdvGames: number;
  winAdvWins: number;
  conversionPct: number | null;
}

export interface EndgameStats {
  /** Games that reached a material endgame: 13 or fewer points of non-pawn material after move 12. */
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number | null;
  /** Analyzed games where the player reached +2.00 or a forced mate, in any phase. */
  upGames: number;
  upWins: number;
  upDraws: number;
  /** Endgame Conversion Rate: upWins / upGames × 100. */
  conversionPct: number | null;
  /** Wins where the player kept at least +2.00 after each of five further player moves. */
  cleanWins: number;
  /** All other wins: fewer than five held player moves, or the lead dropped below +2.00. */
  immediateWins: number;
  /** Wins where the opponent made a mistake or blunder right after +2.00 was reached. Can overlap clean and short wins. */
  opponentAssistedWins: number;
  failedConversions: number;
  /** Games with usable engine evaluations. Unanalyzed games are excluded from conversion. */
  analyzedGames: number;
  byColor: { w: ConversionSplit; b: ConversionSplit };
  failures: ConversionFailureKind[];
  types: EndgameTypeStats[];
  conversionExamples: ConversionExample[];
  downGames: number;
  downWins: number;
  downDraws: number;
  savePct: number | null;
  acpl: number | null;
  analyzedEndgameMoves: number;
}

export interface RadarPoint {
  key: string;
  label: string;
  /** 0-100, or null when the sample cannot support the metric yet. */
  value: number | null;
  detail: string;
  raw: string;
  sample: string;
}

export interface PsychologyTile {
  key: string;
  label: string;
  value: string;
  detail: string;
  sample: string;
  tone: 'good' | 'warn' | 'bad' | 'neutral';
}

export interface BrilliantExample {
  gameRecordId: string;
  opponent: string;
  date: number;
  opening: string;
  color: Color;
  ply: number;
  san: string;
  moveNumber: number;
  evalAfter: number;
  cpl: number;
  url?: string;
}

export interface TacticalStats {
  playerMoves: number;
  captures: number;
  checks: number;
  forks: number;
  pins: number;
  skewers: number;
  promotions: number;
  earlyQueenMoves: number;
  advancedPawnMoves: number;
  castlesKingside: number;
  castlesQueenside: number;
  gamesWithCastle: number;
  matingPatterns: { name: string; count: number }[];
  analysis: {
    games: number;
    moves: number;
    blunderRate: number | null;
    mistakeRate: number | null;
    inaccuracyRate: number | null;
    bestMoveRate: number | null;
    brilliantMoves: number;
    brilliantExamples: BrilliantExample[];
    sacrificeMoves: number;
    missedMates: number;
    acpl: number;
    accuracy: number;
  };
  strengths: Insight[];
  weaknesses: Insight[];
}

export interface RivalOpening {
  name: string;
  games: number;
  scorePct: number;
}

export interface RivalRow {
  key: string;
  opponent: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  firstDate: number | null;
  lastDate: number | null;
  openings: RivalOpening[];
  gameRecordIds: string[];
}

export interface ScoutSample {
  games: number;
  totalAccountGames: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  analyzedGames: number;
  analyzedMoves: number;
  whiteGames: number;
  blackGames: number;
  firstDate: number | null;
  lastDate: number | null;
  tcCounts: Record<TimeClass, number>;
  clockedMoves: number;
  gamesWithClocks: number;
}

export interface ScoutData {
  sample: ScoutSample;
  overview: {
    predictability: { value: number | null; topShare: number | null; positions: number; playerMoves: number };
    repetitiveness: { topFamily: string | null; share: number | null; distinctFamilies: number; limited: boolean };
    style: StyleIndex[];
    strengths: Insight[];
    weaknesses: Insight[];
    advice: Advice[];
    recommendations: BeatRecommendations;
    tendencies: { label: string; value: string; detail: string }[];
  };
  phases: PhaseReport;
  psychology: {
    radar: RadarPoint[];
    tiles: PsychologyTile[];
  };
  openings: {
    variations: OpeningRow[];
    families: OpeningRow[];
    gambits: OpeningRow[];
    traps: TrapRow[];
    counters: CounterRow[];
  };
  tactics: TacticalStats;
  endgames: EndgameStats;
  rivals: {
    frequent: RivalRow[];
    toughest: RivalRow[];
    all: RivalRow[];
  };
}

export interface ScoutScanProgress {
  /** Estimated completion, 0 to 100. */
  progress: number;
  /** Short status label shown next to the scan progress bar. */
  stage: string;
}
