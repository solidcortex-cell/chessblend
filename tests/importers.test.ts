import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { accountFromRawGames, importChessCom, importLichess, importPgn, makeAccount, PgnParseError, parseSinglePgn, splitPgnGames, type ImportProgress } from '../src/lib/importers';
import { clearAllRecords } from '../src/lib/storage';

const samplePgn = readFileSync(new URL('./fixtures/sample.pgn', import.meta.url), 'utf8');
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const text = (body: string, status = 200, contentType = 'text/plain') =>
  new Response(body, { status, headers: { 'content-type': contentType } });

afterEach(async () => {
  vi.unstubAllGlobals();
  await clearAllRecords();
});

describe('PGN import', () => {
  it('imports all games for both sides with equal dedupe keys and real results', () => {
    const outcome = importPgn(samplePgn, 'both');
    const byName = new Map(outcome.accounts.map((a) => [a.displayName, a]));
    expect([...byName.keys()].sort()).toEqual(['Rival A', 'Rival B', 'Rival C', 'TestBlend']);
    expect(byName.get('TestBlend')!.games).toHaveLength(4);
    expect(byName.get('Rival A')!.games).toHaveLength(2);
    expect(byName.get('Rival B')!.games).toHaveLength(1);
    expect(byName.get('Rival C')!.games).toHaveLength(1);
    expect(outcome.warnings).toEqual([]);

    const tb = byName.get('TestBlend')!;
    expect(tb.counts.imported).toBe(4);
    expect(tb.games.map((g) => g.playerColor).sort()).toEqual(['b', 'w', 'w', 'w']);
    const results = tb.games.reduce<Record<string, number>>((acc, g) => ({ ...acc, [g.result]: (acc[g.result] ?? 0) + 1 }), {});
    expect(results).toEqual({ win: 2, draw: 1, loss: 1 });
    // PGNs are stored with per-game unique IDs so the same game gets one record per account.
    expect(new Set(tb.games.map((g) => g.id)).size).toBe(4);
    expect(new Set(tb.games.map((g) => g.recordId)).size).toBe(4);
    // The same game has the same underlying platform ID for both players (used for duplicate detection).
    const rivalA = byName.get('Rival A')!;
    const shared = tb.games.filter((g) => rivalA.games.some((r) => r.id === g.id));
    expect(shared).toHaveLength(2);

    // Openings are resolved from real moves and stored on the game.
    const game3 = tb.games.find((g) => g.date === Date.UTC(2025, 2, 2))!;
    expect(game3.opening?.toLowerCase()).toContain('ruy lopez');
    expect(game3.eco).toMatch(/^C/);
    const game4 = tb.games.find((g) => g.date === Date.UTC(2025, 3, 20))!;
    expect(game4.opening?.toLowerCase()).toContain("queen's gambit declined");
  });

  it('respects single-side perspectives', () => {
    const white = importPgn(samplePgn, 'white');
    // Only players who actually had White in at least one game become accounts.
    const whiteNames = white.accounts.map((a) => a.displayName).sort();
    expect(whiteNames).toEqual(['Rival B', 'TestBlend']);
    expect(white.accounts.find((a) => a.displayName === 'TestBlend')!.games).toHaveLength(3);
    expect(white.accounts.find((a) => a.displayName === 'Rival B')!.games[0].result).toBe('loss');

    const black = importPgn(samplePgn, 'black');
    expect(black.accounts.map((a) => a.displayName).sort()).toEqual(['Rival A', 'Rival C', 'TestBlend']);
    const tbBlack = black.accounts.find((a) => a.displayName === 'TestBlend')!;
    expect(tbBlack.games).toHaveLength(1);
    expect(tbBlack.games[0].result).toBe('win');
    expect(tbBlack.games[0].playerColor).toBe('b');
  });

  it('finds duplicate raw game IDs within an account and counts them', () => {
    const valid = parseSinglePgn(splitPgnGames(samplePgn)[0]);
    const raw = {
      id: 'same-id',
      platform: 'pgn' as const,
      opponent: 'Rival A',
      playerColor: 'w' as const,
      result: 'win' as const,
      date: 0,
      timeControl: '300+3',
      timeClass: 'blitz' as const,
      termination: 'checkmate' as const,
      moves: valid.moves,
      ucis: valid.ucis,
    };
    const acct = accountFromRawGames('pgn', 'TestBlend', 'TestBlend', [raw, { ...raw }]);
    expect(acct.games).toHaveLength(1);
    expect(acct.counts.duplicates).toBe(1);
    expect(acct.counts.imported).toBe(1);
  });

  it('skips invalid and variant PGN games with clear warnings, and rejects unusable input', () => {
    const mixed = `[Event "Bad"]
[White "A"]
[Black "B"]
[Result "*"]

1. e4 e4 *

[Event "Variant"]
[Variant "Chess960"]
[White "C"]
[Black "D"]
[Result "*"]

1. e4 e5 *

${splitPgnGames(samplePgn)[0]}`;
    const outcome = importPgn(mixed, 'white');
    expect(outcome.accounts.reduce((sum, a) => sum + a.games.length, 0)).toBe(1);
    expect(outcome.warnings.join(' ')).toMatch(/1 PGN game skipped/);
    expect(outcome.warnings.join(' ')).toMatch(/variant game skipped/);
    expect(() => parseSinglePgn('[Event "Variant"]\n[Variant "Chess960"]\n1. e4 e5 *')).toThrow(PgnParseError);
    expect(() => importPgn('')).toThrow(/empty or could not be read/);
    expect(() => importPgn('1. e4 e4')).toThrow(/skipped/);
    expect(() => importPgn('   \n  ')).toThrow(/empty or could not be read/);
  });

  it('creates a fresh empty account with unique platform IDs', () => {
    const a = makeAccount('lichess', 'Some User', 'Some User');
    const b = makeAccount('lichess', 'some user', 'Some User');
    expect(a.id).toBe('lichess:some-user');
    expect(a.id).toBe(b.id);
    expect(a.games).toEqual([]);
    expect(a.counts).toEqual({ imported: 0, skipped: 0, duplicates: 0, variantsSkipped: 0 });
  });
});

describe('Lichess import with mocked API', () => {
  const profile = { username: 'LichessUser', title: 'FM', perfs: { blitz: { rating: 1700 } } };
  const g1 = {
    id: 'abc123',
    rated: true,
    variant: 'standard',
    speed: 'blitz',
    createdAt: 1735689600000,
    status: 'mate',
    winner: 'white',
    players: {
      white: { user: { name: 'LichessUser', id: 'lichessuser' }, rating: 1700 },
      black: { user: { name: 'Opponent', id: 'opponent' }, rating: 1650 },
    },
    clock: { initial: 300, increment: 3 },
    clocks: [29700, 29600, 29300, 29300, 29000, 28900],
    moves: 'e4 e5 Nf3 Nc6 Bb5 a6',
    opening: { eco: 'C60', name: 'Ruy Lopez' },
  };
  const g2 = {
    id: 'def456',
    rated: true,
    variant: 'standard',
    speed: 'rapid',
    createdAt: 1735776000000,
    status: 'resign',
    winner: 'black',
    players: {
      white: { user: { name: 'Other', id: 'other' }, rating: 1500 },
      black: { user: { name: 'LichessUser', id: 'lichessuser' }, rating: 1720 },
    },
    clock: { initial: 600, increment: 0 },
    moves: 'd2d4 d7d5 c2c4 e7e6',
  };

  it('streams NDJSON games, parses SAN/UCI moves, clocks and openings, and handles malformed lines', async () => {
    const ndjson = [
      JSON.stringify(g1),
      JSON.stringify(g1), // duplicate id
      JSON.stringify({ ...g1, id: 'variant1', variant: 'chess960' }),
      JSON.stringify({ ...g1, id: 'started1', status: 'started' }),
      '{not valid json',
      JSON.stringify(g2),
      '',
    ].join('\n');
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.includes('/api/user/')) return json(profile);
        if (url.includes('/api/games/user/')) {
          expect(url).toContain('clocks=true');
          expect(url).toContain('max=200');
          expect(url).toContain('perfType=ultraBullet%2Cbullet%2Cblitz%2Crapid%2Cclassical%2Ccorrespondence');
          return text(ndjson, 200, 'application/x-ndjson');
        }
        throw new Error('unexpected ' + url);
      }),
    );
    const outcome = await importLichess('LichessUser', { maxGames: 200 });
    expect(urls).toHaveLength(2);
    const acct = outcome.accounts[0];
    expect(acct.platform).toBe('lichess');
    expect(acct.title).toBe('FM');
    expect(acct.profileUrl).toBe('https://lichess.org/@/LichessUser');
    expect(acct.games).toHaveLength(2);
    expect(acct.counts).toMatchObject({ skipped: 1, variantsSkipped: 1, imported: 2 });
    expect(outcome.warnings.join(' ')).toMatch(/unreadable line/);

    const first = acct.games.find((g) => g.id === 'lichess:abc123')!;
    expect(first.playerColor).toBe('w');
    expect(first.result).toBe('win');
    expect(first.opponent).toBe('Opponent');
    expect(first.opponentRating).toBe(1650);
    expect(first.playerRating).toBe(1700);
    expect(first.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(first.ucis).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6']);
    expect(first.clocks).toEqual([297, 296, 293, 293, 290, 289]);
    expect(first.initialClock).toBe(300);
    expect(first.increment).toBe(3);
    expect(first.timeControl).toBe('300+3');
    expect(first.timeClass).toBe('blitz');
    expect(first.termination).toBe('checkmate');
    expect(first.opening).toBe('Ruy Lopez');
    expect(first.eco).toBe('C60');
    expect(first.url).toBe('https://lichess.org/abc123');
    expect(first.date).toBe(1735689600000);

    const second = acct.games.find((g) => g.id === 'lichess:def456')!;
    expect(second.playerColor).toBe('b');
    expect(second.result).toBe('win');
    expect(second.opponent).toBe('Other');
    expect(second.moves).toEqual(['d4', 'd5', 'c4', 'e6']);
    expect(second.timeClass).toBe('rapid');
    expect(second.timeControl).toBe('600+0');
    expect(second.termination).toBe('resignation');
    expect(second.opening?.toLowerCase()).toContain("queen's gambit declined");
    expect(second.clocks).toBeUndefined();
  });

  it('uses Lichess clock seconds and current termination status names', async () => {
    const liveStyleGame = {
      ...g1,
      id: 'live789',
      status: 'outoftime',
      winner: 'black',
      clock: { initial: 180, increment: 2, totalTime: 180 },
      clocks: [18003, 17899],
      moves: 'e4 e5',
      opening: undefined,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('/api/user/') ? json(profile) : text(JSON.stringify(liveStyleGame) + '\n', 200, 'application/x-ndjson'),
      ),
    );
    const outcome = await importLichess('LichessUser');
    const game = outcome.accounts[0].games[0];
    expect(game.moves).toEqual(['e4', 'e5']);
    expect(game.ucis).toEqual(['e2e4', 'e7e5']);
    expect(game.initialClock).toBe(180);
    expect(game.increment).toBe(2);
    expect(game.timeControl).toBe('180+2');
    expect(game.clocks).toEqual([180.03, 178.99]);
    expect(game.result).toBe('loss');
    expect(game.termination).toBe('timeout');
  });

  it('still imports games when the Lichess profile request is rate-limited', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.includes('/api/user/')) return json({ error: 'Use an oauth token to get more requests per minute.' }, 429);
        return text(JSON.stringify(g1) + '\n', 200, 'application/x-ndjson');
      }),
    );
    const outcome = await importLichess('LichessUser', { maxGames: 10 });
    expect(urls).toHaveLength(2);
    expect(outcome.accounts[0].displayName).toBe('LichessUser');
    expect(outcome.accounts[0].title).toBeUndefined();
    expect(outcome.accounts[0].games).toHaveLength(1);
  });

  it('turns profile and stream errors into helpful ImportError messages', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'Too many requests. Try again later.' })));
    await expect(importLichess('LichessUser')).rejects.toThrow(/rate-limiting/i);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('/api/user/')
          ? json(profile)
          : text('{"error":"Please provide your OAuth2 API Authorization Token."}\n', 200, 'application/x-ndjson'),
      ),
    );
    await expect(importLichess('LichessUser')).rejects.toThrow(/rate-limiting/i);

    vi.stubGlobal('fetch', vi.fn(async () => text('', 404)));
    await expect(importLichess('MissingUser')).rejects.toThrow(/Player not found/);

    vi.stubGlobal('fetch', vi.fn(async () => json({ username: 'EmptyUser' })));
    await expect(importLichess('EmptyUser')).rejects.toThrow(/No completed standard-chess games/);

    await expect(importLichess('   ')).rejects.toThrow(/Enter a Lichess username/);
  });
});

describe('Chess.com import with mocked API', () => {
  const gamePgn = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2024.12.01"]
[White "ChessUser"]
[Black "RivalX"]
[Result "1-0"]
[WhiteElo "1800"]
[BlackElo "1750"]
[TimeControl "600+5"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`;
  const archivesUrl = 'https://api.chess.com/pub/player/chessuser/games/2024/12';
  const archive = {
    games: [
      {
        url: 'https://www.chess.com/game/live/1',
        uuid: 'u1',
        pgn: gamePgn,
        time_control: '600+5',
        time_class: 'rapid',
        rules: 'chess',
        rated: true,
        end_time: 1735689600,
        white: { username: 'ChessUser', rating: 1800, result: 'win' },
        black: { username: 'RivalX', rating: 1750, result: 'resign' },
      },
      {
        uuid: 'u2',
        pgn: gamePgn,
        rules: 'chess960',
        white: { username: 'ChessUser' },
        black: { username: 'RivalX' },
      },
      {
        uuid: 'u3',
        pgn: gamePgn,
        rules: 'chess',
        white: { username: 'SomeoneElse' },
        black: { username: 'RivalY' },
      },
    ],
  };

  it('imports archives, resolves the player color, and skips variants/other players', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.endsWith('/pub/player/chessuser')) {
          return json({ username: 'ChessUser', name: 'Chess User', title: 'IM', url: 'https://www.chess.com/member/ChessUser' });
        }
        if (url.endsWith('/games/archives')) return json({ archives: [archivesUrl] });
        if (url === archivesUrl) return json(archive);
        throw new Error('unexpected ' + url);
      }),
    );
    const outcome = await importChessCom('ChessUser');
    expect(urls).toEqual([
      'https://api.chess.com/pub/player/chessuser',
      'https://api.chess.com/pub/player/chessuser/games/archives',
      archivesUrl,
    ]);
    const acct = outcome.accounts[0];
    expect(acct.platform).toBe('chesscom');
    expect(acct.displayName).toBe('Chess User');
    expect(acct.title).toBe('IM');
    expect(acct.games).toHaveLength(1);
    expect(acct.counts).toMatchObject({ imported: 1, variantsSkipped: 1, skipped: 1 });
    const g = acct.games[0];
    expect(g.id).toBe('chesscom:u1');
    expect(g.playerColor).toBe('w');
    expect(g.result).toBe('win');
    expect(g.opponent).toBe('RivalX');
    expect(g.opponentRating).toBe(1750);
    expect(g.playerRating).toBe(1800);
    expect(g.timeClass).toBe('rapid');
    expect(g.timeControl).toBe('600+5');
    expect(g.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(g.opening?.toLowerCase()).toContain('ruy lopez');
    expect(g.date).toBe(1735689600000);
    expect(g.url).toBe('https://www.chess.com/game/live/1');
    expect(outcome.warnings).toEqual([]);
  });

  it('handles browser-check pages, restricted archives, empty archives and missing usernames gracefully', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => text('<!doctype html><title>Just a moment...</title>', 200, 'text/html')));
    await expect(importChessCom('ChessUser')).rejects.toThrow(/browser-check page/);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/pub/player/chessuser')) return json({ username: 'ChessUser' });
        return text('Forbidden', 403);
      }),
    );
    await expect(importChessCom('ChessUser')).rejects.toThrow(/restricted or unavailable \(HTTP 403\)/);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).endsWith('/games/archives') ? json({ archives: [] }) : json({ username: 'ChessUser' }),
      ),
    );
    await expect(importChessCom('ChessUser')).rejects.toThrow(/No public game archives/);

    await expect(importChessCom('  ')).rejects.toThrow(/Enter a Chess.com username/);
  });

  it('falls back to the reader service when direct Chess.com requests are blocked', async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.startsWith('https://r.jina.ai/')) {
          const target = url.slice('https://r.jina.ai/'.length);
          let payload: unknown;
          if (target.endsWith('/pub/player/chessuser')) payload = { username: 'ChessUser', name: 'Chess User' };
          else if (target.endsWith('/games/archives')) payload = { archives: [archivesUrl] };
          else if (target === archivesUrl) payload = archive;
          else throw new Error('unexpected ' + url);
          return text(`Title: \n\nURL Source: ${target}\n\nMarkdown Content:\n${JSON.stringify(payload)}\n`);
        }
        throw new TypeError('Failed to fetch');
      }),
    );
    const phases: string[] = [];
    const outcome = await importChessCom('ChessUser', { onProgress: (p) => phases.push(p.phase) });
    expect(urls.filter((u) => u.startsWith('https://r.jina.ai/'))).toHaveLength(3);
    expect(outcome.accounts[0].games).toHaveLength(1);
    expect(phases).toContain('Using reader service');
    expect(phases.filter((p) => p === 'Downloading Chess.com archives via reader').length).toBeGreaterThan(0);
    expect(phases[phases.length - 1]).toBe('Done');
    expect(outcome.warnings.join(' ')).toMatch(/reader service/);
  });

  it('paces reader requests for large imports and shows waiting progress', async () => {
    vi.useFakeTimers();
    try {
      const months = Array.from(
        { length: 18 },
        (_, i) => `https://api.chess.com/pub/player/chessuser/games/2024/${String(i + 1).padStart(2, '0')}`,
      );
      const events: ImportProgress[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (!url.startsWith('https://r.jina.ai/')) throw new TypeError('Failed to fetch');
          const target = url.slice('https://r.jina.ai/'.length);
          let payload: unknown;
          if (target.endsWith('/pub/player/chessuser')) payload = { username: 'ChessUser', name: 'Chess User' };
          else if (target.endsWith('/games/archives')) payload = { archives: months };
          else {
            const idx = months.indexOf(target);
            if (idx < 0) throw new Error('unexpected ' + target);
            payload = {
              games: [
                {
                  url: `https://www.chess.com/game/live/${idx}`,
                  uuid: `u${idx}`,
                  pgn: gamePgn,
                  time_control: '600+5',
                  time_class: 'rapid',
                  rules: 'chess',
                  rated: true,
                  end_time: 1735689600 + idx,
                  white: { username: 'ChessUser', rating: 1800, result: 'win' },
                  black: { username: 'RivalX', rating: 1750, result: 'resign' },
                },
              ],
            };
          }
          return text(`Title: \n\nURL Source: ${target}\n\nMarkdown Content:\n${JSON.stringify(payload)}\n`);
        }),
      );
      let settled = false;
      const promise = importChessCom('ChessUser', { maxGames: 50, onProgress: (p) => events.push(p) });
      void promise.then(
        () => { settled = true; },
        () => { settled = true; },
      );
      for (let i = 0; i < 140 && !settled; i++) await vi.advanceTimersByTimeAsync(1000);
      const outcome = await promise;
      expect(outcome.accounts[0].games).toHaveLength(18);
      expect(events.some((e) => e.phase === 'Using reader service')).toBe(true);
      expect(events.some((e) => e.phase === 'Waiting for reader limit' && /Continuing in \d+s/.test(e.detail ?? ''))).toBe(true);
      expect(events.some((e) => e.phase === 'Downloading Chess.com archives via reader')).toBe(true);
      expect(events[events.length - 1]).toMatchObject({ phase: 'Done', imported: 18 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('caches finished months and only fetches the current month again', async () => {
    const now = new Date();
    const currentMonth = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const currentUrl = `https://api.chess.com/pub/player/chessuser/games/${currentMonth}`;
    const requests: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (!url.startsWith('https://r.jina.ai/')) throw new TypeError('Failed to fetch');
        const target = url.slice('https://r.jina.ai/'.length);
        requests.push(target);
        let payload: unknown;
        if (target.endsWith('/pub/player/chessuser')) payload = { username: 'ChessUser', name: 'Chess User' };
        else if (target.endsWith('/games/archives')) payload = { archives: [archivesUrl, currentUrl] };
        else if (target === archivesUrl) payload = archive;
        else if (target === currentUrl) {
          payload = { games: [{ ...archive.games[0], uuid: 'current-1', url: 'https://www.chess.com/game/live/2' }] };
        } else throw new Error('unexpected ' + target);
        return text(`Title: \n\nURL Source: ${target}\n\nMarkdown Content:\n${JSON.stringify(payload)}\n`);
      }),
    );
    const first = await importChessCom('ChessUser');
    expect(first.accounts[0].games).toHaveLength(2);
    expect(requests.filter((u) => u === archivesUrl)).toHaveLength(1);

    const phases: ImportProgress[] = [];
    const second = await importChessCom('ChessUser', { onProgress: (p) => phases.push(p) });
    expect(second.accounts[0].games).toHaveLength(2);
    // The finished month came from cache; the current month was downloaded again.
    expect(requests.filter((u) => u === archivesUrl)).toHaveLength(1);
    expect(requests.filter((u) => u === currentUrl)).toHaveLength(2);
    expect(phases.some((p) => p.phase === 'Reading cached Chess.com month')).toBe(true);
    expect(phases[phases.length - 1]).toMatchObject({ phase: 'Done', imported: 2 });
    expect(phases[phases.length - 1].detail).toMatch(/1 cached month/);
  });

  it('keeps readable months when another archive month fails', async () => {
    const badArchive = 'https://api.chess.com/pub/player/chessuser/games/2024/11';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/pub/player/chessuser')) return json({ username: 'ChessUser' });
        if (url.endsWith('/games/archives')) return json({ archives: [badArchive, archivesUrl] });
        if (url === badArchive) return text('Forbidden', 403);
        if (url === archivesUrl) return json(archive);
        throw new Error('unexpected ' + url);
      }),
    );
    const outcome = await importChessCom('ChessUser');
    expect(outcome.accounts[0].games).toHaveLength(1);
    expect(outcome.warnings.join(' ')).toMatch(/Archive 2024\/11 could not be read/);
    expect(outcome.warnings.join(' ')).toMatch(/1 archive month could not be read/);
  });
});
