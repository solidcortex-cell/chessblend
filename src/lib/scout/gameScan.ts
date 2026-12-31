import { Chess } from 'chess.js';
import type { Color, StoredGame } from '../../types';
import { PIECE_NAMES, PIECE_VALUES, materialBalance, totalNonPawnMaterial } from '../chess';

export function pct(numerator: number, denominator: number): number | null {
  return denominator > 0 ? (numerator / denominator) * 100 : null;
}

export function average(values: number[]): number | null {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
}

export function resultLine(w: number, d: number, l: number): string {
  return `${w}W ${d}D ${l}L`;
}

/** Return the pinned/skewered geometry currently on the board for `color`. */
export function pinSkewers(chess: Chess, color: Color): { pins: Set<string>; skewers: Set<string> } {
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

export interface ScanResult {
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

export function scanGame(game: StoredGame): ScanResult {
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

export function createScanResult(): ScanResult {
  return {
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
}
