import { Chess } from 'chess.js';
import { START_FEN } from './chess';
import { PgnParseError, parseSinglePgn, splitPgnGames } from './importers';

export type AnalysisInput =
  | { kind: 'fen'; fen: string }
  | {
      kind: 'pgn';
      baseFen: string;
      ucis: string[];
      san: string[];
      white: string;
      black: string;
      title: string;
      event: string;
      year: number | null;
      result: string;
    };

export class AnalysisInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AnalysisInputError';
  }
}

const FEN_RANK = '[rnbqkpRNBQKP1-8]+';
const FEN_SHAPE = new RegExp(`^${FEN_RANK}(?:\\/${FEN_RANK}){7}(?:\\s|$)`);

/** Parse pasted analysis input: either a FEN position or one PGN game. */
export function parseAnalysisInput(rawText: string): AnalysisInput {
  const raw = rawText.replace(/^\uFEFF/, '').trim();
  if (!raw) throw new AnalysisInputError('Paste a FEN position or a PGN game first.');

  const looksLikeFen = FEN_SHAPE.test(raw);
  if (looksLikeFen) {
    try {
      const chess = new Chess(raw);
      return { kind: 'fen', fen: chess.fen() };
    } catch {
      // Fall through so a PGN-like line can still be reported clearly below.
    }
  }

  const chunks = splitPgnGames(raw);
  if (chunks.length > 1) {
    throw new AnalysisInputError(`This PGN has ${chunks.length} games. Load one game at a time.`);
  }

  try {
    const parsed = parseSinglePgn(raw);
    const baseFen = parsed.startFen ? new Chess(parsed.startFen).fen() : START_FEN;
    return {
      kind: 'pgn',
      baseFen,
      ucis: parsed.ucis,
      san: parsed.moves,
      white: parsed.white,
      black: parsed.black,
      title: 'Loaded PGN',
      event: parsed.headers.Event?.trim() || 'PGN game',
      year: parsed.date ? new Date(parsed.date).getUTCFullYear() : null,
      result: parsed.result === '*' ? 'Unfinished' : parsed.result,
    };
  } catch (err) {
    if (looksLikeFen) throw new AnalysisInputError('That FEN is not a valid chess position.');
    if (err instanceof PgnParseError) {
      throw new AnalysisInputError(`That is not a valid FEN or PGN. ${err.message}`);
    }
    throw new AnalysisInputError('That is not a valid FEN or PGN game.');
  }
}
