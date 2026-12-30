import { Chess } from 'chess.js';
import type {
  Color,
  ColorAnalysis,
  GameAnalysis,
  GameFilter,
  PlayerAccount,
  StoredGame,
  TimeClass,
  Termination,
} from '../types';
import { moveAccuracy, summarizeGameElo } from './analysis';
import {
  PIECE_NAMES,
  PIECE_VALUES,
  clamp,
  formatPct,
  materialBalance,
  scoreOf,
  totalNonPawnMaterial,
  type ReplayResult,
} from './chess';
import { isGambitName, openingFamily, openingVariation } from './openings';
import { filterGames } from './blend';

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

function pct(numerator: number, denominator: number): number | null {
  return denominator > 0 ? (numerator / denominator) * 100 : null;
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
}

function resultLine(w: number, d: number, l: number): string {
  return `${w}W ${d}D ${l}L`;
}

/** Return the pinned/skewered geometry currently on the board for `color`. */
function pinSkewers(chess: Chess, color: Color): { pins: Set<string>; skewers: Set<string> } {
  const pins = new Set<string>();
  const skewers = new Set<string>();
  const board = chess.board();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece || piece.color !== color || !['b', 'r', 'q'].includes(piece.type)) continue;
      for (const [df, dr] of dirs) {
        const ray: { f: number; r: number }[] = [];
        let cf = f + df;
        let cr = r + dr;
        while (cf >= 0 && cf < 8 && cr >= 0 && cr < 8) {
          ray.push({ f: cf, r: cr });
          cf += df;
          cr += dr;
        }
        const occupied = ray.map((p) => board[p.r][p.f]).filter(Boolean) as NonNullable<(typeof board)[number][number]>[];
        if (occupied.length < 2) continue;
        const front = occupied[0];
        const back = occupied[1];
        if (front.color === color || back.color === color) continue;
        if (front.type === 'k') continue;
        if (back.type === 'k' || PIECE_VALUES[front.type] < PIECE_VALUES[back.type]) {
          pins.add(`${front.square}:${back.square}:${front.type}:${back.type}`);
        } else if (PIECE_VALUES[front.type] > PIECE_VALUES[back.type]) {
          skewers.add(`${front.square}:${back.square}:${front.type}:${back.type}`);
        }
      }
    }
  }
  return { pins, skewers };
}

function isSmothered(chess: Chess, kingSquare: string, kingColor: Color): boolean {
  const files = 'abcdefgh';
  const file = files.indexOf(kingSquare[0]);
  const rank = Number(kingSquare[1]);
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (!df && !dr) continue;
      const nf = file + df;
      const nr = rank + dr;
      if (nf < 0 || nf > 7 || nr < 1 || nr > 8) continue;
      const sq = `${files[nf]}${nr}`;
      const piece = chess.get(sq as any);
      if (!piece || piece.color !== kingColor) return false;
    }
  }
  return true;
}

function matingPatternName(chess: Chess, move: any, playerColor: Color): string {
  const mover = (move.promotion ?? move.piece) as keyof typeof PIECE_NAMES;
  const defender: Color = playerColor === 'w' ? 'b' : 'w';
  const king = chess.findPiece({ type: 'k', color: defender })[0];
  if (mover === 'n' && king && isSmothered(chess, king, defender)) return 'Smothered mate';
  const homeRank = defender === 'w' ? '1' : '8';
  if ((mover === 'r' || mover === 'q') && king && king[1] === homeRank) return 'Back-rank mate';
  return `${PIECE_NAMES[mover]} mate`;
}

interface ScanResult {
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
  castleGames: Set<string>;
  castlesByGame: Map<string, 'k' | 'q' | 'none'>;
  matingPatterns: Map<string, number>;
  endgamePlayerMoves: number;
  endgameStart: { reached: boolean; up: boolean; down: boolean; equal: boolean };
  pieceMoveCounts: Record<string, number>;
  promotionMoves: number;
}

function scanGame(game: StoredGame): ScanResult {
  const playerColor = game.playerColor;
  const res: ScanResult = {
    playerMoves: 0,
    captures: 0,
    checks: 0,
    forks: 0,
    pins: 0,
    skewers: 0,
    promotions: 0,
    earlyQueenMoves: 0,
    advancedPawnMoves: 0,
    castlesKingside: 0,
    castlesQueenside: 0,
    castleGames: new Set(),
    castlesByGame: new Map(),
    matingPatterns: new Map(),
    endgamePlayerMoves: 0,
    endgameStart: { reached: false, up: false, down: false, equal: false },
    pieceMoveCounts: {},
    promotionMoves: 0,
  };
  let chess: Chess;
  try {
    chess = new Chess(game.startFen || undefined);
  } catch {
    return res;
  }
  for (let i = 0; i < game.moves.length; i++) {
    const before = game.startFen || i > 0 ? pinSkewers(chess, playerColor) : { pins: new Set<string>(), skewers: new Set<string>() };
    let move: any;
    try {
      move = chess.move(game.moves[i]);
    } catch {
      break;
    }
    const isPlayer = move.color === playerColor;
    if (isPlayer) {
      res.playerMoves++;
      res.pieceMoveCounts[move.promotion ?? move.piece] = (res.pieceMoveCounts[move.promotion ?? move.piece] ?? 0) + 1;
      if (move.captured) res.captures++;
      if (chess.isCheck()) res.checks++;
      if (move.isKingsideCastle()) {
        res.castlesKingside++;
        res.castleGames.add(game.recordId);
        res.castlesByGame.set(game.recordId, 'k');
      } else if (move.isQueensideCastle()) {
        res.castlesQueenside++;
        res.castleGames.add(game.recordId);
        res.castlesByGame.set(game.recordId, 'q');
      }
      if (move.promotion) {
        res.promotions++;
        res.promotionMoves++;
      }
      const playerMoveNumber = Math.ceil((i + 1) / 2);
      if (move.piece === 'q' && !move.promotion && playerMoveNumber <= 6) res.earlyQueenMoves++;
      if (move.piece === 'p' && !move.promotion) {
        const destRank = Number(move.to[1]);
        if ((playerColor === 'w' && destRank >= 5) || (playerColor === 'b' && destRank <= 4)) res.advancedPawnMoves++;
      }

      // Forks: moved piece attacks at least two opposing non-pawn pieces
      // whose combined value covers the attacker.
      const targets: number[] = [];
      for (const row of chess.board()) {
        for (const sq of row) {
          if (!sq || sq.color === playerColor || sq.type === 'p' || sq.type === 'k') continue;
          if (chess.attackers(sq.square, playerColor).includes(move.to)) targets.push(PIECE_VALUES[sq.type]);
        }
      }
      const movedValue = PIECE_VALUES[(move.promotion ?? move.piece) as keyof typeof PIECE_VALUES];
      if (targets.length >= 2 && targets.reduce((s, v) => s + v, 0) >= movedValue) res.forks++;

      const after = pinSkewers(chess, playerColor);
      for (const key of after.pins) if (!before.pins.has(key)) res.pins++;
      for (const key of after.skewers) if (!before.skewers.has(key)) res.skewers++;

      if (chess.isCheckmate()) {
        const name = matingPatternName(chess, move, playerColor);
        res.matingPatterns.set(name, (res.matingPatterns.get(name) ?? 0) + 1);
      }
    }

    if (!res.endgameStart.reached && totalNonPawnMaterial(chess.fen()) <= 13 && (i >= 23 || i === 0)) {
      res.endgameStart.reached = true;
      const whiteBalance = materialBalance(chess.fen());
      const balance = playerColor === 'w' ? whiteBalance : -whiteBalance;
      if (balance >= 2) res.endgameStart.up = true;
      else if (balance <= -2) res.endgameStart.down = true;
      else res.endgameStart.equal = true;
    }
    if (res.endgameStart.reached && isPlayer) res.endgamePlayerMoves++;
  }
  if (!res.castlesByGame.has(game.recordId) && res.playerMoves > 0) res.castlesByGame.set(game.recordId, 'none');
  return res;
}

export interface ScoutScanProgress {
  /** Estimated completion, 0 to 100. */
  progress: number;
  /** Short status label shown next to the scan progress bar. */
  stage: string;
}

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
  const scanTotals: ScanResult = {
    playerMoves: 0,
    captures: 0,
    checks: 0,
    forks: 0,
    pins: 0,
    skewers: 0,
    promotions: 0,
    earlyQueenMoves: 0,
    advancedPawnMoves: 0,
    castlesKingside: 0,
    castlesQueenside: 0,
    castleGames: new Set(),
    castlesByGame: new Map(),
    matingPatterns: new Map(),
    endgamePlayerMoves: 0,
    endgameStart: { reached: false, up: false, down: false, equal: false },
    pieceMoveCounts: {},
    promotionMoves: 0,
  };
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
  let clockedMoves = 0;
  let troubleMoves = 0;
  let gamesWithClocks = 0;
  let timeoutLosses = 0;
  let resignationLosses = 0;
  let checkmateLosses = 0;
  let otherLosses = 0;
  let losses = 0;
  const terminationCounts: Record<Termination, number> = {
    checkmate: 0,
    resignation: 0,
    timeout: 0,
    draw: 0,
    abandoned: 0,
    other: 0,
  };
  for (const game of games) {
    terminationCounts[game.termination]++;
    if (game.result === 'loss') {
      losses++;
      if (game.termination === 'timeout') timeoutLosses++;
      else if (game.termination === 'resignation') resignationLosses++;
      else if (game.termination === 'checkmate') checkmateLosses++;
      else otherLosses++;
    }
    if (!game.clocks || !game.initialClock || game.initialClock <= 0) continue;
    let anyClock = false;
    for (let i = 0; i < game.moves.length; i++) {
      if ((i % 2 === 0 ? 'w' : 'b') !== game.playerColor) continue;
      const remain = game.clocks[i];
      if (remain === null || remain === undefined) continue;
      anyClock = true;
      clockedMoves++;
      if (remain < 0.2 * game.initialClock) troubleMoves++;
    }
    if (anyClock) gamesWithClocks++;
  }
  const timeTroubleRate = pct(troubleMoves, clockedMoves);
  const timeoutRate = pct(timeoutLosses, totalGames) ?? 0;
  const resignationRateOfLosses = pct(resignationLosses, losses);

  // Losing streaks and recovery after a loss, in chronological order.
  const ordered = [...games].sort((a, b) => (a.date || 0) - (b.date || 0) || a.recordId.localeCompare(b.recordId));
  let currentStreak = 0;
  let longestStreak = 0;
  let streakRuns3 = 0;
  let recoverySum = 0;
  let recoveryN = 0;
  for (let i = 0; i < ordered.length; i++) {
    const g = ordered[i];
    if (g.result === 'loss') {
      currentStreak++;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
    } else {
      if (currentStreak >= 3) streakRuns3++;
      currentStreak = 0;
    }
    if (i > 0 && ordered[i - 1].result === 'loss') {
      recoverySum += scoreOf(g.result);
      recoveryN++;
    }
  }
  if (currentStreak >= 3) streakRuns3++;
  const recoveryRaw = recoveryN > 0 ? (recoverySum / recoveryN) * 100 : null;

  /* ---------------- engine-based metrics ---------------- */
  yield { progress: 92, stage: 'Building insights' };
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
      const beforeAcc = average(list.slice(0, firstBlunderIdx).map((a) => moveAccuracy(a.evalBefore, a.evalAfter)));
      const afterAcc = average(list.slice(firstBlunderIdx + 1, firstBlunderIdx + 7).map((a) => moveAccuracy(a.evalBefore, a.evalAfter)));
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

  yield { progress: 96, stage: 'Building insights' };
  const blunderRate = classifiedMoves ? blunders / classifiedMoves : null;
  const mistakeRate = classifiedMoves ? mistakes / classifiedMoves : null;
  const inaccuracyRate = classifiedMoves ? inaccuracies / classifiedMoves : null;
  const bestMoveRate = classifiedMoves ? bestMoves / classifiedMoves : null;

  /* ---------------- psychology radar and tiles ---------------- */
  const stabilityValue = stabilitySd !== null ? clamp(100 - stabilitySd / 4, 0, 100) : null;
  const tiltValue = tiltDrop !== null ? clamp(100 - tiltDrop * 2.5, 0, 100) : null;
  const recoveryValue = recoveryRaw;
  const clockComposure =
    clockedMoves > 0 || totalGames > 0
      ? clamp(100 - ((timeTroubleRate ?? 0) * 0.7 + timeoutRate * 1.2), 0, 100)
      : null;
  // With games but no losses there is nothing to resign, so fighting spirit is 100.
  // With no games in the sample it is unknown (null), never a fabricated 100.
  const fightingSpirit =
    totalGames === 0 ? null : resignationRateOfLosses !== null ? clamp(100 - resignationRateOfLosses, 0, 100) : 100;
  const streakResistance = totalGames > 0 ? clamp(100 - longestStreak * 20, 0, 100) : null;

  const radar: RadarPoint[] = [
    {
      key: 'stability',
      label: 'Stability',
      value: stabilityValue,
      raw: stabilitySd !== null ? `±${Math.round(stabilitySd)} Elo spread` : 'Needs engine analysis',
      detail:
        stabilitySd !== null
          ? `Less variation between games means a higher score. Standard deviation of game estimates is ${Math.round(stabilitySd)} Elo around a ${Math.round(stabilityMean ?? 0)} mean. 400 Elo spread = 0.`
          : 'Run background analysis on at least two games to measure game-to-game stability.',
      sample: `${analyzed.length} analyzed game${analyzed.length === 1 ? '' : 's'}`,
    },
    {
      key: 'tilt',
      label: 'Tilt resistance',
      value: tiltValue,
      raw: tiltDrop !== null ? `${tiltDrop.toFixed(1)} accuracy pts lost after a blunder` : 'Needs engine analysis',
      detail:
        tiltDrop !== null
          ? `Average move accuracy after the first blunder in a game, compared with accuracy before it. A 10-point accuracy drop = 75.`
          : 'Needs at least two player moves after a first blunder in analyzed games.',
      sample: `${tiltSamples.length} analyzed game${tiltSamples.length === 1 ? '' : 's'} with a first blunder`,
    },
    {
      key: 'recovery',
      label: 'Recovery',
      value: recoveryValue,
      raw: recoveryRaw !== null ? `${recoveryRaw.toFixed(0)}% score after a loss` : 'No games after a loss',
      detail: 'Points scored in the game immediately after a loss, in chronological order. 100 = won every bounce-back game.',
      sample: `${recoveryN} game${recoveryN === 1 ? '' : 's'} played after a loss`,
    },
    {
      key: 'clock',
      label: 'Clock composure',
      value: clockComposure,
      raw:
        timeTroubleRate !== null
          ? `${timeTroubleRate.toFixed(1)}% of clocked moves under 20% time; ${timeoutLosses} timeout${timeoutLosses === 1 ? '' : 's'}`
          : 'No clock data',
      detail: 'Starts at 100 and drops with time-trouble moves and losses on time. Lower means more clock pressure.',
      sample: `${clockedMoves} clocked player move${clockedMoves === 1 ? '' : 's'} across ${gamesWithClocks} game${gamesWithClocks === 1 ? '' : 's'}`,
    },
    {
      key: 'fight',
      label: 'Fighting spirit',
      value: fightingSpirit,
      raw: resignationRateOfLosses !== null ? `${resignationRateOfLosses.toFixed(0)}% of losses ended by resignation` : 'No losses in sample',
      detail: '100 minus the share of losses that ended by resignation. Checkmates and timeouts are not counted as resignations.',
      sample: `${losses} loss${losses === 1 ? '' : 'es'} in sample`,
    },
    {
      key: 'streaks',
      label: 'Streak resistance',
      value: streakResistance,
      raw: totalGames > 0 ? `Longest losing run: ${longestStreak} · ${streakRuns3} run${streakRuns3 === 1 ? '' : 's'} of 3+` : 'No games',
      detail: 'Starts at 100 and loses 20 points per consecutive loss in the longest losing streak.',
      sample: `${totalGames} game${totalGames === 1 ? '' : 's'} in chronological order`,
    },
  ];

  const tiles: PsychologyTile[] = [
    {
      key: 'stability',
      label: 'Stability',
      value: stabilitySd !== null ? `${Math.round(stabilityMean ?? 0)} ± ${Math.round(stabilitySd)}` : 'Pending',
      detail: 'Mean estimated game Elo ± standard deviation across analyzed games.',
      sample: `${analyzed.length} analyzed game${analyzed.length === 1 ? '' : 's'}`,
      tone: stabilitySd !== null ? (stabilityValue! >= 70 ? 'good' : stabilityValue! >= 45 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'tilt',
      label: 'Tilt under pressure',
      value: tiltDrop !== null ? `${tiltDrop.toFixed(1)} acc. pts` : 'Pending',
      detail: 'Average accuracy lost on the next moves after the first blunder in a game.',
      sample: `${tiltSamples.length} game${tiltSamples.length === 1 ? '' : 's'}`,
      tone: tiltDrop !== null ? (tiltDrop <= 4 ? 'good' : tiltDrop <= 12 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'recovery',
      label: 'Recovery',
      value: recoveryRaw !== null ? `${recoveryRaw.toFixed(0)}%` : '—',
      detail: 'Score in the game immediately after a loss.',
      sample: `${recoveryN} bounce-back game${recoveryN === 1 ? '' : 's'}`,
      tone: recoveryRaw !== null ? (recoveryRaw >= 60 ? 'good' : recoveryRaw >= 40 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'trouble',
      label: 'Time trouble',
      value: timeTroubleRate !== null ? `${timeTroubleRate.toFixed(1)}%` : '—',
      detail: 'Share of clocked player moves made with under 20% of the initial clock remaining.',
      sample: `${clockedMoves} clocked move${clockedMoves === 1 ? '' : 's'} · ${gamesWithClocks} game${gamesWithClocks === 1 ? '' : 's'}`,
      tone: timeTroubleRate !== null ? (timeTroubleRate <= 8 ? 'good' : timeTroubleRate <= 20 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'timeouts',
      label: 'Timeouts',
      value: `${timeoutLosses}`,
      detail: 'Losses on time divided by all games in the sample.',
      sample: `${timeoutRate.toFixed(1)}% of ${totalGames} game${totalGames === 1 ? '' : 's'}`,
      tone: timeoutLosses === 0 ? 'good' : timeoutLosses <= 1 ? 'warn' : 'bad',
    },
    {
      key: 'resignations',
      label: 'Resignations',
      value: resignationRateOfLosses !== null ? `${resignationRateOfLosses.toFixed(0)}%` : '—',
      detail: 'Share of losses that ended by resignation (denominator: losses only).',
      sample: `${resignationLosses} of ${losses} loss${losses === 1 ? '' : 'es'}`,
      tone: resignationRateOfLosses !== null ? (resignationRateOfLosses <= 40 ? 'good' : resignationRateOfLosses <= 70 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'streaks',
      label: 'Losing streaks',
      value: `${longestStreak}`,
      detail: 'Longest run of consecutive losses; second number is runs of three or more losses.',
      sample: `${streakRuns3} run${streakRuns3 === 1 ? '' : 's'} of 3+ in ${totalGames} game${totalGames === 1 ? '' : 's'}`,
      tone: longestStreak <= 1 ? 'good' : longestStreak === 2 ? 'warn' : 'bad',
    },
  ];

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

  const shareOfMoves = (n: number) => (playerMovesAll > 0 ? n / playerMovesAll : 0);
  const scorePct = ((sampleWdl.win + 0.5 * sampleWdl.draw) / Math.max(1, totalGames)) * 100;
  const aggressionValue =
    playerMovesAll > 0
      ? Math.round(clamp((shareOfMoves(scanTotals.captures) / 0.2) * 0.35 + (shareOfMoves(scanTotals.checks) / 0.1) * 0.35 + (shareOfMoves(scanTotals.advancedPawnMoves) / 0.12) * 0.3, 0, 1) * 100)
      : null;
  const tacticsValue =
    playerMovesAll > 0
      ? Math.round(clamp(shareOfMoves(scanTotals.forks + scanTotals.pins + scanTotals.skewers) / 0.06, 0, 1) * 100)
      : null;
  const consistencyValue =
    classifiedMoves > 0
      ? Math.round(clamp(0.5 * (scorePct / 100) + 0.5 * (1 - (blunderRate ?? 0) / 0.06), 0, 1) * 100)
      : Math.round(clamp(scorePct / 100, 0, 1) * 100);
  const endgameValue = playerMovesAll > 0 ? Math.round(clamp(scanTotals.endgamePlayerMoves / playerMovesAll / 0.35, 0, 1) * 100) : null;
  const level = (value: number | null): 'high' | 'medium' | 'low' | 'unknown' =>
    value === null ? 'unknown' : value >= 67 ? 'high' : value >= 34 ? 'medium' : 'low';
  const style: StyleIndex[] = [
    {
      key: 'aggression',
      label: 'Aggression',
      value: aggressionValue,
      description: 'Captures, checks and advanced pawn moves per player move, scaled to 0-100.',
      explanation:
        level(aggressionValue) === 'unknown'
          ? 'Not enough replayed moves to measure aggression yet.'
          : level(aggressionValue) === 'high'
            ? 'High aggression: this player attacks often with captures, checks and pawn advances.'
            : level(aggressionValue) === 'medium'
              ? 'Moderate aggression: this player mixes attacking moves with quieter, positional play.'
              : 'Low aggression: this player rarely forces the game with captures, checks or pawn advances.',
      sample: `${scanTotals.captures} captures, ${scanTotals.checks} checks, ${scanTotals.advancedPawnMoves} advanced pawn moves in ${playerMovesAll} player moves`,
    },
    {
      key: 'tactics',
      label: 'Tacticality',
      value: tacticsValue,
      description: 'New forks, pins and skewers created per player move, scaled to 0-100.',
      explanation:
        level(tacticsValue) === 'unknown'
          ? 'Not enough replayed moves to measure tacticality yet.'
          : level(tacticsValue) === 'high'
            ? 'High tacticality: this player often creates forks, pins and skewers.'
            : level(tacticsValue) === 'medium'
              ? 'Moderate tacticality: this player creates some tactical motifs, but not in every game.'
              : 'Low tacticality: this player rarely creates new forks, pins or skewers.',
      sample: `${scanTotals.forks} forks, ${scanTotals.pins} new pins, ${scanTotals.skewers} new skewers in ${playerMovesAll} player moves`,
    },
    {
      key: 'consistency',
      label: 'Consistency',
      value: consistencyValue,
      description: 'Combines score rate with avoidance of engine-classified blunders. Without engine analysis it falls back to score rate only.',
      explanation:
        level(consistencyValue) === 'high'
          ? classifiedMoves > 0
            ? 'High consistency: results are steady and blunders are rare.'
            : 'High consistency: results are steady in this sample. Run engine analysis to add the blunder check.'
          : level(consistencyValue) === 'medium'
            ? classifiedMoves > 0
              ? 'Moderate consistency: results are fair, with some blunders or score swings.'
              : 'Moderate consistency: results are fair in this sample. Run engine analysis to add the blunder check.'
            : classifiedMoves > 0
              ? 'Low consistency: results swing and blunders are common in this sample.'
              : 'Low consistency: results are weak in this sample. Run engine analysis to add the blunder check.',
      sample: classifiedMoves > 0 ? `${classifiedMoves} analyzed player moves; score ${scorePct.toFixed(0)}%` : `Score only: ${totalGames} games (run analysis for the blunder component)`,
    },
    {
      key: 'endgame',
      label: 'Endgame frequency',
      value: endgameValue,
      description: 'Share of the player\'s moves played after the position became an endgame (13 or fewer non-pawn points), scaled to 0-100.',
      explanation:
        level(endgameValue) === 'unknown'
          ? 'Not enough replayed moves to measure endgame frequency yet.'
          : level(endgameValue) === 'high'
            ? 'High endgame frequency: many of this player\'s moves come in endgames, so expect long games.'
            : level(endgameValue) === 'medium'
              ? 'Moderate endgame frequency: some games reach an endgame, while others finish earlier.'
              : 'Low endgame frequency: most games finish before an endgame.',
      sample: `${scanTotals.endgamePlayerMoves} of ${playerMovesAll} player moves came in endgames; ${endgame.games} games reached one`,
    },
  ];

  /* ---------------- insights and advice ---------------- */
  const strengths: Insight[] = [];
  const weaknesses: Insight[] = [];
  const advice: Advice[] = [];
  const weakestFamily = [...families].filter((r) => r.games >= 4).sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)[0];
  const strongestFamily = [...families].filter((r) => r.games >= 4).sort((a, b) => b.scorePct - a.scorePct || b.games - a.games)[0];

  if (strongestFamily && strongestFamily.scorePct >= 60) {
    strengths.push({
      title: `Comfortable in ${strongestFamily.family}`,
      detail: `Scores ${strongestFamily.scorePct.toFixed(0)}% with ${strongestFamily.color === 'w' ? 'White' : 'Black'} (${resultLine(strongestFamily.wins, strongestFamily.draws, strongestFamily.losses)}).`,
      tone: 'positive',
    });
  }
  if (endgame.upGames >= 3 && (endgame.conversionPct ?? 0) >= 67) {
    strengths.push({
      title: 'Converts endgame edges',
      detail: `Won ${endgame.upWins} of ${endgame.upGames} games that reached an endgame with a lead of at least two pawns (${endgame.conversionPct!.toFixed(0)}%).`,
      tone: 'positive',
    });
  }
  if (endgame.downGames >= 3 && (endgame.savePct ?? 0) >= 50) {
    strengths.push({
      title: 'Fights in worse endgames',
      detail: `Saved ${endgame.downWins + endgame.downDraws} of ${endgame.downGames} endgames entered at least two pawns down (${endgame.savePct!.toFixed(0)}%).`,
      tone: 'positive',
    });
  }
  if (classifiedMoves >= 20 && blunderRate !== null && blunderRate <= 0.03) {
    strengths.push({
      title: 'Low blunder rate',
      detail: `${(blunderRate * 100).toFixed(1)}% of analyzed moves were Stockfish-classified blunders (${blunders} of ${classifiedMoves}).`,
      tone: 'positive',
    });
  }
  if (brilliantMoves >= 2) {
    strengths.push({
      title: 'Finds engine-verified sacrifices',
      detail: `${brilliantMoves} brilliant moves in ${analyzed.length} analyzed games: sound sacrifices where Stockfish keeps the player winning.`,
      tone: 'positive',
    });
  }
  if (recoveryN >= 3 && recoveryRaw !== null && recoveryRaw >= 60) {
    strengths.push({ title: 'Bounces back after losses', detail: `Scores ${recoveryRaw.toFixed(0)}% in the game immediately after a loss (n=${recoveryN}).`, tone: 'positive' });
  }
  if (clockedMoves >= 30 && timeTroubleRate !== null && timeTroubleRate <= 8) {
    strengths.push({ title: 'Manages the clock', detail: `Only ${timeTroubleRate.toFixed(1)}% of clocked moves were made under 20% time (n=${clockedMoves}).`, tone: 'positive' });
  }

  if (weakestFamily && weakestFamily.scorePct <= 35) {
    weaknesses.push({
      title: `Struggles in ${weakestFamily.family}`,
      detail: `Scores ${weakestFamily.scorePct.toFixed(0)}% in ${weakestFamily.games} games with ${weakestFamily.color === 'w' ? 'White' : 'Black'} (${resultLine(weakestFamily.wins, weakestFamily.draws, weakestFamily.losses)}).`,
      tone: 'negative',
    });
  }
  if (classifiedMoves >= 20 && blunderRate !== null && blunderRate >= 0.05) {
    weaknesses.push({
      title: 'Blunder-prone',
      detail: `${(blunderRate * 100).toFixed(1)}% of analyzed moves were blunders, ${mistakes} were mistakes and ${inaccuracies} were inaccuracies (n=${classifiedMoves} moves).`,
      tone: 'negative',
    });
  }
  if (clockedMoves >= 20 && timeTroubleRate !== null && timeTroubleRate >= 15) {
    weaknesses.push({
      title: 'Gets into time trouble',
      detail: `${timeTroubleRate.toFixed(1)}% of clocked moves were played with under 20% of the initial clock left (${troubleMoves} of ${clockedMoves} moves).`,
      tone: 'negative',
    });
  }
  if (timeoutLosses > 0) {
    weaknesses.push({ title: 'Loses on time', detail: `${timeoutLosses} of ${totalGames} games in the sample ended in a timeout loss.`, tone: 'negative' });
  }
  if (longestStreak >= 3) {
    weaknesses.push({
      title: 'Can go on losing runs',
      detail: `Longest losing streak is ${longestStreak} games; ${streakRuns3} separate run${streakRuns3 === 1 ? '' : 's'} of three or more losses.`,
      tone: 'negative',
    });
  }
  if (endgame.upGames >= 3 && endgame.conversionPct !== null && endgame.conversionPct < 50) {
    weaknesses.push({
      title: 'Misses endgame conversions',
      detail: `Won only ${endgame.upWins} of ${endgame.upGames} endgames entered at least two pawns up (${endgame.conversionPct.toFixed(0)}%).`,
      tone: 'negative',
    });
  }
  if (endgame.downGames >= 3 && endgame.savePct !== null && endgame.savePct < 25) {
    weaknesses.push({
      title: 'Rarely saves worse endgames',
      detail: `Scored in only ${endgame.downWins + endgame.downDraws} of ${endgame.downGames} endgames entered at least two pawns down (${endgame.savePct.toFixed(0)}%).`,
      tone: 'negative',
    });
  }
  if (recoveryN >= 3 && recoveryRaw !== null && recoveryRaw < 34) {
    weaknesses.push({ title: 'Slow to recover from a loss', detail: `Scores ${recoveryRaw.toFixed(0)}% right after a loss (n=${recoveryN}).`, tone: 'negative' });
  }
  if (classifiedMoves >= 20 && missedMates > 0) {
    weaknesses.push({ title: 'Missed forced mates', detail: `${missedMates} positions where Stockfish found a forced mate and the player chose another move (n=${classifiedMoves} analyzed moves).`, tone: 'negative' });
  }
  if (!strengths.length) {
    strengths.push({
      title: 'No standout strength yet',
      detail: totalGames < 5 ? `Only ${totalGames} game${totalGames === 1 ? '' : 's'} in this sample. Import more games for stable strengths.` : 'No strength rule triggered at the current sample size. Treat this as noise, not a verdict.',
      tone: 'info',
    });
  }
  if (!weaknesses.length) {
    weaknesses.push({
      title: 'No clear weakness in this sample',
      detail: totalGames < 5 ? `Only ${totalGames} game${totalGames === 1 ? '' : 's'} in this sample.` : 'No weakness rule triggered. Check the tabs for the underlying numbers and sample sizes.',
      tone: 'info',
    });
  }

  if (predictabilityValue !== null && predictabilityValue >= 0.6) {
    advice.push({
      title: 'Prepare against their main moves',
      detail: `They choose their most frequent move ${(predictabilityValue * 100).toFixed(0)}% of the time in repeated positions (n=${repeatedPositions} positions, ${shareWeight} move instances). Have a response ready in your main line.`,
    });
  }
  if (limited && topFamilyRow && topFamilyShare !== null) {
    advice.push({
      title: 'Take them out of their comfort zone',
      detail: `Their top opening family, ${topFamilyRow.family}, is ${(topFamilyShare * 100).toFixed(0)}% of all games in the sample (${topFamilyRow.games} of ${totalGames}). A sound sideline early can reach positions where they have less history.`,
    });
  }
  if (weakestFamily && weakestFamily.scorePct <= 40) {
    advice.push({
      title: `Invite ${weakestFamily.family}`,
      detail: `They score ${weakestFamily.scorePct.toFixed(0)}% there (${weakestFamily.wins}W ${weakestFamily.draws}D ${weakestFamily.losses}L, n=${weakestFamily.games}). The Openings tab lists the opponent replies that hurt them most.`,
    });
  }
  if (timeTroubleRate !== null && timeTroubleRate >= 15) {
    advice.push({
      title: 'Make the clock work against them',
      detail: `${timeTroubleRate.toFixed(0)}% of their clocked moves came with under 20% time left (n=${clockedMoves} moves). Keep pieces on and avoid simplifying into an easy draw.`,
    });
  }
  if (blunderRate !== null && blunderRate >= 0.05) {
    advice.push({
      title: 'Create forcing decisions',
      detail: `They blunder in ${(blunderRate * 100).toFixed(1)}% of analyzed moves (${blunders} of ${classifiedMoves}; ${analyzed.length} games analyzed). Tactical positions with several candidate moves are your best practical chance.`,
    });
  }
  if (endgame.upGames >= 3 && endgame.conversionPct !== null && endgame.conversionPct < 55) {
    advice.push({
      title: 'Offer an endgame escape hatch',
      detail: `When you are worse, steer toward an endgame: they converted only ${endgame.upWins} of ${endgame.upGames} endgames entered with a two-pawn lead (${endgame.conversionPct.toFixed(0)}%).`,
    });
  }
  if (!advice.length) {
    advice.push({
      title: 'More data will sharpen this plan',
      detail: totalGames < 8 ? `The sample is ${totalGames} game${totalGames === 1 ? '' : 's'}. Import more games and run engine analysis so the advice can use your rival's actual patterns.` : 'No specific plan is supported by the current sample. Review Openings, Tactics and Rivals for the closest edges.',
    });
  }

  const recommendedOpenings = [...families]
    .filter((row) => row.games >= 2)
    .sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)
    .slice(0, 3);
  const recommendedGambits = [...gambits]
    .sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)
    .slice(0, 3);
  const recommendations: BeatRecommendations = {
    responses: counters.slice(0, 3),
    openings: recommendedOpenings,
    gambits: recommendedGambits,
  };

  /* ---------------- tendencies and endgame engine metrics ---------------- */
  const piecePrefs = Object.entries(scanTotals.pieceMoveCounts).sort((a, b) => b[1] - a[1]);
  const pieceLabels: Record<string, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
  const topPiece = piecePrefs[0];
  const tendencies = [
    {
      label: 'Castling',
      value: `${pct(castleOutcome.kingside, Math.max(1, castleOutcome.kingside + castleOutcome.queenside + castleOutcome.none))?.toFixed(0) ?? '0'}% short`,
      detail: `${castleOutcome.kingside} kingside, ${castleOutcome.queenside} queenside, ${castleOutcome.none} games without castling (n=${castleOutcome.kingside + castleOutcome.queenside + castleOutcome.none}).`,
    },
    {
      label: 'Most-moved piece',
      value: topPiece ? `${pieceLabels[topPiece[0]] ?? topPiece[0]} · ${(100 * topPiece[1]) / Math.max(1, playerMovesAll) < 1 ? '<1' : ((100 * topPiece[1]) / Math.max(1, playerMovesAll)).toFixed(0)}%` : '—',
      detail: topPiece
        ? `${topPiece[1]} of ${playerMovesAll} player moves were made by this piece type. Next: ${piecePrefs.slice(1, 3).map(([k, v]) => `${pieceLabels[k] ?? k} ${((100 * v) / Math.max(1, playerMovesAll)).toFixed(0)}%`).join(', ') || 'none'}.`
        : 'No moves replayed.',
    },
    {
      label: 'Early queen development',
      value: `${scanTotals.earlyQueenMoves}`,
      detail: `Queen moves on the player's first six turns (not promotions): ${scanTotals.earlyQueenMoves} in ${playerMovesAll} player moves.`,
    },
    {
      label: 'Promotions',
      value: `${scanTotals.promotions}`,
      detail: `Pawns promoted across all games in the sample. Promotions are counted from legal moves, not from ratings.`,
    },
    {
      label: 'Mating patterns',
      value: [...scanTotals.matingPatterns.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'None delivered',
      detail: [...scanTotals.matingPatterns.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'No checkmates delivered by the player in this sample.',
    },
  ];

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
  const tactics: TacticalStats = {
    playerMoves: scanTotals.playerMoves,
    captures: scanTotals.captures,
    checks: scanTotals.checks,
    forks: scanTotals.forks,
    pins: scanTotals.pins,
    skewers: scanTotals.skewers,
    promotions: scanTotals.promotions,
    earlyQueenMoves: scanTotals.earlyQueenMoves,
    advancedPawnMoves: scanTotals.advancedPawnMoves,
    castlesKingside: scanTotals.castlesKingside,
    castlesQueenside: scanTotals.castlesQueenside,
    gamesWithCastle: scanTotals.castleGames.size,
    matingPatterns: [...scanTotals.matingPatterns.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    analysis: {
      games: analyzed.length,
      moves: classifiedMoves,
      blunderRate,
      mistakeRate,
      inaccuracyRate,
      bestMoveRate,
      brilliantMoves,
      brilliantExamples: brilliants.sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, 12),
      sacrificeMoves,
      missedMates,
      acpl: acplN ? acplSum / acplN : 0,
      accuracy: acplN ? accSum / acplN : 0,
    },
    strengths: [],
    weaknesses: [],
  };
  if (classifiedMoves > 0) {
    const per100 = (n: number) => (100 * n) / classifiedMoves;
    if (brilliantMoves >= 1) {
      tactics.strengths.push({
        title: 'Engine-verified brilliance',
        detail: `${brilliantMoves} brilliant move${brilliantMoves === 1 ? '' : 's'} (${per100(brilliantMoves).toFixed(1)} per 100 analyzed moves): a sound sacrifice that keeps a winning Stockfish evaluation (n=${classifiedMoves} moves, ${analyzed.length} games).`,
        tone: 'positive',
      });
    }
    if (bestMoveRate !== null && bestMoveRate >= 0.35) {
      tactics.strengths.push({
        title: 'Finds the top move',
        detail: `Matches Stockfish's first choice on ${(bestMoveRate * 100).toFixed(0)}% of analyzed moves (n=${classifiedMoves}).`,
        tone: 'positive',
      });
    }
    if (scanTotals.forks + scanTotals.pins + scanTotals.skewers > 0 && playerMovesAll > 0) {
      const rate = (100 * (scanTotals.forks + scanTotals.pins + scanTotals.skewers)) / playerMovesAll;
      if (rate >= 2.5) {
        tactics.strengths.push({
          title: 'Creates tactical motifs',
          detail: `${rate.toFixed(1)} new forks, pins or skewers per 100 player moves (${scanTotals.forks + scanTotals.pins + scanTotals.skewers} in ${playerMovesAll}).`,
          tone: 'positive',
        });
      }
    }
    if (blunderRate !== null && blunderRate >= 0.05) {
      tactics.weaknesses.push({
        title: 'Blunders under tactical load',
        detail: `${(blunderRate * 100).toFixed(1)}% of analyzed moves lost 250+ centipawns (${blunders} of ${classifiedMoves}); mistakes add ${mistakes} more.`,
        tone: 'negative',
      });
    }
    if (missedMates > 0) {
      tactics.weaknesses.push({
        title: 'Misses forced mates',
        detail: `${missedMates} move${missedMates === 1 ? '' : 's'} where a forced mate was available and a different move was played (n=${classifiedMoves} analyzed moves).`,
        tone: 'negative',
      });
    }
    if (bestMoveRate !== null && bestMoveRate < 0.15) {
      tactics.weaknesses.push({
        title: 'Rarely plays the engine\'s first choice',
        detail: `Stockfish's top move was played on ${(bestMoveRate * 100).toFixed(0)}% of analyzed moves (n=${classifiedMoves}).`,
        tone: 'negative',
      });
    }
  } else {
    tactics.weaknesses.push({
      title: 'Engine check pending',
      detail: 'Run background analysis to populate blunder rates, missed mates and engine-verified brilliant moves.',
      tone: 'info',
    });
  }

  /* ---------------- rivals ---------------- */
  const rivalsAll: RivalRow[] = [...rivalMap.values()].map(({ opponent, games: rivalGames }) => {
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let first: number | null = null;
    let last: number | null = null;
    const byOpening = new Map<string, { games: number; score: number }>();
    for (const g of rivalGames) {
      if (g.result === 'win') wins++;
      else if (g.result === 'draw') draws++;
      else losses++;
      if (g.date) {
        if (first === null || g.date < first) first = g.date;
        if (last === null || g.date > last) last = g.date;
      }
      const name = g.opening || 'Unclassified';
      if (!byOpening.has(name)) byOpening.set(name, { games: 0, score: 0 });
      const entry = byOpening.get(name)!;
      entry.games++;
      entry.score += scoreOf(g.result);
    }
    return {
      key: opponent.toLowerCase(),
      opponent,
      games: rivalGames.length,
      wins,
      draws,
      losses,
      scorePct: ((wins + 0.5 * draws) / rivalGames.length) * 100,
      firstDate: first,
      lastDate: last,
      openings: [...byOpening.entries()]
        .map(([name, v]) => ({ name, games: v.games, scorePct: (v.score / v.games) * 100 }))
        .sort((a, b) => b.games - a.games || a.scorePct - b.scorePct)
        .slice(0, 3),
      gameRecordIds: rivalGames.map((g) => g.recordId),
    };
  });
  const frequent = rivalsAll.filter((r) => r.games >= 2).sort((a, b) => b.games - a.games || a.scorePct - b.scorePct).slice(0, 12);
  const toughest = rivalsAll.filter((r) => r.games >= 2).sort((a, b) => a.scorePct - b.scorePct || b.games - a.games).slice(0, 8);
  const allRivals = [...rivalsAll].sort((a, b) => b.games - a.games || a.scorePct - b.scorePct);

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

// Re-export for pages that want formatting helpers alongside scout data.
export { formatPct };
