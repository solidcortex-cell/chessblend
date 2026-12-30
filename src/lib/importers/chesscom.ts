import type { Color, RawGame, Termination } from '../../types';
import { hashString, normalizeTimeClass, parseTimeControl } from '../chess';
import { readChessComMonthCache, writeChessComMonthCache } from '../storage';
import { ImportError, accountFromRawGames, type ImportOutcome, type ImportProgress } from './shared';
import { abortError, fetchWithRetry, sleep } from './http';
import { parseSinglePgn, pgnResultToGameResult, type ParsedPgnGame } from './pgn';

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
