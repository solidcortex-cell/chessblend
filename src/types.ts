export type Platform = 'chesscom' | 'lichess' | 'pgn';
export type Color = 'w' | 'b';
export type GameResult = 'win' | 'loss' | 'draw';
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'correspondence' | 'other';
export type Termination = 'checkmate' | 'resignation' | 'timeout' | 'draw' | 'abandoned' | 'other';

export const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'other'];

export interface RawGame {
  /** Stable per-platform identifier. */
  id: string;
  platform: Platform;
  url?: string;
  opponent: string;
  opponentRating?: number;
  playerColor: Color;
  playerRating?: number;
  result: GameResult;
  date: number;
  timeControl: string;
  timeClass: TimeClass;
  eco?: string;
  opening?: string;
  termination: Termination;
  moves: string[];
  ucis?: string[];
  startFen?: string;
  /** Seconds left on the mover's clock after each ply; null when unknown. */
  clocks?: (number | null)[];
  initialClock?: number;
  increment?: number;
  rated?: boolean;
}

export type MoveClass = 'brilliant' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export interface PhaseAnalysis {
  moves: number;
  acpl: number;
  accuracy: number;
  /** Estimated Elo for moves in this phase, or null when the phase has no moves. */
  estElo: number | null;
}

export interface MoveAssessment {
  ply: number;
  uci: string;
  san: string;
  cpl: number;
  cls: MoveClass;
  /** Centipawns from the mover's point of view before and after the move. */
  evalBefore: number;
  evalAfter: number;
  sacrifice: boolean;
}

export interface ColorAnalysis {
  moves: number;
  acpl: number;
  accuracy: number;
  estElo: number;
  blunders: number;
  mistakes: number;
  inaccuracies: number;
  brilliants: number;
  bestMoves: number;
}

export interface GameAnalysis {
  version: number;
  depth: number;
  analyzedAt: number;
  /** Evaluation after each position (0..n plies), in centipawns for the side to move. Mates are +/-10000. */
  evals: number[];
  /** Best move UCI from each position; '' for terminal positions. */
  bestMoves: string[];
  /** Top engine move UCIs from each position (up to 5), when available. */
  topMoves?: string[][];
  assessments: { w: MoveAssessment[]; b: MoveAssessment[] };
  summary: { w: ColorAnalysis; b: ColorAnalysis };
  /** Phase summaries are optional so older stored analyses still load. */
  phases?: { w: Record<GamePhase, PhaseAnalysis>; b: Record<GamePhase, PhaseAnalysis> };
}

export interface StoredGame extends RawGame {
  recordId: string;
  accountId: string;
  importedAt: number;
  analysis?: GameAnalysis;
}

export interface AccountCounts {
  imported: number;
  skipped: number;
  duplicates: number;
  variantsSkipped: number;
}

export interface PlayerAccount {
  id: string;
  platform: Platform;
  username: string;
  displayName: string;
  title?: string;
  avatar?: string;
  profileUrl?: string;
  importedAt: number;
  updatedAt: number;
  games: StoredGame[];
  counts: AccountCounts;
  warnings?: string[];
}

export interface AccountMeta extends Omit<PlayerAccount, 'games'> {}

export interface BlendAccountWeight {
  accountId: string;
  percent: number;
}

export interface BlendLegendWeight {
  legendId: string;
  percent: number;
}

export interface BlendConfig {
  /** Optional custom name chosen by the user for this blend. */
  name?: string;
  accounts: BlendAccountWeight[];
  /** Historical players mixed into the blend. Their signature lines feed the opening book. */
  legends?: BlendLegendWeight[];
  tcInfluence: Record<TimeClass, number>;
}

export interface SavedBot {
  id: string;
  name: string;
  config: BlendConfig;
  createdAt: number;
}

export interface AppSettings {
  sound: boolean;
  animations: boolean;
  coordinates: boolean;
  /** Show move quality icons above pieces during matches. */
  evalSymbols: boolean;
  /** Show live accuracy meters beside players and bots during matches. */
  accuracyMeters: boolean;
  /** Show the position factor panel beside the board. */
  positionFactors: boolean;
  /** Show the short surface idea in the move explanation bar. */
  surfaceIdea: boolean;
  /** Show the detailed deeper idea in the move explanation bar. */
  deeperIdea: boolean;
  /** Show the tactics finder panel in the move explanation bar. Stays on after moves. */
  tacticsIdea: boolean;
  /** Show the threats panel in the move explanation bar. Stays on after moves. */
  threatsIdea: boolean;
  autoAnalyze: boolean;
  analysisDepth: 8 | 10 | 12;
  botThink: 'realistic' | 'quick';
}

export interface GameFilter {
  from: string;
  to: string;
  color: 'all' | 'w' | 'b';
  timeClasses: TimeClass[];
}

export interface ScoutPreset {
  id: string;
  name: string;
  accountId: string;
  filter: GameFilter;
  createdAt: number;
}

export const DEFAULT_TC_INFLUENCE: Record<TimeClass, number> = {
  bullet: 100,
  blitz: 100,
  rapid: 100,
  classical: 100,
  correspondence: 100,
  other: 60,
};

export const DEFAULT_SETTINGS: AppSettings = {
  sound: true,
  animations: true,
  coordinates: true,
  evalSymbols: true,
  accuracyMeters: true,
  positionFactors: true,
  surfaceIdea: true,
  deeperIdea: true,
  tacticsIdea: false,
  threatsIdea: false,
  autoAnalyze: true,
  analysisDepth: 8,
  botThink: 'realistic',
};

export const EMPTY_FILTER: GameFilter = {
  from: '',
  to: '',
  color: 'all',
  timeClasses: [...TIME_CLASSES],
};

export function defaultBlendConfig(accounts: PlayerAccount[] = []): BlendConfig {
  return {
    accounts: accounts.slice(0, 6).map((a) => ({ accountId: a.id, percent: 100 })),
    legends: [],
    tcInfluence: { ...DEFAULT_TC_INFLUENCE },
  };
}
