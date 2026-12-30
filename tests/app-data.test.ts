import { describe, expect, it } from 'vitest';
import { hrefFor, parseRoute, type Route } from '../src/app/routes';
import { mergeAccount, withAnalysis } from '../src/lib/accounts';
import { parseBackup, sanitizeSettings, serializeBackup } from '../src/lib/backup';
import { withoutSampleNotes } from '../src/lib/labels';
import { START_FEN } from '../src/lib/chess';
import type { HistoryGame } from '../src/lib/gameHistory';
import { buildRepertoireEntry } from '../src/lib/repertoire';
import { DEFAULT_SETTINGS, DEFAULT_TC_INFLUENCE, type GameAnalysis, type PlayerAccount } from '../src/types';

function account(ids: string[]): PlayerAccount {
  const games = ids.map((id, i) => ({
    id, recordId: `me::${id}`, accountId: 'me', platform: 'lichess', opponent: 'x', playerColor: 'w', result: 'win', date: i + 1,
    timeControl: '', timeClass: 'blitz', termination: 'checkmate', moves: ['e4'], importedAt: 1,
  })) as PlayerAccount['games'];
  return { id: 'me', platform: 'lichess', username: 'me', displayName: 'Me', importedAt: 1, updatedAt: 1, games, counts: { imported: ids.length, skipped: 0, duplicates: 0, variantsSkipped: 0 } };
}

describe('routes', () => {
  it('turns every route into a link and back', () => {
    const routes: Route[] = [
      { page: 'home' }, { page: 'game', id: 'game-1' }, { page: 'mix' }, { page: 'games' }, { page: 'study' },
      { page: 'study', gameId: 'chesscom:me::a/b', ply: 12 }, { page: 'players' },
      { page: 'report', accountId: 'chesscom:me', tab: 'overview' }, { page: 'report', accountId: 'pgn:Ána 1', tab: 'rivals' },
      { page: 'settings' }, { page: 'accuracy' },
    ];
    for (const route of routes) expect(parseRoute(hrefFor(route))).toEqual(route);
  });

  it('keeps links from the previous version working', () => {
    expect(parseRoute('#dashboard')).toEqual({ page: 'home' });
    expect(parseRoute('#scout')).toEqual({ page: 'players' });
    expect(parseRoute('#board')).toEqual({ page: 'study' });
  });

  it('sends broken links home', () => {
    for (const hash of ['', '#/nope', '#/game', '#/game/%E0%A4%A', '#constructor']) expect(parseRoute(hash)).toEqual({ page: 'home' });
  });
});

describe('importing into the library', () => {
  it('skips games already stored and leaves both inputs alone', () => {
    const existing = account(['a', 'b']);
    const incoming = account(['b', 'c']);
    const copies = structuredClone([existing, incoming]);
    const result = mergeAccount(existing, incoming, 5);
    expect(result).toMatchObject({ added: 1, duplicates: 1 });
    expect(result.account.games.map((g) => g.id).sort()).toEqual(['a', 'b', 'c']);
    expect(result.account.counts.imported).toBe(3);
    expect([existing, incoming]).toEqual(copies);
  });

  it('removes repeats inside a first import', () => {
    expect(mergeAccount(undefined, account(['a', 'a']))).toMatchObject({ added: 1, duplicates: 1 });
  });

  it('attaches an analysis to one game only', () => {
    const analysis = { depth: 8 } as GameAnalysis;
    const [updated] = withAnalysis([account(['a', 'b'])], 'me', 'me::a', analysis);
    expect(updated.games.map((g) => g.analysis)).toEqual([analysis, undefined]);
  });
});

describe('backups', () => {
  it('restores what it saved, including played games and saved positions', () => {
    const position = buildRepertoireEntry({ name: 'Mine', fen: START_FEN, now: 5 });
    const game: HistoryGame = {
      id: 'g1', playedAt: 2, createdAt: 1, botName: 'Tal', legendId: 'tal', selectedBotId: '', difficulty: 0, playerColor: 'w', result: 'win', title: 'You won',
      reason: 'Checkmate', termination: 'checkmate', moves: [{ san: 'e4', uci: 'e2e4', color: 'w' }],
      botConfig: { accounts: [], legends: [], tcInfluence: { ...DEFAULT_TC_INFLUENCE } },
    };
    const data = { accounts: [account(['a'])], bots: [], presets: [], settings: { ...DEFAULT_SETTINGS, theme: 'dark' as const }, activeGames: [], historyGames: [game], repertoire: [position] };
    expect(parseBackup(serializeBackup(data))).toEqual(data);
  });

  it('reads backups from the previous version', () => {
    expect(parseBackup('{"app":"ChessBlend","accounts":[]}')).toMatchObject({ activeGames: [], historyGames: [], repertoire: [], settings: null });
  });

  it('refuses other files with a clear message', () => {
    for (const text of ['', 'hello', '[]', '{"accounts":1}', 'null']) expect(() => parseBackup(text)).toThrow('not a ChessBlend backup');
  });

  it('replaces unknown setting values with the defaults', () => {
    expect(sanitizeSettings({ theme: 'neon', lightSquare: 'url(x)', sound: 'yes', analysisDepth: 99, botThink: 'quick' })).toEqual({ ...DEFAULT_SETTINGS, botThink: 'quick' });
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('report wording', () => {
  it('drops sample-size notes but keeps the rest', () => {
    expect(withoutSampleNotes('They choose it 77% of the time (n=75 positions, 203 moves). Be ready.')).toBe('They choose it 77% of the time. Be ready.');
    expect(withoutSampleNotes('A normal (short) note.')).toBe('A normal (short) note.');
  });
});
