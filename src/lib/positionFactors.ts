import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../types';
import { PIECE_VALUES } from './chess';

export type PositionFactorKey = 'material' | 'king-safety' | 'piece-activity' | 'centre-control' | 'pawn-structure';
export type FactorVerdict = 'white' | 'black' | 'equal';

export interface PositionFactor {
  key: PositionFactorKey;
  label: string;
  whiteScore: number;
  blackScore: number;
  verdict: FactorVerdict;
}

export interface PositionFactorReport {
  factors: PositionFactor[];
}

const FACTOR_LABELS: Record<PositionFactorKey, string> = {
  material: 'Material',
  'king-safety': 'King Safety',
  'piece-activity': 'Piece Activity',
  'centre-control': 'Centre Control',
  'pawn-structure': 'Pawn Structural Integrity',
};

const FACTOR_ORDER: PositionFactorKey[] = [
  'material',
  'king-safety',
  'piece-activity',
  'centre-control',
  'pawn-structure',
];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const CENTRE_SQUARES: Square[] = ['d4', 'e4', 'd5', 'e5'];

function otherSide(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function verdictFor(whiteScore: number, blackScore: number): FactorVerdict {
  if (whiteScore > blackScore) return 'white';
  if (blackScore > whiteScore) return 'black';
  return 'equal';
}

function materialScore(chess: Chess, color: Color): number {
  let total = 0;
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== color) continue;
      total += PIECE_VALUES[piece.type as PieceSymbol] ?? 0;
    }
  }
  return total;
}

function sideFen(fen: string, color: Color): string {
  const parts = fen.split(' ');
  parts[1] = color;
  parts[3] = '-';
  return parts.join(' ');
}

function legalMoveCount(fen: string, color: Color): number {
  try {
    return new Chess(sideFen(fen, color)).moves().length;
  } catch {
    return 0;
  }
}

function centreControlScore(chess: Chess, color: Color): number {
  let score = 0;
  for (const square of CENTRE_SQUARES) {
    score += chess.attackers(square, color).length;
    const piece = chess.get(square);
    if (piece && piece.color === color) score += 1;
  }
  return score;
}

function kingSafetyScore(chess: Chess, color: Color): number {
  const king = chess.findPiece({ type: 'k', color })[0];
  if (!king) return 0;
  const opponent = otherSide(color);
  const homeRank = color === 'w' ? 1 : 8;
  const kingFile = king.charCodeAt(0) - 97;
  const kingRank = Number(king[1]);
  const castled = color === 'w' ? ['g1', 'c1'] : ['g8', 'c8'];
  let score = 0;

  if (castled.includes(king)) score += 6;
  else if (king === `e${homeRank}`) score += 1;
  else score -= Math.min(6, Math.abs(kingRank - homeRank) + Math.abs(kingFile - 4));

  const shieldRank = color === 'w' ? 2 : 7;
  const advancedRank = color === 'w' ? 3 : 6;
  for (let file = Math.max(0, kingFile - 1); file <= Math.min(7, kingFile + 1); file++) {
    const shield = `${FILES[file]}${shieldRank}` as Square;
    const shieldPiece = chess.get(shield);
    if (shieldPiece?.color === color && shieldPiece.type === 'p') {
      score += 2;
    } else {
      const advancedPiece = chess.get(`${FILES[file]}${advancedRank}` as Square);
      if (advancedPiece?.color === color && advancedPiece.type === 'p') score += 1;
      else score -= 1;
    }

    let ownPawn = false;
    let anyPawn = false;
    for (let rank = 1; rank <= 8; rank++) {
      const piece = chess.get(`${FILES[file]}${rank}` as Square);
      if (piece?.type !== 'p') continue;
      anyPawn = true;
      if (piece.color === color) ownPawn = true;
    }
    if (!anyPawn) score -= 2;
    else if (!ownPawn) score -= 1;
  }

  score -= chess.attackers(king, opponent).length * 3;
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const file = kingFile + df;
      const rank = kingRank + dr;
      if (file < 0 || file > 7 || rank < 1 || rank > 8) continue;
      const square = `${FILES[file]}${rank}` as Square;
      if (chess.attackers(square, opponent).length > 0) score -= 1;
    }
  }

  return score;
}

function pawnStructureScore(chess: Chess, color: Color): number {
  const pawnRanks: number[][] = Array.from({ length: 8 }, () => []);
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== color || piece.type !== 'p') continue;
      const file = piece.square.charCodeAt(0) - 97;
      pawnRanks[file].push(Number(piece.square[1]));
    }
  }
  let score = 0;
  let islands = 0;
  for (let file = 0; file < 8; file++) {
    const count = pawnRanks[file].length;
    if (count === 0) continue;
    if (file === 0 || pawnRanks[file - 1].length === 0) islands += 1;
    if (count > 1) score -= 2 * (count - 1);
    const neighbours = (pawnRanks[file - 1]?.length ?? 0) + (pawnRanks[file + 1]?.length ?? 0);
    if (neighbours === 0) score -= 2 * count;
  }
  score -= Math.max(0, islands - 1);
  return score;
}

/** Compare material, king safety, activity, centre control and pawn integrity. */
export function buildPositionFactors(fen: string): PositionFactorReport {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return {
      factors: FACTOR_ORDER.map((key) => ({
        key,
        label: FACTOR_LABELS[key],
        whiteScore: 0,
        blackScore: 0,
        verdict: 'equal',
      })),
    };
  }

  const whiteMaterial = materialScore(chess, 'w');
  const blackMaterial = materialScore(chess, 'b');
  const scores: Record<PositionFactorKey, [number, number]> = {
    material: [whiteMaterial, blackMaterial],
    'king-safety': [kingSafetyScore(chess, 'w'), kingSafetyScore(chess, 'b')],
    'piece-activity': [legalMoveCount(fen, 'w'), legalMoveCount(fen, 'b')],
    'centre-control': [centreControlScore(chess, 'w'), centreControlScore(chess, 'b')],
    'pawn-structure': [pawnStructureScore(chess, 'w'), pawnStructureScore(chess, 'b')],
  };

  return {
    factors: FACTOR_ORDER.map((key) => {
      const [whiteScore, blackScore] = scores[key];
      return {
        key,
        label: FACTOR_LABELS[key],
        whiteScore,
        blackScore,
        verdict: verdictFor(whiteScore, blackScore),
      };
    }),
  };
}
