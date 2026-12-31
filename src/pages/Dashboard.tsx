import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Clock,
  Cpu,
  Database,
  Play,
  Radar,
  ShieldCheck,
  Sparkles,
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
import { Board, fenFromLine } from '../components/Board';
import { FilterBar, FilterSearch } from '../components/Filters';
import { Avatar, Badge, Button, Card, PlatformBadge, ProgressBar, ScoreBar, Stat } from '../components/ui';
import { PuzzleTrainerCard } from '../components/PuzzleTrainerCard';

const HERO_LINE = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6', 'O-O', 'd6', 'c3', 'O-O'];

function tcSummary(counts: Partial<Record<TimeClass, number>>): string {
  const entries = (Object.entries(counts) as [TimeClass, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!entries.length) return 'No games yet';
  return entries.slice(0, 3).map(([tc, n]) => `${tc} ${n}`).join(' · ');
}

export function Dashboard({ onNavigate }: { onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  const { accounts, bots, analysis, analysis: _a } = useApp();
  const [playerQuery, setPlayerQuery] = useState('');
  const heroFen = useMemo(() => fenFromLine(HERO_LINE), []);

  const totalGames = accounts.reduce((s, a) => s + a.games.length, 0);
  const analyzedGames = accounts.reduce((s, a) => s + a.games.filter((g) => g.analysis).length, 0);
  const allElo = useMemo(() => summarizeGameElo(accounts.flatMap((a) => a.games)), [accounts]);
  const recentAccounts = accounts.slice(0, 4);
  const hasPlayerFilter = playerQuery.trim() !== '';
  const displayedAccounts = hasPlayerFilter ? filterAccounts(accounts, playerQuery, 'all') : recentAccounts;
  const defaultActive = Math.min(6, accounts.length);

  return (
    <div className="page page-dashboard">
      <section className="hero-card">
        <div className="hero-copy">
          <div className="eyebrow">
            <Sparkles size={13} /> Human chess, blended
          </div>
          <h1 className="hero-title">
            Play like the players
            <br />
            you <span className="text-accent">study.</span>
          </h1>
          <p className="hero-text">
            Import real games from Chess.com, Lichess or PGN. ChessBlend learns each player&apos;s openings, habits and
            mistakes, then blends up to six players into one human-like opponent powered by Maia-3 and Stockfish.
          </p>
          <div className="hero-actions">
            <Button variant="primary" size="lg" onClick={() => onNavigate('players')}>
              <Upload size={18} /> Import games
            </Button>
            <Button variant="secondary" size="lg" onClick={() => onNavigate('play')}>
              <Play size={18} /> Play a bot
            </Button>
          </div>
          <div className="hero-engines">
            <span><i className="pulse-dot" /> Stockfish 19 Lite · local WASM</span>
            <span><i className="pulse-dot" /> Maia-3 5M · local ONNX</span>
            <span><i className="pulse-dot" /> Data stays in this browser</span>
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-board-glow" />
          <div className="hero-board">
            <Board
              fen={heroFen}
              orientation="w"
              coordinates
              animations={false}
              interactive={false}
              size="hero"
            />
          </div>
          <div className="floating-chip chip-top">
            <span className="chip-icon"><Cpu size={15} /></span>
            <div>
              <strong>Maia-3 + Stockfish 19</strong>
              <small>Human moves, engine-checked</small>
            </div>
          </div>
          <div className="floating-chip chip-bottom">
            <span className="chip-icon"><Activity size={15} /></span>
            <div>
              <strong>{allElo ? `≈ ${Math.round(allElo.elo)} Elo` : 'Estimated Elo'}</strong>
              <small>{allElo ? `from ${allElo.games} analyzed game${allElo.games === 1 ? '' : 's'}` : 'from engine move quality'}</small>
            </div>
          </div>
        </div>
      </section>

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

      <PuzzleTrainerCard accounts={accounts} onNavigate={onNavigate} />

      <div className="dashboard-grid">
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

        <div className="dash-side">
          <Card className="dash-pipeline">
            <div className="card-header">
              <div className="card-header-main">
                <span className="card-header-icon"><Swords size={18} /></span>
                <div>
                  <h3 className="card-title">How the blend works</h3>
                  <p className="card-subtitle">No ratings or game dates enter the bot&apos;s Elo estimate.</p>
                </div>
              </div>
            </div>
            <ol className="pipeline-list">
              <li>
                <span className="pipeline-no">1</span>
                <div>
                  <strong>Import &amp; deduplicate</strong>
                  <p>All completed standard games, equal weight regardless of age. Duplicates are removed by game ID.</p>
                </div>
              </li>
              <li>
                <span className="pipeline-no">2</span>
                <div>
                  <strong>Engine analysis</strong>
                  <p>Stockfish 19 scores every position. Average centipawn loss per game becomes an estimated performance — rounded, never taken from account ratings.</p>
                </div>
              </li>
              <li>
                <span className="pipeline-no">3</span>
                <div>
                  <strong>Play human-like moves</strong>
                  <p>Maia-3 predicts moves at the blended Elo. The player&apos;s historical choices are mixed in, then Stockfish removes unrealistic blunders for the chosen difficulty.</p>
                </div>
              </li>
            </ol>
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
              <button type="button" className="quick-action" onClick={() => onNavigate('players')}>
                <span className="quick-icon"><Upload size={18} /></span>
                <span><strong>Import &amp; blend</strong><small>{defaultActive ? `${defaultActive} account${defaultActive === 1 ? '' : 's'} ready to blend` : 'Up to 6 accounts with sliders'}</small></span>
                <ArrowRight size={16} />
              </button>
              <button type="button" className="quick-action" onClick={() => onNavigate('scout')}>
                <span className="quick-icon"><Radar size={18} /></span>
                <span><strong>Analyze a player</strong><small>Overview · Psychology · Openings · Tactics · Rivals</small></span>
                <ArrowRight size={16} />
              </button>
              <button type="button" className="quick-action" onClick={() => onNavigate('analysis')}>
                <span className="quick-icon"><Activity size={18} /></span>
                <span><strong>Accuracy &amp; Elo test</strong><small>{analysis.running ? analysis.current || 'Background analysis running' : 'Estimated Elo, held-out move test'}</small></span>
                <ArrowRight size={16} />
              </button>
              <button type="button" className="quick-action" onClick={() => onNavigate('play')}>
                <span className="quick-icon"><Play size={18} /></span>
                <span><strong>Play the blend</strong><small>{bots.length ? `${bots.length} saved bot${bots.length === 1 ? '' : 's'}` : 'Seven difficulty offsets from −600 to +600'}</small></span>
                <ArrowRight size={16} />
              </button>
            </div>
          </Card>
        </div>
      </div>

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
