import type { Color, TimeClass } from '../../types';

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

export interface EndgameStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number | null;
  upGames: number;
  upWins: number;
  upDraws: number;
  conversionPct: number | null;
  downGames: number;
  downWins: number;
  downDraws: number;
  savePct: number | null;
  equalGames: number;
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
