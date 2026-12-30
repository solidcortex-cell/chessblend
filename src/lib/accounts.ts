import type { GameAnalysis, PlayerAccount, StoredGame } from '../types';

export interface MergeResult {
  account: PlayerAccount;
  added: number;
  duplicates: number;
}

/** Combine a fresh import with what is already stored. Neither input is changed. */
export function mergeAccount(existing: PlayerAccount | undefined, incoming: PlayerAccount, now = Date.now()): MergeResult {
  const seen = new Set((existing?.games ?? []).flatMap((g) => [g.id, g.recordId]));
  const fresh: StoredGame[] = [];
  for (const game of incoming.games) {
    if (seen.has(game.id) || seen.has(game.recordId)) continue;
    seen.add(game.id);
    fresh.push(game);
  }
  const duplicates = incoming.counts.duplicates + (incoming.games.length - fresh.length);
  if (!existing) {
    return {
      account: { ...incoming, games: fresh, counts: { ...incoming.counts, imported: fresh.length, duplicates } },
      added: fresh.length,
      duplicates,
    };
  }
  const games = [...existing.games, ...fresh].sort((a, b) => (b.date || 0) - (a.date || 0));
  return {
    account: {
      ...existing,
      displayName: incoming.displayName || existing.displayName,
      title: incoming.title ?? existing.title,
      avatar: incoming.avatar ?? existing.avatar,
      profileUrl: incoming.profileUrl ?? existing.profileUrl,
      updatedAt: now,
      games,
      counts: {
        imported: games.length,
        skipped: existing.counts.skipped + incoming.counts.skipped,
        duplicates: existing.counts.duplicates + duplicates,
        variantsSkipped: existing.counts.variantsSkipped + incoming.counts.variantsSkipped,
      },
      warnings: incoming.warnings,
    },
    added: fresh.length,
    duplicates,
  };
}

/** Attach an engine analysis to one stored game. */
export function withAnalysis(accounts: PlayerAccount[], accountId: string, recordId: string, analysis: GameAnalysis): PlayerAccount[] {
  return accounts.map((account) =>
    account.id !== accountId
      ? account
      : { ...account, games: account.games.map((game) => (game.recordId === recordId ? { ...game, analysis } : game)) },
  );
}

export function countResults(games: Pick<StoredGame, 'result'>[]): { wins: number; draws: number; losses: number } {
  return {
    wins: games.filter((g) => g.result === 'win').length,
    draws: games.filter((g) => g.result === 'draw').length,
    losses: games.filter((g) => g.result === 'loss').length,
  };
}

export const PLATFORM_LABEL = { chesscom: 'Chess.com', lichess: 'Lichess', pgn: 'PGN file' } as const;
