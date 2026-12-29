import type {
  AccountCounts,
  Color,
  GameResult,
  PlayerAccount,
  Platform,
  RawGame,
  Termination,
  TimeClass,
} from '../types';
import {
  hashString,
  normalizeTimeClass,
  parseClock,
  parseTimeControl,
  replayMoves,
  replayUcisToSan,
  resultForColor,
  slugId,
} from './chess';
import { resolveOpening } from './openings';
import { readChessComMonthCache, writeChessComMonthCache } from './storage';

export interface ImportProgress {
  phase: string;
  detail?: string;
  imported: number;
  total?: number;
}

export class ImportError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ImportError';
    this.status = status;
  }
}

export interface ImportOutcome {
  accounts: PlayerAccount[];
  warnings: string[];
}

export function emptyCounts(): AccountCounts {
  return { imported: 0, skipped: 0, duplicates: 0, variantsSkipped: 0 };
}

export function makeAccount(
  platform: Platform,
  username: string,
  displayName: string,
  extra: Partial<PlayerAccount> = {},
): PlayerAccount {
  const now = Date.now();
  return {
    id: `${platform}:${slugId(username)}`,
    platform,
    username,
    displayName: displayName || username,
    importedAt: now,
    updatedAt: now,
    games: [],
    counts: emptyCounts(),
    ...extra,
  };
}

export function makeStoredGame(accountId: string, raw: RawGame, importedAt = Date.now()) {
  return { ...raw, accountId, recordId: `${accountId}::${raw.id}`, importedAt };
}

export function accountFromRawGames(
  platform: Platform,
  username: string,
  displayName: string,
  raws: RawGame[],
  extra: Partial<PlayerAccount> = {},
  countsOverride?: Partial<AccountCounts>,
): PlayerAccount {
  const account = makeAccount(platform, username, displayName, extra);
  const seen = new Set<string>();
  for (const raw of raws) {
    if (seen.has(raw.id)) {
      account.counts.duplicates++;
      continue;
    }
    seen.add(raw.id);
    account.games.push(makeStoredGame(account.id, raw));
  }
  account.counts = { ...account.counts, ...countsOverride, imported: account.games.length };
  return account;
}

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

function pgnResultToGameResult(result: ParsedPgnGame['result'], color: Color): GameResult {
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

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                        */
/* ------------------------------------------------------------------ */

function abortError(): Error {
  const e = new Error('Import cancelled.');
  e.name = 'AbortError';
  return e;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithRetry(
  url: string,
  options: { signal?: AbortSignal; headers?: Record<string, string>; retries?: number; onWait?: (seconds: number) => void } = {},
): Promise<Response> {
  const retries = options.retries ?? 3;
  let attempt = 0;
  for (;;) {
    if (options.signal?.aborted) throw abortError();
    let response: Response;
    try {
      response = await fetch(url, { signal: options.signal, headers: options.headers });
    } catch (err) {
      if (options.signal?.aborted) throw abortError();
      if (attempt >= retries) throw new ImportError('Connection failed. Check your internet connection and try again.');
      attempt++;
      options.onWait?.(3);
      await sleep(1500 * attempt, options.signal);
      continue;
    }
    if (response.ok) return response;
    if (response.status === 429 || response.status === 503) {
      if (attempt >= retries) {
        throw new ImportError('The service is rate-limiting requests (HTTP 429). Wait about a minute, then try again.', response.status);
      }
      const retryAfter = Number.parseFloat(response.headers.get('retry-after') ?? '');
      const wait = Number.isFinite(retryAfter) ? Math.min(90, Math.max(2, retryAfter)) : Math.min(60, 8 * (attempt + 1));
      attempt++;
      options.onWait?.(wait);
      await sleep(wait * 1000, options.signal);
      continue;
    }
    if (response.status === 404) throw new ImportError('Player not found. Check the username and try again.', 404);
    if (response.status === 401 || response.status === 403) {
      throw new ImportError('This archive is restricted or unavailable (HTTP ' + response.status + ').', response.status);
    }
    throw new ImportError(`The service answered with HTTP ${response.status}.`, response.status);
  }
}

function safeDate(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return 0;
}

/* ------------------------------------------------------------------ */
/* Chess.com                                                           */
/* ------------------------------------------------------------------ */

interface ChessComGame {
  url?: string;
  uuid?: string;
  pgn?: string;
  time_control?: string;
  time_class?: string;
  rules?: string;
  rated?: boolean;
  end_time?: number;
  white?: { username?: string; rating?: number; result?: string };
  black?: { username?: string; rating?: number; result?: string };
}

function terminationFromChessComStatus(status: string | undefined, parsed: ParsedPgnGame): Termination {
  const s = (status ?? '').toLowerCase();
  if (s === 'timeout') return 'timeout';
  if (s === 'abandoned') return 'abandoned';
  if (parsed.result === '1/2-1/2') return 'draw';
  return parsed.termination;
}

const CHESSCOM_READER = 'https://r.jina.ai/';
const CHESSCOM_CHECK_MESSAGE = 'Chess.com returned a browser-check page instead of game data. Shared or cloud connections often get this check. Wait a minute and retry, open chess.com in this browser once, or import a PGN export instead.';
const READER_WINDOW_MS = 61_000;
// The public reader allows 20 requests per minute. Stay below that to leave a safety margin.
const READER_MAX_REQUESTS = 15;

interface ChessComContext {
  readerOnly: boolean;
  readerTimes: number[];
  onStatus?: (phase: string, detail: string) => void;
}

function createChessComContext(onStatus?: ChessComContext['onStatus']): ChessComContext {
  return { readerOnly: false, readerTimes: [], onStatus };
}

/** Keep reader requests under its rate limit and show a live countdown while waiting. */
async function waitForReaderSlot(ctx: ChessComContext, signal?: AbortSignal): Promise<void> {
  for (;;) {
    const now = Date.now();
    ctx.readerTimes = ctx.readerTimes.filter((time) => now - time < READER_WINDOW_MS);
    if (ctx.readerTimes.length < READER_MAX_REQUESTS) {
      ctx.readerTimes.push(now);
      return;
    }
    const waitUntil = ctx.readerTimes[0] + READER_WINDOW_MS;
    while (Date.now() < waitUntil) {
      const seconds = Math.max(1, Math.ceil((waitUntil - Date.now()) / 1000));
      ctx.onStatus?.('Waiting for reader limit', `Reader request limit reached. Continuing in ${seconds}s.`);
      await sleep(Math.min(1000, Math.max(50, waitUntil - Date.now())), signal);
    }
  }
}

function parseChessComJson<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** The reader service wraps JSON in a short text header. Return only the JSON body. */
function readerBody(text: string): string {
  const marker = 'Markdown Content:';
  const index = text.indexOf(marker);
  let body = (index >= 0 ? text.slice(index + marker.length) : text).trim();
  if (body.startsWith('```')) body = body.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '');
  return body;
}

/**
 * Fetch Chess.com JSON. The public API often blocks browser requests with CORS or
 * a browser check, so retry through a text reader that adds CORS headers.
 */
async function readChessComResponse<T>(
  url: string,
  signal: AbortSignal | undefined,
  ctx: ChessComContext,
): Promise<{ data: T; text: string }> {
  let directError: unknown = null;
  if (!ctx.readerOnly) {
    try {
      const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
      if (response.ok) {
        const text = await response.text();
        const parsed = parseChessComJson<T>(text);
        if (parsed !== null && typeof parsed === 'object') return { data: parsed, text };
        directError = new ImportError(CHESSCOM_CHECK_MESSAGE);
      } else if (response.status === 404) {
        throw new ImportError('Player not found. Check the username and try again.', 404);
      } else if (response.status === 401 || response.status === 403) {
        directError = new ImportError(`This archive is restricted or unavailable (HTTP ${response.status}).`, response.status);
      } else if (response.status === 429 || response.status === 503) {
        directError = new ImportError(`The service is rate-limiting requests (HTTP ${response.status}). Wait about a minute, then try again.`, response.status);
      } else {
        directError = new ImportError(`The service answered with HTTP ${response.status}.`, response.status);
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      if (err instanceof ImportError && err.status === 404) throw err;
      directError = directError ?? err;
    }
  }
  try {
    if (!ctx.readerOnly) {
      ctx.readerOnly = true;
      ctx.onStatus?.('Using reader service', 'Direct Chess.com access was blocked. Fetching through the reader service.');
    }
    await waitForReaderSlot(ctx, signal);
    const response = await fetchWithRetry(`${CHESSCOM_READER}${url}`, { signal, retries: 1, headers: { Accept: 'text/plain' } });
    const text = readerBody(await response.text());
    const parsed = parseChessComJson<T>(text);
    if (parsed !== null && typeof parsed === 'object') return { data: parsed, text };
    throw new ImportError(CHESSCOM_CHECK_MESSAGE);
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    if (err instanceof ImportError && err.status === 404) throw err;
    throw directError instanceof ImportError
      ? directError
      : new ImportError('Could not connect to Chess.com. Check your internet connection, then try again or import a PGN export.');
  }
}

async function readChessCom<T>(url: string, signal: AbortSignal | undefined, ctx: ChessComContext): Promise<T> {
  return (await readChessComResponse<T>(url, signal, ctx)).data;
}

/** Finished months never change; only the current month needs a fresh download. */
function isCompletedChessComMonth(url: string): boolean {
  const match = /\/(\d{4})\/(\d{2})\/?$/.exec(url);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  return year < currentYear || (year === currentYear && month < currentMonth);
}

export async function importChessCom(
  usernameRaw: string,
  options: { maxGames?: number; signal?: AbortSignal; onProgress?: (progress: ImportProgress) => void } = {},
): Promise<ImportOutcome> {
  const username = usernameRaw.trim();
  if (!username) throw new ImportError('Enter a Chess.com username.');
  const signal = options.signal;
  const maxGames = options.maxGames && options.maxGames > 0 ? options.maxGames : 0;
  const progress = options.onProgress ?? (() => {});
  const warnings: string[] = [];
  const raws: RawGame[] = [];
  const reader = createChessComContext((phase, detail) => {
    progress({
      phase,
      detail: raws.length ? `${detail} · ${raws.length} games so far` : detail,
      imported: raws.length,
      total: maxGames || undefined,
    });
  });
  const base = 'https://api.chess.com/pub/player/' + encodeURIComponent(username.toLowerCase());
  progress({ phase: 'Connecting to Chess.com', detail: username, imported: 0 });

  const profile = await readChessCom<{ username?: string; name?: string; title?: string; avatar?: string; status?: string; url?: string }>(base, signal, reader);
  const actualName = profile.username || username.toLowerCase();
  const archivesJson = await readChessCom<{ archives?: string[] }>(`${base}/games/archives`, signal, reader);
  const archives = [...(archivesJson.archives ?? [])].reverse();
  if (!archives.length) throw new ImportError('No public game archives were found for this Chess.com account.');

  const seen = new Set<string>();
  let skipped = 0;
  let variantsSkipped = 0;
  let failedMonths = 0;
  let cachedMonths = 0;
  let lastError: unknown = null;
  let archiveIndex = 0;
  for (const archiveUrl of archives) {
    if (signal?.aborted) throw abortError();
    if (maxGames && raws.length >= maxGames) break;
    archiveIndex++;
    const monthLabel = archiveUrl.split('/').slice(-2).join('/');
    let games: ChessComGame[] = [];
    let fromCache = false;
    const cacheable = isCompletedChessComMonth(archiveUrl);
    if (cacheable) {
      const cachedText = await readChessComMonthCache(archiveUrl);
      if (cachedText !== null) {
        const cached = parseChessComJson<{ games?: ChessComGame[] }>(cachedText);
        if (cached !== null && typeof cached === 'object' && Array.isArray(cached.games)) {
          games = cached.games;
          fromCache = true;
          cachedMonths++;
        }
      }
    }
    if (fromCache) {
      progress({
        phase: 'Reading cached Chess.com month',
        detail: `${monthLabel} · ${raws.length} games`,
        imported: raws.length,
        total: maxGames || undefined,
      });
    } else {
      progress({
        phase: `Downloading Chess.com archives${reader.readerOnly ? ' via reader' : ''}`,
        detail: `${monthLabel} · ${raws.length} games`,
        imported: raws.length,
        total: maxGames || undefined,
      });
      try {
        const result = await readChessComResponse<{ games?: ChessComGame[] }>(archiveUrl, signal, reader);
        games = result.data.games ?? [];
        if (cacheable) await writeChessComMonthCache(archiveUrl, result.text);
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        lastError = err;
        failedMonths++;
        if (failedMonths <= 3) warnings.push(`Archive ${monthLabel} could not be read: ${(err as Error).message}`);
        continue;
      }
    }
    for (const cg of games) {
      if (maxGames && raws.length >= maxGames) break;
      if ((cg.rules ?? 'chess') !== 'chess') {
        variantsSkipped++;
        continue;
      }
      if (!cg.pgn || !cg.white?.username || !cg.black?.username) {
        skipped++;
        continue;
      }
      let parsed: ParsedPgnGame;
      try {
        parsed = parseSinglePgn(cg.pgn);
      } catch {
        skipped++;
        continue;
      }
      const color: Color | null = cg.white.username.toLowerCase() === actualName.toLowerCase() ? 'w' : cg.black.username.toLowerCase() === actualName.toLowerCase() ? 'b' : null;
      if (!color) {
        skipped++;
        continue;
      }
      const id = `chesscom:${cg.uuid || cg.url || hashString(cg.pgn)}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const tcParsed = parseTimeControl(cg.time_control || parsed.timeControl);
      const timeClass = normalizeTimeClass(cg.time_class) ?? tcParsed.timeClass;
      const status = color === 'w' ? cg.white.result : cg.black.result;
      const raw: RawGame = {
        id,
        platform: 'chesscom',
        url: cg.url,
        opponent: color === 'w' ? parsed.black : parsed.white,
        opponentRating: color === 'w' ? parsed.blackElo ?? cg.black.rating : parsed.whiteElo ?? cg.white.rating,
        playerColor: color,
        playerRating: color === 'w' ? parsed.whiteElo ?? cg.white.rating : parsed.blackElo ?? cg.black.rating,
        result: pgnResultToGameResult(parsed.result, color),
        date: (cg.end_time ? cg.end_time * 1000 : 0) || parsed.date,
        timeControl: cg.time_control || parsed.timeControl,
        timeClass,
        eco: parsed.eco,
        opening: parsed.opening,
        termination: terminationFromChessComStatus(status, parsed),
        moves: parsed.moves,
        ucis: parsed.ucis,
        startFen: parsed.startFen,
        clocks: parsed.clocks,
        initialClock: parsed.initialClock ?? tcParsed.initial ?? undefined,
        increment: parsed.increment || tcParsed.increment,
        rated: cg.rated,
      };
      raws.push(raw);
    }
    if (games.length) await sleep(80, signal);
  }

  if (!raws.length) {
    if (lastError) throw new ImportError(`Chess.com archives could not be read. ${(lastError as Error).message}`);
    throw new ImportError('No completed standard-chess games were found in this account\'s public archives.');
  }
  if (failedMonths > 0) warnings.push(`${failedMonths} archive month${failedMonths === 1 ? '' : 's'} could not be read; the import contains the remaining months.`);
  if (reader.readerOnly) warnings.push('Chess.com blocked the direct browser connection. The import used the public reader service instead.');
  if (profile.status?.startsWith('closed')) warnings.push('This Chess.com account is marked as closed. Its public archives were imported as available.');

  const account = accountFromRawGames(
    'chesscom',
    actualName,
    profile.name || actualName,
    raws,
    {
      title: profile.title,
      avatar: profile.avatar,
      profileUrl: profile.url || `https://www.chess.com/member/${actualName}`,
      warnings,
    },
    { skipped, variantsSkipped },
  );
  progress({
    phase: 'Done',
    detail: `${raws.length} games imported${cachedMonths ? ` · ${cachedMonths} cached month${cachedMonths === 1 ? '' : 's'}` : ''}`,
    imported: raws.length,
    total: raws.length,
  });
  return { accounts: [account], warnings };
}

/* ------------------------------------------------------------------ */
/* Lichess                                                             */
/* ------------------------------------------------------------------ */

function lichessErrorMessage(message: string): string {
  if (/connect|network|failed to fetch/i.test(message)) {
    return 'Could not connect to Lichess. Check your internet connection, then try again or import a PGN export.';
  }
  if (/oauth|rate.?limit|too many|requests per minute|http 429/i.test(message)) {
    return 'Lichess is rate-limiting requests from this connection (it allows only a small number without a sign-in token). Wait about a minute and try again, or import a PGN export instead.';
  }
  if (/not found/i.test(message)) {
    return 'Lichess could not start the game export for this account. Check the username, wait a moment, or export a PGN from Lichess and import that instead.';
  }
  return `Lichess refused the request: ${message}`;
}

function throwLichessError(error: unknown): never {
  if ((error as Error)?.name === 'AbortError') throw error;
  if (error instanceof ImportError) {
    if (error.status === 404) throw error;
    throw new ImportError(lichessErrorMessage(error.message), error.status);
  }
  throw new ImportError('Could not connect to Lichess. Check your internet connection, then try again or import a PGN export.');
}

function lichessTermination(status: string | undefined, parsedFinalIsMate: boolean, result: '1-0' | '0-1' | '1/2-1/2'): Termination {
  const s = (status ?? '').toLowerCase();
  if (s === 'mate') return 'checkmate';
  if (s === 'resign') return 'resignation';
  if (s === 'timeout' || s === 'outoftime') return 'timeout';
  if (s === 'abandoned' || s === 'cheat') return 'abandoned';
  if (
    [
      'draw',
      'stalemate',
      'agreed',
      'repetition',
      'insufficient',
      'insufficientmaterialclaim',
      '50move',
      'fiftymove',
      'variantdraw',
      'variantend',
      'timevsinsufficient',
      'unknownfinish',
    ].includes(s)
  ) {
    return 'draw';
  }
  if (result === '1/2-1/2') return 'draw';
  return parsedFinalIsMate ? 'checkmate' : 'resignation';
}

function parseLichessMoves(moveText: string, startFen?: string): { san: string[]; ucis: string[]; finalFen: string } {
  const tokens = moveText.trim().split(/\s+/).filter(Boolean);
  // The public Lichess export API returns SAN in the JSON `moves` field.
  // Keep accepting UCI coordinates in case an older response or proxy sends them.
  if (tokens.length > 0 && tokens.every((token) => /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(token))) {
    return replayUcisToSan(tokens, startFen);
  }
  const replay = replayMoves(
    tokens.map((token) => (token === '0-0' ? 'O-O' : token === '0-0-0' ? 'O-O-O' : token)),
    startFen,
  );
  return { san: replay.moves.map((move) => move.san), ucis: replay.ucis, finalFen: replay.finalFen };
}

export async function importLichess(
  usernameRaw: string,
  options: { maxGames?: number; signal?: AbortSignal; onProgress?: (progress: ImportProgress) => void } = {},
): Promise<ImportOutcome> {
  const username = usernameRaw.trim();
  if (!username) throw new ImportError('Enter a Lichess username.');
  const signal = options.signal;
  const maxGames = options.maxGames && options.maxGames > 0 ? options.maxGames : 0;
  const progress = options.onProgress ?? (() => {});
  const lower = username.toLowerCase();
  progress({ phase: 'Connecting to Lichess', detail: username, imported: 0 });

  let profile: { id?: string; username?: string; title?: string; error?: string; perfs?: Record<string, { rating?: number }> } = {};
  try {
    const profileRes = await fetchWithRetry(`https://lichess.org/api/user/${encodeURIComponent(username)}`, {
      signal,
      headers: { Accept: 'application/json' },
      retries: 0,
    });
    try {
      profile = (await profileRes.json()) as typeof profile;
    } catch {
      profile = {};
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    if (err instanceof ImportError && err.status === 404) throw err;
    // The profile request is optional. If it is rate-limited or unavailable, try the game export directly.
  }
  if (profile.error && /not found/i.test(profile.error)) {
    throw new ImportError('Player not found. Check the username and try again.', 404);
  }
  const actualName = profile.username || profile.id || username;
  const params = new URLSearchParams({
    clocks: 'true',
    evals: 'false',
    opening: 'true',
    moves: 'true',
    tags: 'true',
    ongoing: 'false',
    literate: 'false',
    // Limit to standard time controls so variant games do not consume the requested game limit.
    perfType: 'ultraBullet,bullet,blitz,rapid,classical,correspondence',
  });
  if (maxGames) params.set('max', String(maxGames));
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(actualName)}?${params.toString()}`;

  const warnings: string[] = [];
  const raws: RawGame[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  let variantsSkipped = 0;
  let malformed = 0;
  let streamError: unknown = null;
  let lichessError: string | null = null;

  let response: Response;
  try {
    response = await fetchWithRetry(url, { signal, headers: { Accept: 'application/x-ndjson' }, retries: 0 });
  } catch (err) {
    throwLichessError(err);
  }
  if (!response.body) throw new ImportError('Lichess returned an empty game stream.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let doneReading = false;
  const handleLine = (line: string) => {
    if (!line.trim() || maxGames && raws.length >= maxGames) return;
    let game: Record<string, any>;
    try {
      game = JSON.parse(line);
    } catch {
      malformed++;
      return;
    }
    if (typeof game?.error === 'string') {
      lichessError = game.error;
      return;
    }
    if ((game.variant ?? 'standard').toLowerCase() !== 'standard') {
      variantsSkipped++;
      return;
    }
    if (['created', 'started', 'aborted', 'nostart'].includes(String(game.status ?? '').toLowerCase())) {
      skipped++;
      return;
    }
    const whiteId = String(game.players?.white?.user?.id ?? '').toLowerCase();
    const blackId = String(game.players?.black?.user?.id ?? '').toLowerCase();
    const color: Color | null = whiteId === lower ? 'w' : blackId === lower ? 'b' : null;
    if (!color) {
      skipped++;
      return;
    }
    if (!game.moves) {
      skipped++;
      return;
    }
    const customStartFen = game.initialFen && game.initialFen !== 'startpos' ? String(game.initialFen) : undefined;
    let converted: { san: string[]; ucis: string[]; finalFen: string };
    try {
      converted = parseLichessMoves(String(game.moves), customStartFen);
    } catch {
      skipped++;
      return;
    }
    if (!converted.san.length) {
      skipped++;
      return;
    }
    const lastSan = converted.san[converted.san.length - 1];
    const winner: 'white' | 'black' | undefined = game.winner;
    const parsedResult: '1-0' | '0-1' | '1/2-1/2' = winner === 'white' ? '1-0' : winner === 'black' ? '0-1' : '1/2-1/2';
    const result = winner === 'white' ? resultForColor('w', color) : winner === 'black' ? resultForColor('b', color) : 'draw';
    const id = `lichess:${game.id}`;
    if (seen.has(id)) return;
    seen.add(id);
    // Lichess reports clock.initial and clock.increment in seconds; the per-move clocks are centiseconds.
    const clock = game.clock as { initial?: number; increment?: number } | undefined;
    const initialClock = typeof clock?.initial === 'number' && Number.isFinite(clock.initial) ? Math.max(0, clock.initial) : undefined;
    const increment = typeof clock?.increment === 'number' && Number.isFinite(clock.increment) ? Math.max(0, clock.increment) : 0;
    const timeControl = initialClock && initialClock > 0 ? `${initialClock}+${increment}` : String(game.speed ?? '');
    const tcParsed = parseTimeControl(timeControl);
    const timeClass = normalizeTimeClass(game.speed) ?? tcParsed.timeClass;
    let clocks: (number | null)[] | undefined;
    if (Array.isArray(game.clocks) && game.clocks.length > 0) {
      clocks = converted.san.map((_, i) => (typeof game.clocks[i] === 'number' ? game.clocks[i] / 100 : null));
    }
    const openingName = game.opening?.name as string | undefined;
    const resolved = openingName ? { eco: game.opening?.eco as string | undefined, opening: openingName } : resolveOpening(converted.san, customStartFen, game.opening?.eco);
    const finalIsMate = lastSan.endsWith('#');
    const raw: RawGame = {
      id,
      platform: 'lichess',
      url: game.id ? `https://lichess.org/${game.id}` : undefined,
      opponent: color === 'w' ? game.players?.black?.user?.name || 'Anonymous' : game.players?.white?.user?.name || 'Anonymous',
      opponentRating: color === 'w' ? game.players?.black?.rating : game.players?.white?.rating,
      playerColor: color,
      playerRating: color === 'w' ? game.players?.white?.rating : game.players?.black?.rating,
      result,
      date: safeDate(game.createdAt) || 0,
      timeControl,
      timeClass,
      eco: resolved.eco,
      opening: resolved.opening,
      termination: lichessTermination(game.status, finalIsMate, parsedResult),
      moves: converted.san,
      ucis: converted.ucis,
      startFen: customStartFen,
      clocks,
      initialClock,
      increment,
      rated: game.rated !== false,
    };
    raws.push(raw);
    if (raws.length % 10 === 0 || raws.length === 1) {
      progress({ phase: 'Streaming Lichess games', detail: `${raws.length} games`, imported: raws.length, total: maxGames || undefined });
    }
  };

  try {
    while (!doneReading) {
      if (signal?.aborted) throw abortError();
      if (maxGames && raws.length >= maxGames) break;
      const { value, done } = await reader.read();
      if (done) {
        doneReading = true;
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        handleLine(line);
        if (lichessError) break;
        newline = buffer.indexOf('\n');
        if (maxGames && raws.length >= maxGames) break;
      }
      if (lichessError) break;
    }
    if (buffer.trim() && !lichessError && !(maxGames && raws.length >= maxGames)) handleLine(buffer);
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      throw err;
    }
    streamError = err;
    if (!raws.length) throw new ImportError('The Lichess game stream was interrupted. Try again in a moment.');
    warnings.push('The Lichess stream was interrupted. The games received before the interruption were imported.');
  } finally {
    if (doneReading || lichessError || (maxGames && raws.length >= maxGames)) {
      try {
        await reader.cancel();
      } catch {
        /* the stream is already closed */
      }
    }
  }
  if (streamError && !raws.length) throw new ImportError('The Lichess game stream was interrupted. Try again in a moment.');
  if (lichessError && !raws.length) throw new ImportError(lichessErrorMessage(lichessError));
  if (lichessError) warnings.push(`Lichess ended the stream early: ${lichessError}. Games received before that were imported.`);

  if (!raws.length) throw new ImportError('No completed standard-chess games were found for this Lichess account.');
  if (malformed) warnings.push(`${malformed} unreadable line${malformed === 1 ? '' : 's'} in the Lichess stream were ignored.`);
  const account = accountFromRawGames(
    'lichess',
    actualName,
    actualName,
    raws,
    {
      title: profile.title,
      profileUrl: `https://lichess.org/@/${actualName}`,
      warnings,
    },
    { skipped, variantsSkipped },
  );
  progress({ phase: 'Done', detail: `${raws.length} games imported`, imported: raws.length, total: raws.length });
  return { accounts: [account], warnings };
}
