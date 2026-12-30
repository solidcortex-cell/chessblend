import type { Color, RawGame, Termination } from '../../types';
import { normalizeTimeClass, parseTimeControl, replayMoves, replayUcisToSan, resultForColor } from '../chess';
import { resolveOpening } from '../openings';
import { ImportError, accountFromRawGames, type ImportOutcome, type ImportProgress } from './shared';
import { abortError, fetchWithRetry, safeDate } from './http';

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
