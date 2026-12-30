import type { AccountCounts, PlayerAccount, Platform, RawGame } from '../../types';
import { slugId } from '../chess';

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
