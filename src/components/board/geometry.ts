import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../../types';
import { kingSquare } from '../../lib/chess';

export interface PlacedPiece {
  square: string;
  type: PieceSymbol;
  color: Color;
}

export interface Position {
  pieces: PlacedPiece[];
  checkSquare: string | null;
}

export function readPosition(fen: string): Position {
  try {
    const chess = new Chess(fen);
    const pieces = chess.board().flat().flatMap((cell) => (cell ? [{ square: cell.square, type: cell.type, color: cell.color }] : []));
    return { pieces, checkSquare: chess.inCheck() ? kingSquare(fen, chess.turn()) : null };
  } catch {
    return { pieces: [], checkSquare: null };
  }
}

/** Squares each piece of one colour can reach. Works out of turn too, for premoves. */
export function targetsFor(fen: string, color: Color | null): Record<string, string[]> {
  if (!color) return {};
  try {
    const parts = fen.split(' ');
    const position = parts[1] === color ? fen : [parts[0], color, parts[2], '-', ...parts.slice(4)].join(' ');
    const targets: Record<string, string[]> = {};
    for (const move of new Chess(position).moves({ verbose: true })) {
      targets[move.from] = [...new Set([...(targets[move.from] ?? []), move.to])];
    }
    return targets;
  } catch {
    return {};
  }
}

/** The rook's part of a castling move, so it slides along with the king. */
export function castlingRook(fen: string, move: { from: string; to: string }): { from: string; to: string } | null {
  if (Math.abs(move.from.charCodeAt(0) - move.to.charCodeAt(0)) !== 2) return null;
  try {
    if (new Chess(fen).get(move.to as Square)?.type !== 'k') return null;
  } catch {
    return null;
  }
  const rank = move.from[1];
  return move.to[0] === 'g' ? { from: `h${rank}`, to: `f${rank}` } : { from: `a${rank}`, to: `d${rank}` };
}

export function squaresFor(orientation: Color): { square: string; light: boolean }[] {
  const files = orientation === 'w' ? 'abcdefgh' : 'hgfedcba';
  const ranks = orientation === 'w' ? '87654321' : '12345678';
  return [...ranks].flatMap((rank) =>
    [...files].map((file) => ({ square: `${file}${rank}`, light: (file.charCodeAt(0) - 97 + Number(rank)) % 2 === 0 })),
  );
}

/** Black or white text, whichever reads better on a marker colour. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#1d1d1b' : '#ffffff';
}
