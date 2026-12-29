import { Chess } from 'chess.js';
import type { StockfishLine } from './engine';
import { evalForWhite } from './analysis';
import { formatEval, uciToMove } from './chess';

export interface TopMove {
  rank: number;
  uci: string;
  san: string;
  /** Evaluation from White's point of view. */
  whiteCp: number;
  /** Display text such as +0.35, −0.20 or M3. */
  evalLabel: string;
  /** SAN moves of the main line after the first move. */
  continuation: string[];
  /** Full main line in SAN, including the first move. */
  pvSan: string[];
}

export interface TopHint {
  fen: string;
  from: string;
  to: string;
  san: string;
  uci: string;
  /** Lower-case piece name, for example "knight". */
  piece: string;
}

const PIECE_NAMES: Record<string, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

/** Describe the piece that the engine's top move would move. */
export function buildHint(fen: string, uci: string): TopHint | null {
  if (!uci || uci === '(none)') return null;
  const board = new Chess(fen);
  try {
    const move = board.move(uciToMove(uci));
    return {
      fen,
      from: move.from,
      to: move.to,
      san: move.san,
      uci: `${move.from}${move.to}${move.promotion ?? ''}`,
      piece: PIECE_NAMES[move.piece] ?? 'piece',
    };
  } catch {
    return null;
  }
}

/**
 * Turn Stockfish MultiPV lines into top recommended moves. Evaluations are
 * converted from the side-to-move's view to White's view, matching the eval bar.
 */
export function buildTopMoves(fen: string, lines: StockfishLine[], limit = 3): TopMove[] {
  const position = new Chess(fen);
  const turn = position.turn();
  const moves: TopMove[] = [];
  for (const line of lines.slice(0, limit)) {
    const uci = line.pv[0];
    if (!uci) continue;
    const board = new Chess(fen);
    const pvSan: string[] = [];
    for (const pvUci of line.pv) {
      try {
        const move = board.move(uciToMove(pvUci));
        pvSan.push(move.san);
      } catch {
        break;
      }
    }
    const san = pvSan[0];
    if (!san) continue;
    const whiteCp = evalForWhite(line.cp, turn);
    moves.push({
      rank: moves.length + 1,
      uci,
      san,
      whiteCp,
      evalLabel: formatEval(whiteCp),
      continuation: pvSan.slice(1),
      pvSan,
    });
  }
  return moves;
}
