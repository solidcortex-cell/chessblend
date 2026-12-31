import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bot,
  Clock,
  Crown,
  Database,
  GraduationCap,
  History,
  Play,
  Puzzle,
  Radar,
  Search,
  ShieldCheck,
  Swords,
  Upload,
  Users,
} from 'lucide-react';
import type { TimeClass } from '../types';
import { useApp } from '../state/AppContext';
import type { NavOptions, PageId } from '../nav';
import { formatDate, formatPct } from '../lib/chess';
import { GAME_PHASES, PHASE_LABEL, summarizeGameElo } from '../lib/analysis';
import { filterAccounts } from '../lib/listFilters';
import { FilterBar, FilterSearch } from '../components/Filters';
import { Avatar, Badge, Button, Card, PlatformBadge, ProgressBar, ScoreBar, Stat } from '../components/ui';

function tcSummary(counts: Partial<Record<TimeClass, number>>): string {
  const entries = (Object.entries(counts) as [TimeClass, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return 'No games yet';
  return entries.slice(0, 3).map(([tc, n]) => `${tc} ${n}`).join(' · ');
}

export function Dashboard({ onNavigate }: { onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  const { accounts, bots, analysis, activeGames, historyGames } = useApp();
  const [playerQuery, setPlayerQuery] = useState('');

  const totalGames = accounts.reduce((s, a) => s + a.games.length, 0);
  const analyzedGames = accounts.reduce((s, a) => s + a.games.filter((g) => g.analysis).length, 0);
  const allElo = useMemo(() => summarizeGameElo(accounts.flatMap((a) => a.games)), [accounts]);
  const recentAccounts = accounts.slice(0, 4);
  const hasPlayerFilter = playerQuery.trim() !== '';
  const displayedAccounts = hasPlayerFilter ? filterAccounts(accounts, playerQuery, 'all') : recentAccounts;
  const defaultActive = Math.min(6, accounts.length);

  const quickActions: { id: string; label: string; hint: string; icon: React.ReactNode; page: PageId; opts?: NavOptions }[] = [
    { id: 'puzzles', label: 'Daily Puzzles', hint: '3 beginner · 3 hard · 3 master', icon: <Puzzle size={18} />, page: 'puzzles' },
    { id: 'coach', label: 'Coach Fen', hint: 'Learn an opening move by move', icon: <GraduationCap size={18} />, page: 'play', opts: { setupCategory: 'coach' } },
    { id: 'legends', label: 'Legend Bots', hint: 'Play 20 famous players', icon: <Crown size={18} />, page: 'playbot' },
    { id: 'blend', label: 'Play your blend', hint: bots.length ? `${bots.length} saved bot${bots.length === 1 ? '' : 's'}` : 'Play your custom opponent', icon: <Swords size={18} />, page: 'play', opts: { setupCategory: 'blend' } },
    { id: 'aivai', label: 'AI vs AI', hint: 'Watch two bots battle', icon: <Bot size={18} />, page: 'aivai' },
    { id: 'players', label: 'Create custom opponent', hint: defaultActive ? `${defaultActive} account${defaultActive === 1 ? '' : 's'} ready to blend` : 'Import games · blend up to 6 accounts', icon: <Upload size={18} />, page: 'players' },
    { id: 'scout', label: 'Player Insights', hint: 'Style · openings · tactics · Wrapped', icon: <Radar size={18} />, page: 'scout' },
    { id: 'board', label: 'Analysis board', hint: 'Try lines · replay classics · save ideas', icon: <Search size={18} />, page: 'board' },
    { id: 'games', label: 'Active games', hint: activeGames.length ? `${activeGames.length} game${activeGames.length === 1 ? '' : 's'} in progress` : 'Continue a saved game', icon: <Clock size={18} />, page: 'games' },
    { id: 'history', label: 'History', hint: historyGames.length ? `${historyGames.length} finished game${historyGames.length === 1 ? '' : 's'}` : 'Review your finished games', icon: <History size={18} />, page: 'history' },
    { id: 'analysis', label: 'Accuracy & Elo test', hint: analysis.running ? analysis.current || 'Analysis running in the background' : 'Analyze games and test the blend', icon: <Activity size={18} />, page: 'analysis' },
  ];

  return (
    <div className="page page-dashboard">
      <h1 className="page-title">Play like the players you <span className="text-accent">study</span></h1>

      <section className="stats-grid stats-grid-4">
        <Stat label="Imported players" value={accounts.length} hint={accounts.length ? `${recentAccounts.map((a) => a.displayName).slice(0, 2).join(', ')}${accounts.length > 2 ? '…' : ''}` : 'Add an account to begin'} icon={<Users size={18} />} />
        <Stat label="Completed games" value={totalGames.toLocaleString()} hint={totalGames ? 'Stored locally in IndexedDB' : 'Chess.com · Lichess · PGN'} icon={<Database size={18} />} />
        <Stat
          label="Engine-analyzed"
          value={totalGames ? `${Math.round((analyzedGames / totalGames) * 100)}%` : '0%'}
          hint={`${analyzedGames} of ${totalGames} games${analysis.running ? ' · analysis running' : ''}`}
          icon={<Activity size={18} />}
          tone={totalGames > 0 && analyzedGames === totalGames ? 'green' : 'default'}
        />
        <Stat
          label="Estimated Elo"
          value={allElo ? Math.round(allElo.elo) : '—'}
          hint={allElo ? `±${Math.round(allElo.stdev)} spread across games · not a site rating` : 'Needs engine analysis'}
          icon={<ShieldCheck size={18} />}
          tone={allElo ? 'green' : 'default'}
        />
      </section>

      <Card className="dash-players">
          <div className="card-header">
            <div className="card-header-main">
              <span className="card-header-icon"><Users size={18} /></span>
              <div>
                <h3 className="card-title">Your players</h3>
                <p className="card-subtitle">Accounts saved on this device. Open one in Insights for a full dossier.</p>
              </div>
            </div>
            <div className="card-header-action">
              <Button variant="ghost" size="sm" onClick={() => onNavigate('players')}>
                Manage <ArrowRight size={14} />
              </Button>
            </div>
          </div>

          {accounts.length > 1 && (
            <FilterBar
              count={`${displayedAccounts.length} of ${accounts.length} players`}
              onReset={hasPlayerFilter ? () => setPlayerQuery('') : undefined}
            >
              <FilterSearch
                value={playerQuery}
                onChange={setPlayerQuery}
                placeholder="Search your players…"
                ariaLabel="Search your players"
              />
            </FilterBar>
          )}

          {recentAccounts.length === 0 ? (
            <div className="dash-empty">
              <div className="dash-empty-icon"><Upload size={22} /></div>
              <div>
                <h4>No players imported yet</h4>
                <p>Start with any Chess.com or Lichess username, or drop in a PGN file. Every statistic in ChessBlend comes from the games you import.</p>
                <Button variant="primary" onClick={() => onNavigate('players')}>
                  <Upload size={16} /> Import your first player
                </Button>
              </div>
            </div>
          ) : displayedAccounts.length === 0 ? (
            <div className="filter-empty">No players match these filters.</div>
          ) : (
            <div className="dash-player-list">
              {displayedAccounts.map((account) => {
                const wins = account.games.filter((g) => g.result === 'win').length;
                const draws = account.games.filter((g) => g.result === 'draw').length;
                const losses = account.games.filter((g) => g.result === 'loss').length;
                const elo = summarizeGameElo(account.games);
                const analyzed = account.games.filter((g) => g.analysis).length;
                const tcs = account.games.reduce<Partial<Record<TimeClass, number>>>((acc, g) => {
                  acc[g.timeClass] = (acc[g.timeClass] ?? 0) + 1;
                  return acc;
                }, {});
                return (
                  <div className="dash-player-row" key={account.id}>
                    <Avatar name={account.displayName} size={44} />
                    <div className="dash-player-main">
                      <div className="dash-player-name">
                        <strong>{account.displayName}</strong>
                        {account.title && <Badge tone="amber">{account.title}</Badge>}
                        <PlatformBadge platform={account.platform} small />
                      </div>
                      <div className="dash-player-meta">
                        {account.games.length.toLocaleString()} games · {tcSummary(tcs)}
                        {analyzed < account.games.length ? ` · ${analyzed}/${account.games.length} analyzed` : ' · analyzed'}
                      </div>
                      <ScoreBar wins={wins} draws={draws} losses={losses} height={5} showLegend={false} />
                      {elo && GAME_PHASES.some((phase) => elo.phases[phase].elo !== null) && (
                        <div className="dash-phase-elo">
                          {GAME_PHASES.map((phase) => (
                            <span key={phase}>
                              {PHASE_LABEL[phase]} <strong>{elo.phases[phase].elo !== null ? Math.round(elo.phases[phase].elo!) : '—'}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="dash-player-side">
                      <div className="dash-player-elo">
                        <span>Est. Elo</span>
                        <strong>{elo ? Math.round(elo.elo) : '—'}</strong>
                      </div>
                      <div className="dash-player-actions">
                        <Button variant="ghost" size="sm" onClick={() => onNavigate('scout', { accountId: account.id })}>
                          <Radar size={14} /> Insights
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => onNavigate('play')}>
                          <Play size={14} /> Play
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
      </Card>

      <Card className="dash-quick">
        <div className="card-header">
          <div className="card-header-main">
            <span className="card-header-icon"><Radar size={18} /></span>
            <div>
              <h3 className="card-title">Quick actions</h3>
              <p className="card-subtitle">Everything runs locally after the assets load.</p>
            </div>
          </div>
        </div>
        <div className="quick-actions">
          {quickActions.map((action) => (
            <button
              key={action.id}
              type="button"
              className="quick-action"
              data-quick-action={action.id}
              onClick={() => onNavigate(action.page, action.opts)}
            >
              <span className="quick-icon">{action.icon}</span>
              <span><strong>{action.label}</strong><small>{action.hint}</small></span>
              <ArrowRight size={16} />
            </button>
          ))}
        </div>
      </Card>

      {analysis.running && (
        <Card className="dash-analysis-strip">
          <div className="dash-analysis-info">
            <span className="loader-orbit" />
            <div>
              <strong>{analysis.paused ? 'Analysis paused' : 'Analyzing games in the background'}</strong>
              <p>
                {analysis.current || `${analysis.done} of ${analysis.total} games complete at depth ${analysis.depth}`}
                {analysis.paused ? ' · resume from the Analysis page' : ''}
              </p>
            </div>
          </div>
          <div className="dash-analysis-progress">
            <ProgressBar value={analysis.done} max={Math.max(1, analysis.total)} />
            <span>{analysis.done} / {analysis.total}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('analysis')}>
            Open accuracy
          </Button>
        </Card>
      )}

      <p className="dashboard-footnote">
        <Clock size={13} /> Last opened {formatDate(Date.now())} · {formatPct(totalGames ? (analyzedGames / totalGames) * 100 : 0)} of stored games analyzed · Built for playstyle accuracy, not rating lookup.
      </p>
    </div>
  );
}
