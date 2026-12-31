import { Chess } from 'chess.js';
import type { Color } from '../types';
import type { CoachOpening } from '../data/coachFen';
import { sideName } from '../data/coachFen';
import { lookupBook } from './bot';
import type { BlendBook, BookPosition } from './blend';
import { normalizeFenKey } from './chess';

const bookCache = new Map<string, BlendBook>();
const lineFenCache = new Map<string, Set<string>>();
const emptyBook = (): BlendBook => ({
  positions: {},
  thinkMedians: { opening: null, middlegame: null, endgame: null },
  style: { aggression: 45, endgame: null },
  sampleGames: 0,
  positionsCount: 0,
});

function buildBookData(opening: CoachOpening, color: Color): { book: BlendBook; lineFens: Set<string> } {
  const key = `${opening.id}:${color}`;
  const cachedBook = bookCache.get(key);
  const cachedFens = lineFenCache.get(key);
  if (cachedBook && cachedFens) return { book: cachedBook, lineFens: cachedFens };
  if (opening.side !== color) {
    const book = emptyBook();
    const lineFens = new Set<string>();
    bookCache.set(key, book);
    lineFenCache.set(key, lineFens);
    return { book, lineFens };
  }
  const positions: Record<string, BookPosition> = {};
  const lineFens = new Set<string>();
  let sampleLines = 0;
  for (const rawLine of opening.lines) {
    const moves = rawLine.trim().split(/\s+/).filter(Boolean);
    if (!moves.length) continue;
    const chess = new Chess();
    lineFens.add(normalizeFenKey(chess.fen()));
    let complete = true;
    for (const san of moves) {
      const fenBefore = chess.fen();
      const fenKey = normalizeFenKey(fenBefore);
      let move;
      try {
        move = chess.move(san);
      } catch {
        complete = false;
        break;
      }
      const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
      const entry = positions[fenKey] ?? (positions[fenKey] = { total: 0, moves: {} });
      entry.total += 1;
      entry.moves[uci] = (entry.moves[uci] ?? 0) + 1;
      lineFens.add(normalizeFenKey(chess.fen()));
    }
    if (complete) sampleLines++;
  }
  const denom = Math.max(1, sampleLines);
  for (const entry of Object.values(positions)) {
    entry.total /= denom;
    for (const uci of Object.keys(entry.moves)) entry.moves[uci] /= denom;
  }
  const book: BlendBook = {
    positions,
    thinkMedians: { opening: null, middlegame: null, endgame: null },
    style: { aggression: 45, endgame: null },
    sampleGames: sampleLines,
    positionsCount: Object.keys(positions).length,
  };
  bookCache.set(key, book);
  lineFenCache.set(key, lineFens);
  return { book, lineFens };
}

/**
 * Build a small opening book for the chosen Coach Fen opening.
 * The book contains every position on the curated lines for Coach's side.
 * If the opening belongs to the other side, the book is empty so normal
 * bot play takes over instead of making an illegal plan.
 */
export function buildCoachBook(opening: CoachOpening | null | undefined, color: Color): BlendBook {
  if (!opening) {
    const key = `none:${color}`;
    const cached = bookCache.get(key);
    if (cached) return cached;
    const book = emptyBook();
    bookCache.set(key, book);
    lineFenCache.set(key, new Set());
    return book;
  }
  return buildBookData(opening, color).book;
}

export function isCoachBookPosition(opening: CoachOpening | null | undefined, color: Color, fen: string): boolean {
  if (!opening) return false;
  const { lineFens } = buildBookData(opening, color);
  try {
    return lineFens.has(normalizeFenKey(fen));
  } catch {
    return false;
  }
}

function legalUcis(fen: string): string[] {
  try {
    return new Chess(fen).moves({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion ?? ''}`);
  } catch {
    return [];
  }
}

function bookSansAt(fen: string, book: BlendBook): { lookup: ReturnType<typeof lookupBook>; sans: string[] } {
  const ucis = legalUcis(fen);
  const lookup = lookupBook(book, fen, ucis);
  if (lookup.total <= 0) return { lookup, sans: [] };
  const chess = new Chess(fen);
  const sanByUci = new Map<string, string>();
  for (const move of chess.moves({ verbose: true })) {
    sanByUci.set(`${move.from}${move.to}${move.promotion ?? ''}`, move.san);
  }
  const sans = Object.entries(lookup.moves)
    .filter(([, weight]) => weight > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([uci]) => sanByUci.get(uci))
    .filter((san): san is string => Boolean(san));
  return { lookup, sans: [...new Set(sans)] };
}

export type CoachStatus = 'in-book' | 'left-book' | 'out-of-book' | 'complete';

export interface CoachUpdate {
  status: CoachStatus;
  title: string;
  detail: string;
  /** Tip for the last Coach Fen move when that move came from the opening book. */
  tip: string | null;
  /** Book moves Coach Fen expects from you now, when it is your turn. */
  expected: string[];
  playerTurn: boolean;
}

/**
 * Describe how the game stands against the chosen Coach Fen opening.
 * This is pure: it replays the SAN moves and returns the coaching message.
 */
export function coachUpdateFor(opening: CoachOpening, botColor: Color, movesSan: string[]): CoachUpdate {
  const playerColor: Color = botColor === 'w' ? 'b' : 'w';
  const { book, lineFens } = buildBookData(opening, botColor);
  const chess = new Chess();
  const fens: string[] = [normalizeFenKey(chess.fen())];
  const sansByPly: string[] = [];
  let movesValid = true;
  for (const san of movesSan) {
    try {
      chess.move(san);
      sansByPly.push(san);
      fens.push(normalizeFenKey(chess.fen()));
    } catch {
      movesValid = false;
      break;
    }
  }
  const currentFen = normalizeFenKey(chess.fen());
  const plies = sansByPly.length;
  const playerTurn = movesValid && chess.turn() === playerColor;
  const inBook = movesValid && lineFens.has(currentFen);
  const currentLookup = inBook ? bookSansAt(currentFen, book) : { lookup: lookupBook(book, currentFen, []), sans: [] };
  const atCompleteLine = inBook && currentLookup.lookup.total <= 0;
  const lastColor: Color | null = plies === 0 ? null : plies % 2 === 1 ? 'w' : 'b';
  const lastSan = plies > 0 ? sansByPly[plies - 1] : null;
  const previousFen = plies > 0 ? fens[plies - 1] : null;

  let leftBookNow = false;
  let bookedMovesAtPrevious: string[] = [];
  let lastWasBookMove = false;
  if (movesValid && previousFen && lastSan) {
    const previousInBook = lineFens.has(previousFen);
    const previousBook = previousInBook ? bookSansAt(previousFen, book) : null;
    if (previousBook) {
      bookedMovesAtPrevious = previousBook.sans;
      try {
        const prevChess = new Chess(previousFen);
        const played = prevChess.move(lastSan);
        const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
        lastWasBookMove = (previousBook.lookup.moves[uci] ?? 0) > 0;
      } catch {
        lastWasBookMove = false;
      }
      if (lastColor === playerColor && !lastWasBookMove) {
        leftBookNow = true;
      }
    }
  }

  // Find the first move where the player left the book. Keep that lesson visible
  // after Coach Fen answers, so the player can see why the game left the book.
  let playerDeviation: { san: string; bookSans: string[]; ply: number } | null = null;
  if (movesValid) {
    for (let i = 0; i < sansByPly.length && !playerDeviation; i++) {
      const mover: Color = i % 2 === 0 ? 'w' : 'b';
      if (mover !== playerColor) continue;
      const beforeFen = fens[i];
      if (!beforeFen || !lineFens.has(beforeFen)) continue;
      const beforeBook = bookSansAt(beforeFen, book);
      if (beforeBook.lookup.total <= 0) continue;
      try {
        const probe = new Chess(beforeFen);
        const played = probe.move(sansByPly[i]);
        const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
        if ((beforeBook.lookup.moves[uci] ?? 0) <= 0) {
          playerDeviation = { san: sansByPly[i], bookSans: beforeBook.sans.slice(0, 3), ply: i };
        }
      } catch {
        // The invalid move path below already covers this case.
      }
    }
  }

  const expected =
    movesValid && playerTurn && inBook && !atCompleteLine ? currentLookup.sans.slice(0, 3) : [];
  const tip =
    lastColor === botColor && lastWasBookMove && lastSan
      ? opening.tips[lastSan] ?? `Coach Fen played ${lastSan} to follow the ${opening.name} setup.`
      : null;

  if (!movesValid) {
    return {
      status: 'out-of-book',
      title: 'Outside the book',
      detail: 'The moves do not match the opening line. Start a new game to practise the opening again.',
      tip: null,
      expected: [],
      playerTurn: false,
    };
  }

  if (leftBookNow && lastSan) {
    const list = bookedMovesAtPrevious.slice(0, 3);
    const bookText = list.length === 1 ? list[0] : list.length === 2 ? `${list[0]} or ${list[1]}` : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`;
    const detail = list.length
      ? `You played ${lastSan}. The book move${list.length === 1 ? ' was' : 's were'} ${bookText}. Coach Fen will play normal moves now and keep explaining what changes.`
      : `You played ${lastSan}, which is outside the ${opening.name} book. Coach Fen will play normal moves now and keep explaining what changes.`;
    return {
      status: 'left-book',
      title: 'You left the book',
      detail,
      tip: null,
      expected: [],
      playerTurn,
    };
  }

  if (atCompleteLine) {
    return {
      status: 'complete',
      title: 'Book line complete',
      detail:
        lastColor === botColor && lastSan
          ? `Coach Fen played ${lastSan}. You reached the end of this ${opening.name} line. Play on normally and use the plan below.`
          : `You reached the end of this ${opening.name} line. Play on normally and use the plan below.`,
      tip,
      expected: [],
      playerTurn,
    };
  }

  if (inBook) {
    let detail: string;
    if (plies === 0) {
      detail = playerTurn
        ? `You play ${sideName(playerColor)}. Coach Fen will play ${opening.name} as ${sideName(opening.side)}. Make your first move to begin.`
        : `Coach Fen is preparing the first move of the ${opening.name}.`;
    } else if (lastColor === playerColor && lastSan) {
      detail = `Good: ${lastSan} stays in the ${opening.name} book. Coach Fen will answer from the book.`;
    } else {
      detail = `Coach Fen played ${lastSan ?? 'a move'} and stays in the ${opening.name} book.`;
    }
    return {
      status: 'in-book',
      title: 'In the book',
      detail,
      tip,
      expected,
      playerTurn,
    };
  }

  if (!inBook && playerDeviation) {
    const list = playerDeviation.bookSans;
    const bookText = list.length === 1 ? list[0] : list.length === 2 ? `${list[0]} or ${list[1]}` : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`;
    const advice = list.length
      ? `The book move${list.length === 1 ? ' was' : 's were'} ${bookText}.`
      : '';
    let detail: string;
    if (lastColor === botColor && lastSan) {
      detail = `You played ${playerDeviation.san}, outside the ${opening.name} book. ${advice} Coach Fen answered ${lastSan} with normal play and keeps explaining what changes.`.replace(/\s+/g, ' ').trim();
    } else if (playerDeviation.ply === sansByPly.length - 1) {
      detail = `You played ${playerDeviation.san}. ${advice} Coach Fen will play normal moves now and keep explaining what changes.`.replace(/\s+/g, ' ').trim();
    } else {
      detail = `You left the ${opening.name} book with ${playerDeviation.san}. ${advice} Play on normally and use the plan below.`.replace(/\s+/g, ' ').trim();
    }
    return {
      status: 'left-book',
      title: 'You left the book',
      detail,
      tip: null,
      expected: [],
      playerTurn,
    };
  }

  let detail: string;
  if (plies === 0) {
    detail = `Make your move. Coach Fen will answer with the ${opening.name}.`;
  } else if (lastColor === botColor && lastSan) {
    detail = `Coach Fen played ${lastSan}. This position is outside the ${opening.name} book, so the moves now come from normal play. Use the plan below to guide your play.`;
  } else {
    detail = `You played ${lastSan ?? 'a move'}. This position is outside the ${opening.name} book, so Coach Fen will play normal moves now. Use the plan below to guide your play.`;
  }
  return {
    status: 'out-of-book',
    title: 'Outside the book',
    detail,
    tip: null,
    expected: [],
    playerTurn,
  };
}
