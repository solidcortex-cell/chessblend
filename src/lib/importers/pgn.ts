import type { Color, GameResult, RawGame, Termination, TimeClass } from '../../types';
import { hashString, parseClock, parseTimeControl, replayMoves, resultForColor, slugId } from '../chess';
import { resolveOpening } from '../openings';
import { ImportError, accountFromRawGames, type ImportOutcome, type ImportProgress } from './shared';

/* ------------------------------------------------------------------ */
/* PGN                                                                 */
/* ------------------------------------------------------------------ */

export class PgnParseError extends Error {
  code: 'invalid' | 'variant' | 'empty';
  constructor(code: 'invalid' | 'variant' | 'empty', message: string) {
    super(message);
    this.name = 'PgnParseError';
    this.code = code;
  }
}

export interface ParsedPgnGame {
  headers: Record<string, string>;
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  moves: string[];
  ucis: string[];
  startFen?: string;
  clocks?: (number | null)[];
  timeControl: string;
  initialClock?: number;
  increment: number;
  eco?: string;
  opening?: string;
  date: number;
  site?: string;
  termination: Termination;
  finalFen: string;
}

function unescapeHeader(value: string): string {
  return value.replace(/\\(["\\])/g, '$1');
}

function stripVariations(text: string): string {
  let out = text;
  let guard = 0;
  while (out.includes('(') && guard++ < 200) {
    const next = out.replace(/\([^()]*\)/g, ' ');
    if (next === out) break;
    out = next;
  }
  return out;
}

function parsePgnDate(headers: Record<string, string>): number {
  const utcDate = headers.UTCDate || headers.Date;
  if (utcDate && /^\d{4}[.\-]\d{2}[.\-]\d{2}$/.test(utcDate)) {
    const iso = utcDate.replace(/\./g, '-');
    const utcTime = headers.UTCTime && /^\d{2}:\d{2}:\d{2}$/.test(headers.UTCTime) ? headers.UTCTime : '00:00:00';
    const t = Date.parse(`${iso}T${utcTime}Z`);
    if (!Number.isNaN(t)) return t;
  }
  return 0;
}

export function parseSinglePgn(text: string): ParsedPgnGame {
  const lines = text.replace(/\r\n?/g, '\n').trim().split('\n');
  const headers: Record<string, string> = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const m = /^\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]$/.exec(line);
    if (!m) break;
    headers[m[1]] = unescapeHeader(m[2]);
  }
  const rawMovetext = lines.slice(i).join('\n');
  if (!rawMovetext.trim() && !headers.Result) throw new PgnParseError('empty', 'No moves in PGN game.');

  const variant = (headers.Variant ?? '').trim().toLowerCase();
  if (variant && !['standard', 'chess', 'from position', 'normal', ''].includes(variant)) {
    throw new PgnParseError('variant', `Unsupported variant: ${headers.Variant}`);
  }

  const mainline = stripVariations(rawMovetext);
  const clockMatches = [...mainline.matchAll(/\{\[%clk\s+([^\]]+)\]\}/g)];
  let textMain = mainline
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.(?:\.\.)?/g, ' ')
    .replace(/(?:^|\s)(1-0|0-1|1\/2-1\/2|\*)(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const rawTokens = textMain ? textMain.split(' ') : [];
  const tokens: string[] = [];
  for (let token of rawTokens) {
    if (!token || token === 'e.p.' || token === 'e.p') continue;
    token = token.replace(/[!?]+$/g, '');
    if (!token) continue;
    if (token === '0-0-0' || token === 'O-O-O') token = 'O-O-O';
    else if (token === '0-0' || token === 'O-O') token = 'O-O';
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue;
    tokens.push(token);
  }
  if (!tokens.length) throw new PgnParseError('empty', 'No moves in PGN game.');

  const startFen = headers.SetUp === '1' && headers.FEN ? headers.FEN : undefined;
  let replay: ReturnType<typeof replayMoves>;
  try {
    replay = replayMoves(tokens, startFen);
  } catch {
    throw new PgnParseError('invalid', 'Illegal or malformed move in PGN.');
  }

  const headerResult = (headers.Result ?? '').trim();
  let result: ParsedPgnGame['result'] = '1/2-1/2';
  if (headerResult === '1-0' || headerResult === '0-1' || headerResult === '1/2-1/2' || headerResult === '*') {
    result = headerResult;
  } else if (/\b1-0\b/.test(rawMovetext)) result = '1-0';
  else if (/\b0-1\b/.test(rawMovetext)) result = '0-1';
  else if (/1\/2-1\/2/.test(rawMovetext)) result = '1/2-1/2';

  let clocks: (number | null)[] | undefined;
  if (clockMatches.length === tokens.length) {
    clocks = clockMatches.map((m) => parseClock(m[1]));
  } else if (clockMatches.length > tokens.length) {
    clocks = clockMatches.slice(0, tokens.length).map((m) => parseClock(m[1]));
  }
  const tc = parseTimeControl(headers.TimeControl);

  let termination: Termination;
  const termHeader = (headers.Termination ?? '').toLowerCase();
  const finalIsMate = /#\s*$/.test(tokens[tokens.length - 1] ?? '');
  if (result === '1/2-1/2' || result === '*') termination = 'draw';
  else if (termHeader.includes('time')) termination = 'timeout';
  else if (termHeader.includes('abandon')) termination = 'abandoned';
  else if (finalIsMate) termination = 'checkmate';
  else termination = 'resignation';

  const openingHeader = headers.Opening || headers.OpeningName;
  const resolved = resolveOpening(tokens, startFen, headers.ECO, openingHeader);

  const whiteElo = Number.parseInt(headers.WhiteElo ?? '', 10);
  const blackElo = Number.parseInt(headers.BlackElo ?? '', 10);

  return {
    headers,
    white: headers.White?.trim() || 'Unknown White',
    black: headers.Black?.trim() || 'Unknown Black',
    whiteElo: Number.isFinite(whiteElo) ? whiteElo : undefined,
    blackElo: Number.isFinite(blackElo) ? blackElo : undefined,
    result,
    moves: replay.moves.map((m) => m.san),
    ucis: replay.ucis,
    startFen,
    clocks,
    timeControl: headers.TimeControl || '',
    initialClock: tc.initial ?? undefined,
    increment: tc.increment,
    eco: resolved.eco,
    opening: resolved.opening,
    date: parsePgnDate(headers),
    site: headers.Link || headers.Site || undefined,
    termination,
    finalFen: replay.finalFen,
  };
}

export function splitPgnGames(text: string): string[] {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const chunks = clean.split(/(?=^\[Event\s+")/m).map((c) => c.trim()).filter(Boolean);
  return chunks;
}

export function pgnResultToGameResult(result: ParsedPgnGame['result'], color: Color): GameResult {
  if (result === '1/2-1/2' || result === '*') return 'draw';
  return resultForColor(result === '1-0' ? 'w' : 'b', color);
}

function parsedPgnToRawGame(parsed: ParsedPgnGame, color: Color, gameId: string): RawGame {
  const tc = parsed.timeControl
    ? parseTimeControl(parsed.timeControl)
    : { initial: parsed.initialClock ?? null, increment: parsed.increment, timeClass: 'other' as TimeClass };
  return {
    id: gameId,
    platform: 'pgn',
    url: parsed.site && /^https?:\/\//.test(parsed.site) ? parsed.site : undefined,
    opponent: color === 'w' ? parsed.black : parsed.white,
    opponentRating: color === 'w' ? parsed.blackElo : parsed.whiteElo,
    playerColor: color,
    playerRating: color === 'w' ? parsed.whiteElo : parsed.blackElo,
    result: pgnResultToGameResult(parsed.result, color),
    date: parsed.date,
    timeControl: parsed.timeControl || (tc.initial ? `${tc.initial}+${tc.increment}` : 'Unknown'),
    timeClass: tc.timeClass,
    eco: parsed.eco,
    opening: parsed.opening,
    termination: parsed.termination,
    moves: parsed.moves,
    ucis: parsed.ucis,
    startFen: parsed.startFen,
    clocks: parsed.clocks,
    initialClock: parsed.initialClock,
    increment: parsed.increment,
    rated: parsed.headers.Event?.toLowerCase().includes('rated') || undefined,
  };
}

export type PgnPerspective = 'white' | 'black' | 'both';

export function importPgn(
  text: string,
  perspective: PgnPerspective = 'both',
  onProgress?: (progress: ImportProgress) => void,
): ImportOutcome {
  const chunks = splitPgnGames(text);
  if (!chunks.length) throw new ImportError('The PGN file is empty or could not be read.');
  type Bucket = { name: string; color: Color; raws: RawGame[] };
  const buckets = new Map<string, Bucket>();
  let skipped = 0;
  let variantsSkipped = 0;
  for (let idx = 0; idx < chunks.length; idx++) {
    let parsed: ParsedPgnGame;
    try {
      parsed = parseSinglePgn(chunks[idx]);
    } catch (err) {
      if (err instanceof PgnParseError && err.code === 'variant') variantsSkipped++;
      else skipped++;
      continue;
    }
    const gameId = `pgn:${hashString(
      [parsed.white.toLowerCase(), parsed.black.toLowerCase(), parsed.date, parsed.result, parsed.moves.join(' ')].join('|'),
    )}`;
    const sides: Color[] = perspective === 'both' ? ['w', 'b'] : perspective === 'white' ? ['w'] : ['b'];
    for (const color of sides) {
      const name = (color === 'w' ? parsed.white : parsed.black).trim() || 'Unknown Player';
      const key = slugId(name) || 'unknown';
      if (!buckets.has(key)) buckets.set(key, { name, color, raws: [] });
      buckets.get(key)!.raws.push(parsedPgnToRawGame(parsed, color, gameId));
    }
    if (idx % 5 === 0 || idx === chunks.length - 1) {
      onProgress?.({ phase: 'Parsing PGN', imported: idx + 1, total: chunks.length });
    }
  }
  const warningList: string[] = [];
  if (skipped) warningList.push(`${skipped} PGN game${skipped === 1 ? '' : 's'} skipped because moves were invalid, missing, or non-standard.`);
  if (variantsSkipped) warningList.push(`${variantsSkipped} variant game${variantsSkipped === 1 ? '' : 's'} skipped (only standard chess is imported).`);
  const accounts = [...buckets.values()].map((bucket) =>
    accountFromRawGames('pgn', bucket.name, bucket.name, bucket.raws, { warnings: warningList }, { skipped, variantsSkipped }),
  );
  if (!accounts.length) throw new ImportError(warningList[0] || 'No valid standard-chess games were found in this PGN.');
  return { accounts, warnings: warningList };
}
