import { useMemo, useState } from 'react';
import { Activity, Clock, Trash2, TriangleAlert, Users } from 'lucide-react';
import type { NavOptions, PageId } from '../../nav';
import type { PlayerAccount } from '../../types';
import { GAME_PHASES, PHASE_LABEL } from '../../lib/analysis';
import { formatDate } from '../../lib/chess';
import { summarizeWeightedElo } from '../../lib/blend';
import { filterAccounts, type PlatformFilter } from '../../lib/listFilters';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PlatformBadge,
  ProgressBar,
  ScoreBar,
} from '../../components/ui';
import { FilterBar, FilterSearch, FilterSelect } from '../../components/Filters';

/** Player library card: imported accounts with search, platform filter and stats. */
export function LibraryCard({
  accounts,
  onNavigate,
  onRemoveAccount,
}: {
  accounts: PlayerAccount[];
  onNavigate: (page: PageId, opts?: NavOptions) => void;
  onRemoveAccount: (account: PlayerAccount) => void | Promise<void>;
}) {
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryPlatform, setLibraryPlatform] = useState<PlatformFilter>('all');
  const visibleAccounts = useMemo(
    () => filterAccounts(accounts, libraryQuery, libraryPlatform),
    [accounts, libraryQuery, libraryPlatform],
  );
  const hasLibraryFilters = libraryQuery.trim() !== '' || libraryPlatform !== 'all';
  const clearLibraryFilters = () => {
    setLibraryQuery('');
    setLibraryPlatform('all');
  };

  return (
    <Card className="library-card">
      <CardHeader icon={<Users size={18} />} title="Your library" subtitle={`${accounts.length} player profile${accounts.length === 1 ? '' : 's'} · ${accounts.reduce((s, a) => s + a.games.length, 0).toLocaleString()} stored games`} />
      {accounts.length === 0 ? (
        <EmptyState icon={<Users size={22} />} title="No players yet" compact>
          Import a Chess.com or Lichess account, or a PGN file. Each account becomes a reusable local profile.
        </EmptyState>
      ) : (
        <>
          <FilterBar
            count={`${visibleAccounts.length} of ${accounts.length} players`}
            onReset={hasLibraryFilters ? clearLibraryFilters : undefined}
          >
            <FilterSearch
              value={libraryQuery}
              onChange={setLibraryQuery}
              placeholder="Search accounts by name or platform…"
              ariaLabel="Search player accounts"
            />
            <FilterSelect
              value={libraryPlatform}
              onChange={(value) => setLibraryPlatform(value as PlatformFilter)}
              options={[
                { value: 'all', label: 'All platforms' },
                { value: 'chesscom', label: 'Chess.com' },
                { value: 'lichess', label: 'Lichess' },
                { value: 'pgn', label: 'PGN' },
              ]}
              ariaLabel="Filter by platform"
            />
          </FilterBar>
          {visibleAccounts.length === 0 ? (
            <div className="filter-empty">No accounts match these filters.</div>
          ) : (
            <div className="library-list">
              {visibleAccounts.map((acc) => {
                const wins = acc.games.filter((g) => g.result === 'win').length;
                const draws = acc.games.filter((g) => g.result === 'draw').length;
                const losses = acc.games.filter((g) => g.result === 'loss').length;
                const analyzed = acc.games.filter((g) => g.analysis).length;
                const elo = summarizeWeightedElo(acc.games.map((game) => ({ game, weight: 1 })));
                return (
                  <div className="library-account" key={acc.id}>
                    <div className="library-account-top">
                      <Avatar name={acc.displayName} size={38} />
                      <div className="library-account-name">
                        <strong>{acc.displayName}</strong>
                        <div className="library-badges">
                          <PlatformBadge platform={acc.platform} small />
                          {acc.title && <Badge tone="amber">{acc.title}</Badge>}
                          {acc.warnings && acc.warnings.length > 0 && (
                            <span title={acc.warnings.join('\n')}><TriangleAlert size={14} className="warn-icon" /></span>
                          )}
                        </div>
                      </div>
                      <div className="library-account-elo">
                        <span>Est. Elo</span>
                        <strong>{elo ? Math.round(elo.elo) : '—'}</strong>
                      </div>
                    </div>
                    <div className="library-account-meta">
                      <span>{acc.games.length.toLocaleString()} games</span>
                      <span>{analyzed}/{acc.games.length} analyzed</span>
                      {acc.games[0]?.date ? <span>Latest {formatDate(acc.games[0].date)}</span> : null}
                    </div>
                    <div className="library-phase-elo" aria-label="Estimated Elo by game phase">
                      {GAME_PHASES.map((phase) => {
                        const value = elo?.phases[phase].elo ?? null;
                        return (
                          <span key={phase}>
                            <em>{PHASE_LABEL[phase]}</em>
                            <strong>{value !== null ? Math.round(value) : '—'}</strong>
                          </span>
                        );
                      })}
                    </div>
                    <ScoreBar wins={wins} draws={draws} losses={losses} height={6} />
                    {analyzed < acc.games.length && (
                      <ProgressBar value={analyzed} max={Math.max(1, acc.games.length)} height={4} tone="green" label="Games analyzed" />
                    )}
                    <div className="library-account-actions">
                      <Button variant="secondary" size="sm" onClick={() => onNavigate('scout', { accountId: acc.id })}>
                        <Activity size={14} /> Insights
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => onNavigate('analysis')} title="Open the background analysis and accuracy page">
                        <Clock size={14} /> Accuracy
                      </Button>
                      <div className="flex-spacer" />
                      <Button variant="ghost" size="icon" onClick={() => void onRemoveAccount(acc)} aria-label={`Remove ${acc.displayName}`} title="Remove account and its stored games">
                        <Trash2 size={15} />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
