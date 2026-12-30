import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  Brain,
  Calendar,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Info,
  Layers,
  Lightbulb,
  LoaderCircle,
  Play,
  Radar,
  RefreshCw,
  Repeat,
  RotateCcw,
  Save,
  Search,
  Shield,
  Sparkles,
  Swords,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Users,
} from 'lucide-react';
import {
  EMPTY_FILTER,
  TIME_CLASSES,
  type Color,
  type GameFilter,
  type PlayerAccount,
  type ScoutPreset,
  type TimeClass,
} from '../types';
import { useApp } from '../state/AppContext';
import type { NavOptions, PageId } from '../nav';
import { formatDate, formatEval, formatPct } from '../lib/chess';
import { GAME_PHASES, PHASE_LABEL, analysisMatches } from '../lib/analysis';
import { estimateFromFilteredGames, scanScoutData, type Insight, type OpeningRow, type RivalRow, type ScoutData, type ScoutScanProgress } from '../lib/scout';
import { ARCHETYPES, classifyArchetype, type ArchetypeId, type ArchetypeResult } from '../lib/archetypes';
import { buildChessWrapped, wrappedGamesFor, type WrappedFilters } from '../lib/wrapped';
import { ChessWrapped, EMPTY_WRAPPED_DRAFT, wrappedFiltersFromDraft, type WrappedDraftFilters } from '../components/ChessWrapped';
import { GameViewer } from '../components/GameViewer';
import { RadarChart } from '../components/Radar';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Modal,
  Notice,
  PlatformBadge,
  ProgressBar,
  ResultPill,
  ScoreBar,
  Tabs,
} from '../components/ui';

const TC_LABEL: Record<TimeClass, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Correspondence',
  other: 'Other',
};

type ScoutTab = 'overview' | 'psychology' | 'openings' | 'tactics' | 'rivals';

const SCOUT_TABS: { id: ScoutTab; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <Radar size={15} /> },
  { id: 'psychology', label: 'Psychology', icon: <Brain size={15} /> },
  { id: 'openings', label: 'Openings', icon: <BookOpen size={15} /> },
  { id: 'tactics', label: 'Tactics', icon: <Crosshair size={15} /> },
  { id: 'rivals', label: 'Rivals', icon: <Users size={15} /> },
];

const ARCHETYPE_ICON: Record<ArchetypeId, React.ReactNode> = {
  aggressor: <Swords size={22} />,
  boa: <Repeat size={22} />,
  universal: <Sparkles size={22} />,
  'iron-wall': <Shield size={22} />,
  endgame: <Target size={22} />,
  romantic: <Lightbulb size={22} />,
};

function countInsights(items: Insight[], tone?: Insight['tone']) {
  return tone ? items.filter((i) => i.tone === tone).length : items.length;
}

function sameFilter(a: GameFilter, b: GameFilter): boolean {
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.color === b.color &&
    a.timeClasses.length === b.timeClasses.length &&
    TIME_CLASSES.every((tc) => a.timeClasses.includes(tc) === b.timeClasses.includes(tc))
  );
}

function overallStyleExplanation(scout: ScoutData, archetype: ArchetypeResult | null): string {
  const value = (key: string) => scout.overview.style.find((s) => s.key === key)?.value ?? null;
  const word = (v: number | null) => (v === null ? 'pending' : v >= 67 ? 'high' : v >= 34 ? 'moderate' : 'low');
  let text = `Overall, this profile has ${word(value('aggression'))} aggression, ${word(value('tactics'))} tacticality, ${word(value('consistency'))} consistency and ${word(value('endgame'))} endgame frequency.`;
  if (archetype) {
    text += ` The closest model is ${archetype.archetype.name} (${archetype.archetype.legend}): ${archetype.archetype.tagline.toLowerCase()}.`;
  }
  return `${text} These style scores describe habits in this sample; they are not ratings or percentile ranks.`;
}

function InsightList({ items }: { items: Insight[] }) {
  return (
    <ul className="insight-list">
      {items.map((item, i) => (
        <li key={i} className={`insight-item insight-${item.tone}`}>
          <span className="insight-icon">
            {item.tone === 'positive' ? <TrendingUp size={15} /> : item.tone === 'negative' ? <TrendingDown size={15} /> : <Info size={15} />}
          </span>
          <div>
            <strong>{item.title}</strong>
            <p>{item.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function OpeningTable({
  rows,
  limit,
  showAll,
  onToggle,
  emptyText,
}: {
  rows: OpeningRow[];
  limit: number;
  showAll: boolean;
  onToggle: () => void;
  emptyText: string;
}) {
  if (!rows.length) return <p className="muted-note">{emptyText}</p>;
  const visible = showAll ? rows : rows.slice(0, limit);
  return (
    <>
      <div className="table-wrap">
        <table className="data-table opening-table">
          <thead>
            <tr>
              <th>Opening / variation</th>
              <th>ECO</th>
              <th className="num">Games</th>
              <th className="num">Score</th>
              <th>W / D / L</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.key}>
                <td>
                  <strong>{row.variation === row.family ? row.family : row.variation}</strong>
                  {row.variation !== row.family && <span className="cell-sub">{row.family}</span>}
                  {row.isGambit && <Badge tone="amber">Gambit</Badge>}
                </td>
                <td><span className="eco-code">{row.eco || '—'}</span></td>
                <td className="num">{row.games}</td>
                <td className={`num ${row.scorePct >= 60 ? 'good-text' : row.scorePct <= 35 ? 'bad-text' : ''}`}>{row.scorePct.toFixed(0)}%</td>
                <td>
                  <div className="wdl-cell">
                    <span>{row.wins} / {row.draws} / {row.losses}</span>
                    <ScoreBar wins={row.wins} draws={row.draws} losses={row.losses} showLegend={false} height={5} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > limit && (
        <button type="button" className="link-btn table-toggle" onClick={onToggle}>
          {showAll ? 'Show top lines' : `Show all ${rows.length} lines`} {showAll ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      )}
    </>
  );
}

function RivalMiniCard({ rival, active, onSelect }: { rival: RivalRow; active: boolean; onSelect: () => void }) {
  return (
    <button type="button" className={`rival-mini ${active ? 'is-active' : ''}`} onClick={onSelect}>
      <Avatar name={rival.opponent} size={32} />
      <div className="rival-mini-main">
        <strong>{rival.opponent}</strong>
        <span>{rival.games} games · {rival.wins}W {rival.draws}D {rival.losses}L</span>
      </div>
      <div className={`rival-score ${rival.scorePct >= 60 ? 'good-text' : rival.scorePct <= 35 ? 'bad-text' : ''}`}>{rival.scorePct.toFixed(0)}%</div>
    </button>
  );
}

function RivalDetail({
  rival,
  accountId,
  onReplay,
}: {
  rival: RivalRow | null;
  accountId: string;
  onReplay: (recordId: string) => void;
}) {
  const { accounts } = useApp();
  const account = accounts.find((a) => a.id === accountId);
  if (!rival || !account) {
    return <p className="muted-note">Select a rival to see the head-to-head record, opening breakdown and game replays.</p>;
  }
  const games = account.games.filter((g) => rival.gameRecordIds.includes(g.recordId)).sort((a, b) => (b.date || 0) - (a.date || 0));
  return (
    <div className="rival-detail">
      <div className="rival-detail-head">
        <Avatar name={rival.opponent} size={46} />
        <div>
          <h3>{rival.opponent}</h3>
          <p>
            Head-to-head {rival.wins}W {rival.draws}D {rival.losses}L · score {rival.scorePct.toFixed(0)}% · n={rival.games}
            {rival.firstDate && rival.lastDate ? ` · ${formatDate(rival.firstDate)} → ${formatDate(rival.lastDate)}` : ''}
          </p>
        </div>
        <div className="rival-detail-score">{rival.scorePct.toFixed(0)}%</div>
      </div>
      <div className="rival-openings">
        <h4>Opening breakdown vs {rival.opponent}</h4>
        {rival.openings.length ? (
          <div className="rival-opening-list">
            {rival.openings.map((o) => (
              <div key={o.name} className="rival-opening-row">
                <span>{o.name}</span>
                <div className="rival-opening-bar"><i style={{ width: `${o.scorePct}%` }} /></div>
                <strong>{o.scorePct.toFixed(0)}%</strong>
                <small>{o.games} game{o.games === 1 ? '' : 's'}</small>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted-note">No opening data.</p>
        )}
      </div>
      <div className="rival-games">
        <h4>Games ({games.length})</h4>
        <div className="rival-games-list">
          {games.map((g) => (
            <div className="rival-game-row" key={g.recordId}>
              <span className="rival-game-date">{formatDate(g.date || 0)}</span>
              <span className="rival-game-color">{g.playerColor === 'w' ? 'White' : 'Black'}</span>
              <ResultPill result={g.result} />
              <span className="rival-game-opening">{g.opening || 'Unclassified'}</span>
              <span className="rival-game-tc">{g.timeControl || TC_LABEL[g.timeClass]}</span>
              <Button variant="secondary" size="sm" onClick={() => onReplay(g.recordId)}>
                <Play size={13} /> Replay
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Scout({
  initialAccountId,
  initialTab,
  onNavigate,
}: {
  initialAccountId?: string;
  initialTab?: string;
  onNavigate: (page: PageId, opts?: NavOptions) => void;
}) {
  const { accounts, presets, addPreset, removePreset, settings, pushToast, analysis, startAnalysis, resumeAnalysis } = useApp();
  const [accountId, setAccountId] = useState<string>(() => {
    if (initialAccountId && accounts.some((a) => a.id === initialAccountId)) return initialAccountId;
    return accounts[0]?.id ?? '';
  });
  // Filter controls edit a draft. The Insights page and archetype update when the user presses Rescan.
  const [filter, setFilter] = useState<GameFilter>({ ...EMPTY_FILTER, timeClasses: [...EMPTY_FILTER.timeClasses] });
  const [appliedFilter, setAppliedFilter] = useState<GameFilter>({ ...EMPTY_FILTER, timeClasses: [...EMPTY_FILTER.timeClasses] });
  const [tab, setTab] = useState<ScoutTab>(() => (SCOUT_TABS.some((t) => t.id === initialTab) ? (initialTab as ScoutTab) : 'overview'));
  const [viewingRecordId, setViewingRecordId] = useState<string | null>(null);
  const [viewingPly, setViewingPly] = useState<number | null>(null);
  const [brilliantPly, setBrilliantPly] = useState<number | null>(null);
  const [showAllWhite, setShowAllWhite] = useState(false);
  const [showAllBlack, setShowAllBlack] = useState(false);
  const [rivalKey, setRivalKey] = useState<string | null>(null);
  const [rivalSearch, setRivalSearch] = useState('');
  const [showAllRivals, setShowAllRivals] = useState(false);
  const [presetOpen, setPresetOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [archetypeInfoOpen, setArchetypeInfoOpen] = useState(false);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [wrappedDraft, setWrappedDraft] = useState<WrappedDraftFilters>({ ...EMPTY_WRAPPED_DRAFT });
  // Wrapped report filters exist only after the user clicks Generate Wrapped.
  const [wrappedFilters, setWrappedFilters] = useState<WrappedFilters | null>(null);
  const [scoutState, setScoutState] = useState<{ accountId: string; data: ScoutData } | null>(null);
  const [scanProgress, setScanProgress] = useState<ScoutScanProgress | null>(null);

  useEffect(() => {
    if (accounts.length === 0) {
      setAccountId('');
      return;
    }
    if (!accounts.some((a) => a.id === accountId)) setAccountId(accounts[0].id);
  }, [accounts, accountId]);

  useEffect(() => {
    if (initialAccountId && accounts.some((a) => a.id === initialAccountId)) setAccountId(initialAccountId);
    if (initialTab && SCOUT_TABS.some((t) => t.id === initialTab)) setTab(initialTab as ScoutTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAccountId, initialTab]);

  const account: PlayerAccount | undefined = accounts.find((a) => a.id === accountId);
  const scout: ScoutData | null = account && scoutState?.accountId === account.id ? scoutState.data : null;
  const scanning = scanProgress !== null || (!!account && scout === null);

  // Scan the selected player's games in short slices. The progress bar paints
  // between slices, and the same path runs for the first scan and every Rescan.
  useEffect(() => {
    if (!account) {
      setScoutState(null);
      setScanProgress(null);
      return;
    }
    let cancelled = false;
    let frame = 0;
    const steps = scanScoutData(account, appliedFilter);
    const run = () => {
      if (cancelled) return;
      const started = performance.now();
      let step = steps.next();
      while (!step.done && performance.now() - started < 12) step = steps.next();
      if (cancelled) return;
      if (step.done) {
        setScoutState({ accountId: account.id, data: step.value });
        setScanProgress(null);
        return;
      }
      setScanProgress(step.value);
      frame = requestAnimationFrame(run);
    };
    setScanProgress({ progress: 1, stage: 'Filtering games' });
    frame = requestAnimationFrame(run);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [account, appliedFilter]);

  const eloEstimate = useMemo(
    () => (account ? estimateFromFilteredGames(account, appliedFilter) : null),
    [account, appliedFilter],
  );
  const archetypeResult = useMemo(
    () => (scout && scout.sample.games > 0 ? classifyArchetype(scout) : null),
    [scout],
  );
  const filtersDirty = !sameFilter(filter, appliedFilter);
  const wrappedReport = useMemo(
    () => (wrappedOpen && account && wrappedFilters ? buildChessWrapped(account, appliedFilter, wrappedFilters) : null),
    [wrappedOpen, account, appliedFilter, wrappedFilters],
  );
  // Games in the generated Wrapped filter, used to show how much of the sample is analyzed.
  const wrappedGames = useMemo(
    () => (account && wrappedFilters ? wrappedGamesFor(account, appliedFilter, wrappedFilters) : []),
    [account, appliedFilter, wrappedFilters],
  );
  const wrappedAnalyzed = useMemo(
    () => wrappedGames.filter((g) => analysisMatches(g.analysis, settings.analysisDepth)).length,
    [wrappedGames, settings.analysisDepth],
  );
  const wrappedNeedsAnalysis = wrappedAnalyzed < wrappedGames.length;
  // Use the existing background analysis queue; it skips games that are already analyzed.
  // An unpaused run already has every unanalyzed game queued, so leave it alone.
  const startWrappedAnalysis = (filters: WrappedFilters) => {
    if (!account) return;
    const games = wrappedGamesFor(account, appliedFilter, filters);
    const analyzed = games.filter((g) => analysisMatches(g.analysis, settings.analysisDepth)).length;
    if (analyzed >= games.length) return;
    if (analysis.paused) resumeAnalysis();
    else if (!analysis.running) startAnalysis(settings.analysisDepth, true);
  };
  const openWrapped = () => {
    setWrappedDraft({ ...EMPTY_WRAPPED_DRAFT });
    setWrappedFilters(null);
    setWrappedOpen(true);
  };
  const changeWrappedFilters = (next: WrappedDraftFilters) => {
    setWrappedDraft(next);
    // A filter change hides the report and needs a new click on Generate Wrapped.
    if (!wrappedFilters) return;
    const generated = wrappedFiltersFromDraft(next);
    const same =
      generated !== null &&
      generated.timeControl === wrappedFilters.timeControl &&
      generated.gameLimit === wrappedFilters.gameLimit;
    if (!same) setWrappedFilters(null);
  };
  const generateWrapped = () => {
    if (!account) return;
    const next = wrappedFiltersFromDraft(wrappedDraft);
    if (!next) return;
    setWrappedFilters(next);
    startWrappedAnalysis(next);
  };
  const runWrappedAnalysis = () => {
    if (wrappedFilters) startWrappedAnalysis(wrappedFilters);
  };
  const closeWrapped = () => {
    setWrappedOpen(false);
    setWrappedFilters(null);
  };

  // Reset rival selection when account or the rescanned sample changes.
  useEffect(() => {
    setRivalKey(null);
    setShowAllWhite(false);
    setShowAllBlack(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, appliedFilter]);

  const setFilterField = <K extends keyof GameFilter>(key: K, value: GameFilter[K]) => {
    setFilter((prev) => ({ ...prev, [key]: value }));
    setSelectedPresetId('');
    setPresetOpen(false);
  };

  const toggleTC = (tc: TimeClass) => {
    setFilter((prev) => ({
      ...prev,
      timeClasses: prev.timeClasses.includes(tc) ? prev.timeClasses.filter((t) => t !== tc) : [...prev.timeClasses, tc],
    }));
    setSelectedPresetId('');
  };

  const runScan = (next: GameFilter) => {
    const copy = { ...next, timeClasses: [...next.timeClasses] };
    setAppliedFilter(copy);
    setPresetOpen(false);
  };

  const rescan = () => {
    runScan(filter);
  };

  const resetFilter = () => {
    const empty = { ...EMPTY_FILTER, timeClasses: [...EMPTY_FILTER.timeClasses] };
    setFilter(empty);
    runScan(empty);
    setSelectedPresetId('');
  };

  const applyPreset = (id: string) => {
    setSelectedPresetId(id);
    const preset = presets.find((p) => p.id === id);
    if (!preset) return;
    setAccountId(preset.accountId);
    setFilter({ ...preset.filter, timeClasses: [...preset.filter.timeClasses] });
    runScan(preset.filter);
    pushToast(`Applied preset “${preset.name}”.`, 'info');
  };

  const savePreset = async () => {
    if (!account) return;
    const name = presetName.trim();
    if (!name) {
      pushToast('Give the preset a name first.', 'info');
      return;
    }
    const preset: ScoutPreset = {
      id: `preset:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
      name,
      accountId: account.id,
      filter: { ...filter, timeClasses: [...filter.timeClasses] },
      createdAt: Date.now(),
    };
    await addPreset(preset);
    // Only mark the preset selected when the page already shows the same filters.
    setSelectedPresetId(filtersDirty ? '' : preset.id);
    setPresetName('');
    setPresetOpen(false);
    pushToast(
      filtersDirty
        ? `Saved Insights preset “${name}” locally. Press Rescan to apply these filters.`
        : `Saved Insights preset “${name}” locally.`,
      'success',
    );
  };

  const deletePreset = async () => {
    const preset = presets.find((p) => p.id === selectedPresetId);
    if (!preset) return;
    await removePreset(preset.id);
    setSelectedPresetId('');
    pushToast(`Deleted preset “${preset.name}”.`, 'info');
  };

  const viewingGame = viewingRecordId && account ? account.games.find((g) => g.recordId === viewingRecordId) ?? null : null;

  // Open the viewer at the start of a game, or at a specific brilliant move.
  const openGame = (recordId: string, opts?: { ply?: number; brilliant?: number }) => {
    setViewingPly(opts?.ply ?? null);
    setBrilliantPly(opts?.brilliant ?? null);
    setViewingRecordId(recordId);
  };

  const closeViewer = () => {
    setViewingRecordId(null);
    setViewingPly(null);
    setBrilliantPly(null);
  };

  if (!accounts.length) {
    return (
      <div className="page page-scout">
        <div className="page-header">
          <div>
            <div className="eyebrow">Player Insights</div>
            <h1 className="page-title">Know your opponent</h1>
            <p className="page-subtitle">A five-part dossier built only from the games you import: overview, psychology, openings, tactics and rivals.</p>
          </div>
        </div>
        <Card>
          <EmptyState
            icon={<Radar size={28} />}
            title="Import a player to analyze"
            action={<Button variant="primary" onClick={() => onNavigate('players')}>Import games</Button>}
          >
            Player Insights works on one account at a time, separately from any blend. Import a Chess.com or Lichess account, or a PGN file, then return here.
          </EmptyState>
        </Card>
      </div>
    );
  }

  const selectedRival =
    scout?.rivals.all.find((r) => r.key === rivalKey) ??
    scout?.rivals.frequent[0] ??
    scout?.rivals.all[0] ??
    null;
  const rivalRows = (scout?.rivals.all ?? []).filter((r) => r.opponent.toLowerCase().includes(rivalSearch.trim().toLowerCase()));
  const visibleRivals = showAllRivals ? rivalRows : rivalRows.slice(0, 8);
  const sample = scout?.sample;

  return (
    <div className="page page-scout">
      <div className="page-header">
        <div>
          <div className="eyebrow">Player Insights</div>
          <h1 className="page-title">Know your opponent</h1>
          <p className="page-subtitle">
            One player, scouted independently of any blend. Every number below is calculated from the imported games in the current filter; sample sizes and denominators are shown next to the statistic.
          </p>
        </div>
        <div className="page-actions">
          <Button
            variant={filtersDirty ? 'primary' : 'secondary'}
            onClick={rescan}
            disabled={!account || scanning}
            title="Recalculate every Insights tab and the archetype from the current filters"
          >
            {scanning ? <LoaderCircle size={16} className="spin" /> : <RefreshCw size={16} />} {scanning ? 'Scanning…' : 'Rescan'}
          </Button>
          <Button
            variant="secondary"
            className="wrapped-open-btn"
            onClick={openWrapped}
            disabled={!account || !sample || sample.games === 0}
            title={!sample || sample.games === 0 ? 'No games match the current filter' : `Open Chess Wrapped for ${account?.displayName ?? 'this player'}`}
          >
            <Sparkles size={16} /> Create Chess Wrapped
          </Button>
          <Button variant="secondary" onClick={() => onNavigate('players')}>
            <Users size={16} /> Import more games
          </Button>
          <Button variant="primary" onClick={() => onNavigate('play')}>
            <Swords size={16} /> Play a blend
          </Button>
        </div>
      </div>

      {scanning && (
        <Card className="scout-scan-card" role="status" aria-live="polite">
          <div className="scout-scan-head">
            <span className="scout-scan-title">
              <LoaderCircle size={15} className="spin" /> {scanProgress?.stage ?? 'Scanning games'}…
            </span>
            <strong>{Math.round(scanProgress?.progress ?? 0)}%</strong>
          </div>
          <ProgressBar value={scanProgress?.progress ?? 0} max={100} tone="green" height={7} label="Player Insights scan progress" />
          <p className="scout-scan-note">The report updates when the scan finishes.</p>
        </Card>
      )}

      {account && archetypeResult && (
        <Card className="archetype-card">
          <div className="archetype-banner">
            <div className="archetype-icon" aria-hidden="true">
              {ARCHETYPE_ICON[archetypeResult.archetype.id]}
            </div>
            <div className="archetype-main">
              <div className="archetype-kicker">
                <span className="eyebrow">Player archetype</span>
                <span className="archetype-player">{account.displayName}</span>
              </div>
              <div className="archetype-title-row">
                <h2 className="archetype-name">{archetypeResult.archetype.name}</h2>
                <Badge tone="purple">Model: {archetypeResult.archetype.legend}</Badge>
              </div>
              <p className="archetype-tagline">{archetypeResult.archetype.tagline}</p>
              <p className="archetype-desc">{archetypeResult.archetype.description}</p>
              <ul className="archetype-evidence" aria-label="Why this archetype">
                {archetypeResult.evidence.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
              {archetypeResult.sampleNote && (
                <p className="archetype-note"><TriangleAlert size={13} /> {archetypeResult.sampleNote}</p>
              )}
            </div>
            <div className="archetype-side">
              <Button
                variant="secondary"
                size="sm"
                className="archetype-help-btn"
                onClick={() => setArchetypeInfoOpen(true)}
                aria-label="Show all player archetypes"
                title="Show all archetypes"
              >
                ?
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Account selector + filters */}
      <Card className="scout-controls">
        <div className="scout-account-bar">
          <div className="scout-account-pick">
            <label className="field">
              <span>Player to analyze</span>
              <select value={accountId} onChange={(e) => { setAccountId(e.target.value); setSelectedPresetId(''); }}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.displayName} · {a.platform === 'chesscom' ? 'Chess.com' : a.platform === 'lichess' ? 'Lichess' : 'PGN'} · {a.games.length} games
                  </option>
                ))}
              </select>
            </label>
          </div>
          {account && (
            <div className="scout-account-summary">
              <Avatar name={account.displayName} size={46} />
              <div>
                <strong>{account.displayName}{account.title ? ` · ${account.title}` : ''}</strong>
                <span>
                  <PlatformBadge platform={account.platform} small /> {account.games.length.toLocaleString()} games stored · imported {formatDate(account.importedAt)}
                </span>
              </div>
            </div>
          )}
          <div className="scout-preset-bar">
            <label className="field field-inline">
              <span>Saved preset</span>
              <select value={selectedPresetId} onChange={(e) => applyPreset(e.target.value)}>
                <option value="">None</option>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <Button variant="secondary" size="sm" onClick={() => setPresetOpen(true)}>
              <Save size={14} /> Save preset
            </Button>
            {selectedPresetId && (
              <Button variant="ghost" size="icon" onClick={() => void deletePreset()} aria-label="Delete selected preset" title="Delete selected preset">
                <Trash2 size={15} />
              </Button>
            )}
          </div>
        </div>

        <div className="scout-filters">
          <div className="filter-group">
            <span className="filter-label"><Calendar size={14} /> Dates</span>
            <div className="date-range">
              <input type="date" value={filter.from} max={filter.to || undefined} onChange={(e) => setFilterField('from', e.target.value)} aria-label="From date" />
              <span>to</span>
              <input type="date" value={filter.to} min={filter.from || undefined} onChange={(e) => setFilterField('to', e.target.value)} aria-label="To date" />
            </div>
          </div>
          <div className="filter-group">
            <span className="filter-label">Color</span>
            <div className="segmented">
              <button type="button" className={filter.color === 'all' ? 'is-active' : ''} onClick={() => setFilterField('color', 'all')}>All</button>
              <button type="button" className={filter.color === 'w' ? 'is-active' : ''} onClick={() => setFilterField('color', 'w')}>White</button>
              <button type="button" className={filter.color === 'b' ? 'is-active' : ''} onClick={() => setFilterField('color', 'b')}>Black</button>
            </div>
          </div>
          <div className="filter-group filter-group-tc">
            <span className="filter-label">Time controls</span>
            <div className="tc-toggle-row">
              {TIME_CLASSES.map((tc) => (
                <button
                  type="button"
                  key={tc}
                  className={`tc-toggle ${filter.timeClasses.includes(tc) ? 'is-active' : ''}`}
                  onClick={() => toggleTC(tc)}
                  aria-pressed={filter.timeClasses.includes(tc)}
                >
                  {TC_LABEL[tc]}
                </button>
              ))}
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={resetFilter} className="filter-reset">
            <RotateCcw size={14} /> Reset
          </Button>
        </div>

        {filtersDirty && (
          <div className="scout-pending-note" role="status">
            <Info size={14} /> Filters changed. Press <strong>Rescan</strong> at the top to update the Insights page and archetype.
          </div>
        )}

        {sample && (
          <div className="scout-sample-strip">
            <div className="sample-strip-main">
              <Badge tone={sample.games === 0 ? 'red' : 'green'}>Sample: {sample.games} of {sample.totalAccountGames} stored games</Badge>
              <span>{sample.wins}W {sample.draws}D {sample.losses}L · score {sample.scorePct.toFixed(0)}%</span>
              <span>{sample.analyzedGames} analyzed ({sample.analyzedMoves} player moves)</span>
              <span>{sample.whiteGames} as White · {sample.blackGames} as Black</span>
              {sample.firstDate && sample.lastDate && <span>{formatDate(sample.firstDate)} → {formatDate(sample.lastDate)}</span>}
            </div>
            <div className="sample-strip-bar">
              <ScoreBar wins={sample.wins} draws={sample.draws} losses={sample.losses} showLegend={false} height={6} />
            </div>
          </div>
        )}
      </Card>

      {scanning && !scout ? null : !account || !scout || !sample || sample.games === 0 ? (
        <Card>
          <EmptyState
            icon={<Search size={26} />}
            title="No games match this filter"
            action={<Button variant="secondary" onClick={resetFilter}><RotateCcw size={15} /> Reset filters</Button>}
          >
            The current date, color and time-control filters leave no games. Widen the filter; statistics are never filled from outside the selected sample.
          </EmptyState>
        </Card>
      ) : (
        <>
          <Tabs
            className="scout-tabs"
            value={tab}
            onChange={(id) => setTab(id as ScoutTab)}
            tabs={SCOUT_TABS.map((t) => ({
              ...t,
              badge:
                t.id === 'openings'
                  ? scout.openings.variations.length
                  : t.id === 'rivals'
                    ? scout.rivals.all.length
                    : undefined,
            }))}
          />

          {/* ============================== OVERVIEW ============================== */}
          {tab === 'overview' && (
            <div className="scout-tab-body">
              <Card className="scout-elo-card">
                <CardHeader
                  icon={<Shield size={18} />}
                  title={`Estimated Elo from ${sample.games} selected game${sample.games === 1 ? '' : 's'}`}
                  subtitle={`Uses only Stockfish move quality from the current filtered sample. Chess.com and Lichess ratings are never used.${sample.analyzedGames < sample.games ? ` ${sample.analyzedGames} of ${sample.games} selected games are analyzed so far.` : ''}`}
                />
                {eloEstimate ? (
                  <>
                    <div className="phase-elo-grid">
                      <div className="phase-elo-main">
                        <span>Overall Elo</span>
                        <strong>{Math.round(eloEstimate.elo)}</strong>
                        <small>{eloEstimate.games} analyzed game{eloEstimate.games === 1 ? '' : 's'} · ±{Math.round(eloEstimate.stdev)} spread · {eloEstimate.accuracy.toFixed(1)}% accuracy</small>
                      </div>
                      {GAME_PHASES.map((phase) => {
                        const data = eloEstimate.phases[phase];
                        return (
                          <div className="phase-elo-item" key={phase}>
                            <span>{PHASE_LABEL[phase]} Elo</span>
                            <strong>{data.elo !== null ? Math.round(data.elo) : '—'}</strong>
                            <small>
                              {data.elo !== null && data.accuracy !== null && data.acpl !== null
                                ? `${data.moves} moves · ${data.games} game${data.games === 1 ? '' : 's'} · ${data.accuracy.toFixed(1)}% acc · ${data.acpl.toFixed(1)} cp`
                                : 'No analyzed moves in this phase yet'}
                            </small>
                          </div>
                        );
                      })}
                    </div>
                    <p className="scout-elo-note">
                      Opening = before ply 20 with at least 26 non-pawn material points. Endgame = from ply 24 with 13 or fewer. Other moves count as middlegame. Each phase Elo uses only that phase&apos;s moves in the selected games.
                    </p>
                  </>
                ) : (
                  <p className="muted-note">
                    No analyzed games in this sample yet. Stockfish analysis grades the moves first; the Elo estimate then uses those selected games only.
                  </p>
                )}
              </Card>

              <div className="scout-overview-top">
                <Card className="predict-card">
                  <div className="mini-kicker"><Repeat size={15} /> Predictability</div>
                  <div className="big-metric">
                    {scout.overview.predictability.value !== null ? `${Math.round(scout.overview.predictability.value * 100)}%` : '—'}
                  </div>
                  <ProgressBar value={(scout.overview.predictability.value ?? 0) * 100} height={9} />
                  <p>
                    {scout.overview.predictability.value !== null
                      ? `Average share of the most frequent move at positions the player reached at least twice. Weighted across ${scout.overview.predictability.positions} repeated position${scout.overview.predictability.positions === 1 ? '' : 's'} (${scout.overview.predictability.playerMoves} player-move instances).`
                      : 'No position has been reached twice in this sample yet, so predictability cannot be measured.'}
                  </p>
                  {scout.overview.predictability.positions < 5 && scout.overview.predictability.value !== null && (
                    <span className="small-warning"><TriangleAlert size={13} /> Small sample: fewer than 5 repeated positions.</span>
                  )}
                </Card>

                <Card className="repertoire-card">
                  <div className="mini-kicker"><Layers size={15} /> Repertoire &amp; repetitiveness</div>
                  <div className="repertoire-main">
                    <div className="big-metric">
                      {scout.overview.repetitiveness.share !== null ? `${Math.round(scout.overview.repetitiveness.share * 100)}%` : '—'}
                    </div>
                    <div>
                      <strong>{scout.overview.repetitiveness.topFamily ?? 'No opening data'}</strong>
                      <span>most-played opening family · n={sample.games} games</span>
                    </div>
                  </div>
                  <div className="repertoire-facts">
                    <div><span>Distinct families (2+ games)</span><strong>{scout.overview.repetitiveness.distinctFamilies}</strong></div>
                    <div><span>Top-family share</span><strong>{scout.overview.repetitiveness.share !== null ? formatPct(scout.overview.repetitiveness.share * 100, 1) : '—'}</strong></div>
                    <div><span>Repertoire verdict</span><strong>{scout.overview.repetitiveness.limited ? 'Limited repertoire' : 'Reasonably varied'}</strong></div>
                  </div>
                  <p>
                    {scout.overview.repetitiveness.limited
                      ? 'A limited repertoire means three or fewer families with 2+ games, or one family taking at least 60% of the sample. Deviating early can reach positions with little history.'
                      : 'No narrow-repertoire flag: the player spreads games across more than three families and no single family reaches 60% of the sample.'}
                  </p>
                </Card>
              </div>

              <div className="scout-two-col">
                <Card className="style-card">
                  <CardHeader icon={<Activity size={18} />} title="Playing style" subtitle="Style indexes from 0 to 100, calculated from actual moves and results. They are not percentile ranks." />
                  <p className="style-overall"><strong>Overall style.</strong> {overallStyleExplanation(scout, archetypeResult)}</p>
                  <div className="style-list">
                    {scout.overview.style.map((s) => (
                      <div className="style-row" key={s.key}>
                        <div className="style-head">
                          <strong>{s.label}</strong>
                          <span>{s.value !== null ? s.value : 'Pending'}</span>
                        </div>
                        <ProgressBar value={s.value ?? 0} height={8} />
                        <p className="style-explanation">{s.explanation}</p>
                        <p>{s.description}</p>
                        <small>{s.sample}</small>
                      </div>
                    ))}
                  </div>
                </Card>

                <div className="scout-stack">
                  <Card className="strengths-card">
                    <CardHeader icon={<TrendingUp size={18} />} title="Strengths" subtitle={`${countInsights(scout.overview.strengths, 'positive')} positive signal${countInsights(scout.overview.strengths, 'positive') === 1 ? '' : 's'} from the current sample`} />
                    <InsightList items={scout.overview.strengths} />
                  </Card>
                  <Card className="weaknesses-card">
                    <CardHeader icon={<TrendingDown size={18} />} title="Weaknesses" subtitle={`${countInsights(scout.overview.weaknesses, 'negative')} negative signal${countInsights(scout.overview.weaknesses, 'negative') === 1 ? '' : 's'} from the current sample`} />
                    <InsightList items={scout.overview.weaknesses} />
                  </Card>
                </div>
              </div>

              <Card className="advice-card">
                <CardHeader icon={<Lightbulb size={18} />} title="How to beat them" subtitle="Personalised from the signals above. Recommended responses, openings and gambits use the same game sample, with sample sizes shown." />
                <div className="advice-grid">
                  {scout.overview.advice.map((a, i) => (
                    <div className="advice-item" key={i}>
                      <span className="advice-no">{String(i + 1).padStart(2, '0')}</span>
                      <div>
                        <strong>{a.title}</strong>
                        <p>{a.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="beat-recommendations">
                  <div className="beat-rec-col">
                    <h4>Recommended responses</h4>
                    {scout.overview.recommendations.responses.length === 0 ? (
                      <p className="muted-note">No opening family and opponent reply pair has at least 3 games yet.</p>
                    ) : (
                      scout.overview.recommendations.responses.map((r) => (
                        <div className="beat-rec-item" key={`${r.color}-${r.family}-${r.reply}`}>
                          <strong>{r.reply} against {r.family}</strong>
                          <span>
                            They are {r.color === 'w' ? 'White' : 'Black'} and score {r.scorePct.toFixed(0)}% ({r.wins}W {r.draws}D {r.losses}L, n={r.games}).
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="beat-rec-col">
                    <h4>Recommended openings</h4>
                    {scout.overview.recommendations.openings.length === 0 ? (
                      <p className="muted-note">No opening family has at least 2 games yet.</p>
                    ) : (
                      scout.overview.recommendations.openings.map((o) => (
                        <div className="beat-rec-item" key={o.key}>
                          <strong>{o.family}</strong>
                          <span>
                            They are {o.color === 'w' ? 'White' : 'Black'} and score {o.scorePct.toFixed(0)}% ({o.wins}W {o.draws}D {o.losses}L, n={o.games}).
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="beat-rec-col">
                    <h4>Gambits to prepare for</h4>
                    {scout.overview.recommendations.gambits.length === 0 ? (
                      <p className="muted-note">No gambit lines in this sample.</p>
                    ) : (
                      scout.overview.recommendations.gambits.map((g) => (
                        <div className="beat-rec-item" key={g.key}>
                          <strong>{g.name}</strong>
                          <span>
                            {g.color === 'w' ? 'White' : 'Black'} · they score {g.scorePct.toFixed(0)}% ({g.wins}W {g.draws}D {g.losses}L, n={g.games}).
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </Card>

              <div className="scout-two-col">
                <Card className="endgame-card">
                  <CardHeader icon={<Shield size={18} />} title="Endgame behaviour" subtitle={`Endgame = 13 or fewer non-pawn, non-king material points, first reached after ply 24 (or at move 1).`} />
                  <div className="endgame-stats">
                    <div><span>Games reaching an endgame</span><strong>{scout.endgames.games}</strong><small>{scout.endgames.wins}W {scout.endgames.draws}D {scout.endgames.losses}L · score {formatPct(scout.endgames.scorePct)}</small></div>
                    <div><span>Conversion (entered +2 or more)</span><strong>{scout.endgames.conversionPct !== null ? `${scout.endgames.conversionPct.toFixed(0)}%` : '—'}</strong><small>{scout.endgames.upWins} wins, {scout.endgames.upDraws} draws from {scout.endgames.upGames} games</small></div>
                    <div><span>Saves (entered −2 or worse)</span><strong>{scout.endgames.savePct !== null ? `${scout.endgames.savePct.toFixed(0)}%` : '—'}</strong><small>{scout.endgames.downWins} wins, {scout.endgames.downDraws} draws from {scout.endgames.downGames} games</small></div>
                    <div><span>Level endgame entries</span><strong>{scout.endgames.equalGames}</strong><small>balance between −1 and +1 pawns at the first endgame position</small></div>
                    <div><span>Endgame ACPL slice</span><strong>{scout.endgames.acpl !== null ? `${scout.endgames.acpl.toFixed(1)} cp` : 'Pending'}</strong><small>{scout.endgames.analyzedEndgameMoves ? `${scout.endgames.analyzedEndgameMoves} analyzed player moves from ply 40 on (approximate endgame slice)` : 'No analyzed moves from ply 40 onward yet'}</small></div>
                  </div>
                </Card>

                <Card className="tendencies-card">
                  <CardHeader icon={<Crosshair size={18} />} title="Positional tendencies" subtitle="Move preferences counted from every replayed player move in the sample." />
                  <div className="tendency-list">
                    {scout.overview.tendencies.map((t, i) => (
                      <div className="tendency-row" key={i}>
                        <span>{t.label}</span>
                        <strong>{t.value}</strong>
                        <small>{t.detail}</small>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </div>
          )}

          {/* ============================= PSYCHOLOGY ============================= */}
          {tab === 'psychology' && (
            <div className="scout-tab-body">
              <div className="psych-grid">
                <Card className="psych-radar-card">
                  <CardHeader icon={<Brain size={18} />} title="Psychology radar" subtitle="Six axes, each scored 0–100 so that higher is stronger. Raw values and denominators are in the tiles." />
                  <RadarChart points={scout.psychology.radar} />
                  <div className="radar-detail-list">
                    {scout.psychology.radar.map((p) => (
                      <div className="radar-detail" key={p.key}>
                        <div>
                          <strong>{p.label}</strong>
                          <span>{p.raw}</span>
                        </div>
                        <p>{p.detail}</p>
                        <small>{p.sample}</small>
                      </div>
                    ))}
                  </div>
                </Card>

                <div className="psych-side">
                  <Card className="psych-tiles-card">
                    <CardHeader icon={<Activity size={18} />} title="Psychology tiles" subtitle="Seven raw measures. Stability and tilt need engine analysis; the rest come from results, terminations and clocks." />
                    <div className="psych-tile-grid">
                      {scout.psychology.tiles.map((t) => (
                        <div className={`psych-tile tone-${t.tone}`} key={t.key}>
                          <span className="psych-tile-label">{t.label}</span>
                          <strong>{t.value}</strong>
                          <p>{t.detail}</p>
                          <small>{t.sample}</small>
                        </div>
                      ))}
                    </div>
                  </Card>
                  <Notice tone="info" icon={<Info size={16} />}>
                    <strong>How to read this.</strong> The radar combines <em>time trouble</em> and <em>timeouts</em> into “Clock composure”, and shows <em>resignations</em> as “Fighting spirit” (100 minus the resignation share of losses). The tiles keep all seven raw values separate. Stability needs at least two analyzed games; tilt needs a first blunder with at least two player moves before it and two after it. Lower sample sizes make these measures noisy, not wrong.
                  </Notice>
                </div>
              </div>
            </div>
          )}

          {/* ============================== OPENINGS ============================== */}
          {tab === 'openings' && (
            <div className="scout-tab-body">
              <Card className="openings-card">
                <CardHeader icon={<BookOpen size={18} />} title="Opening repertoire" subtitle={`ECO classifications come from game headers or the bundled Lichess CC0 opening table. n=${sample.games} games in the current filter.`} />
                <div className="openings-two-col">
                  <div>
                    <h4 className="subhead"><span className="color-dot color-white" /> As White <small>{sample.whiteGames} games</small></h4>
                    <OpeningTable
                      rows={scout.openings.variations.filter((r) => r.color === 'w')}
                      limit={8}
                      showAll={showAllWhite}
                      onToggle={() => setShowAllWhite((v) => !v)}
                      emptyText="No games as White in this sample."
                    />
                  </div>
                  <div>
                    <h4 className="subhead"><span className="color-dot color-black" /> As Black <small>{sample.blackGames} games</small></h4>
                    <OpeningTable
                      rows={scout.openings.variations.filter((r) => r.color === 'b')}
                      limit={8}
                      showAll={showAllBlack}
                      onToggle={() => setShowAllBlack((v) => !v)}
                      emptyText="No games as Black in this sample."
                    />
                  </div>
                </div>
              </Card>

              <div className="scout-two-col">
                <Card className="traps-card">
                  <CardHeader icon={<Target size={18} />} title="Preferred traps" subtitle="Engine-verified: the opponent blundered inside the first 16 plies, and the player did not lose." />
                  {sample.analyzedGames === 0 ? (
                    <Notice tone="info" icon={<Info size={16} />}>
                      No games in this sample are engine-analyzed yet, so trap lines cannot be verified. Run background analysis from the Analysis page; trap counts will appear here without guessing.
                    </Notice>
                  ) : scout.openings.traps.length === 0 ? (
                    <p className="muted-note">No opponent opening blunder (inside 16 plies) led to a win or draw in the {sample.analyzedGames} analyzed games. That is a real zero for this sample, not missing data.</p>
                  ) : (
                    <div className="trap-list">
                      {scout.openings.traps.slice(0, 8).map((t) => (
                        <div className="trap-row" key={`${t.eco}-${t.name}`}>
                          <span className="eco-code">{t.eco || '—'}</span>
                          <div>
                            <strong>{t.name}</strong>
                            <span>{t.games} game{t.games === 1 ? '' : 's'} · {t.wins}W {t.draws}D 0L · {t.blunders} opponent opening blunder{t.blunders === 1 ? '' : 's'}</span>
                          </div>
                          <Badge tone="green">{t.scorePct.toFixed(0)}% score</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="gambits-card">
                  <CardHeader icon={<Sparkles size={18} />} title="Gambits in the repertoire" subtitle="Opening names containing “Gambit”. Results are actual games, not an evaluation of the gambit." />
                  {scout.openings.gambits.length === 0 ? (
                    <p className="muted-note">No gambit lines were played in this sample.</p>
                  ) : (
                    <div className="gambit-list">
                      {scout.openings.gambits.slice(0, 10).map((g) => (
                        <div className="gambit-row" key={g.key}>
                          <div>
                            <strong>{g.name}</strong>
                            <span>{g.color === 'w' ? 'White' : 'Black'} · ECO {g.eco || '—'} · n={g.games}</span>
                          </div>
                          <div className="gambit-score">
                            <strong>{g.scorePct.toFixed(0)}%</strong>
                            <span>{g.wins}W {g.draws}D {g.losses}L</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              <Card className="counters-card">
                <CardHeader icon={<Swords size={18} />} title="Recommended counters" subtitle="Opponent replies inside a family where the player has at least 3 games and scores worst. Treat 3–5 game samples as leads, not proof." />
                {scout.openings.counters.length === 0 ? (
                  <p className="muted-note">No opening family + opponent reply combination has at least 3 games in this sample yet.</p>
                ) : (
                  <div className="counter-grid">
                    {scout.openings.counters.map((c) => (
                      <div className="counter-item" key={`${c.color}-${c.family}-${c.reply}`}>
                        <div className="counter-top">
                          <Badge tone={c.color === 'w' ? 'neutral' : 'green'}>{c.color === 'w' ? 'They are White' : 'They are Black'}</Badge>
                          <span className="eco-code">{c.reply}</span>
                        </div>
                        <strong>{c.family}</strong>
                        <p>
                          Against {c.family}, when the opponent plays <strong>{c.reply}</strong>, the player scores{' '}
                          <span className={c.scorePct <= 35 ? 'bad-text' : ''}>{c.scorePct.toFixed(0)}%</span> ({c.wins}W {c.draws}D {c.losses}L, n={c.games}).
                        </p>
                        <div className="counter-bar"><i style={{ width: `${c.scorePct}%` }} /></div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="families-card">
                <CardHeader icon={<Layers size={18} />} title="Opening families" subtitle="Repertoire grouped by opening family, both colors. Limited repertoire is judged from these rows." />
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Family</th>
                        <th>Color</th>
                        <th className="num">Games</th>
                        <th className="num">Share of sample</th>
                        <th className="num">Score</th>
                        <th>W / D / L</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scout.openings.families.map((f) => (
                        <tr key={f.key}>
                          <td><strong>{f.family}</strong></td>
                          <td>{f.color === 'w' ? 'White' : 'Black'}</td>
                          <td className="num">{f.games}</td>
                          <td className="num">{((f.games / sample.games) * 100).toFixed(1)}%</td>
                          <td className={`num ${f.scorePct >= 60 ? 'good-text' : f.scorePct <= 35 ? 'bad-text' : ''}`}>{f.scorePct.toFixed(0)}%</td>
                          <td><div className="wdl-cell"><span>{f.wins} / {f.draws} / {f.losses}</span><ScoreBar wins={f.wins} draws={f.draws} losses={f.losses} showLegend={false} height={5} /></div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {/* =============================== TACTICS =============================== */}
          {tab === 'tactics' && (
            <div className="scout-tab-body">
              <Card className="tactic-patterns-card">
                <CardHeader
                  icon={<Crosshair size={18} />}
                  title="Tactical patterns"
                  subtitle={`Counted by replaying all ${sample.games} games in the sample. Rates use ${scout.tactics.playerMoves} player moves as the denominator.`}
                />
                <div className="pattern-grid">
                  {[
                    { label: 'Forks created', value: scout.tactics.forks, note: 'Moved piece attacks 2+ opposing non-pawn pieces whose value covers the attacker.' },
                    { label: 'New pins', value: scout.tactics.pins, note: 'Pin geometry that was not present before the player’s move.' },
                    { label: 'New skewers', value: scout.tactics.skewers, note: 'Front piece worth more than the piece behind it on a slider line.' },
                    { label: 'Captures', value: scout.tactics.captures, note: 'Every player move that captured a piece.' },
                    { label: 'Checks given', value: scout.tactics.checks, note: 'Player moves after which the opponent is in check.' },
                    { label: 'Promotions', value: scout.tactics.promotions, note: 'Pawns promoted, any piece.' },
                    { label: 'Early queen moves', value: scout.tactics.earlyQueenMoves, note: 'Queen moves on the player’s first six turns, excluding promotions.' },
                    { label: 'Advanced pawn moves', value: scout.tactics.advancedPawnMoves, note: 'Pawn moves reaching the 5th rank or beyond (relative to the player).' },
                    { label: 'Games with castling', value: scout.tactics.gamesWithCastle, note: `${scout.tactics.castlesKingside} kingside and ${scout.tactics.castlesQueenside} queenside castles; denominator ${sample.games} games.` },
                  ].map((p) => (
                    <div className="pattern-tile" key={p.label}>
                      <span>{p.label}</span>
                      <strong>{p.value.toLocaleString()}</strong>
                      <small>{scout.tactics.playerMoves > 0 ? `${((p.value / scout.tactics.playerMoves) * 100).toFixed(1)} per 100 player moves` : 'No moves replayed'}</small>
                      <p>{p.note}</p>
                    </div>
                  ))}
                </div>
              </Card>

              <div className="scout-two-col">
                <Card className="engine-tactics-card">
                  <CardHeader
                    icon={<Target size={18} />}
                    title="Engine-verified tactics"
                    subtitle={
                      scout.tactics.analysis.moves > 0
                        ? `From ${scout.tactics.analysis.games} analyzed games and ${scout.tactics.analysis.moves} player moves.`
                        : 'Needs Stockfish background analysis.'
                    }
                  />
                  {scout.tactics.analysis.moves === 0 ? (
                    <Notice tone="info" icon={<Info size={16} />}>
                      No analyzed player moves in this sample yet. Brilliant moves, missed mates and blunder rates are only shown when Stockfish has graded them. Run analysis from the Analysis page.
                    </Notice>
                  ) : (
                    <>
                      <div className="engine-tactic-stats">
                        <div><span>Brilliant moves</span><strong>{scout.tactics.analysis.brilliantMoves}</strong><small>sound sacrifices with winning evaluation</small></div>
                        <div><span>Sacrifices (SEE)</span><strong>{scout.tactics.analysis.sacrificeMoves}</strong><small>moves leaving ≥1.5 pawns of material en prise</small></div>
                        <div><span>Blunders</span><strong>{(scout.tactics.analysis.blunderRate! * 100).toFixed(1)}%</strong><small>{scout.tactics.analysis.blunderRate !== null ? `${Math.round(scout.tactics.analysis.blunderRate * scout.tactics.analysis.moves)} moves · 250+ cp lost` : ''}</small></div>
                        <div><span>Mistakes</span><strong>{(scout.tactics.analysis.mistakeRate! * 100).toFixed(1)}%</strong><small>100–250 cp lost</small></div>
                        <div><span>Inaccuracies</span><strong>{(scout.tactics.analysis.inaccuracyRate! * 100).toFixed(1)}%</strong><small>50–100 cp lost</small></div>
                        <div><span>Stockfish top move</span><strong>{(scout.tactics.analysis.bestMoveRate! * 100).toFixed(1)}%</strong><small>played the engine’s first choice</small></div>
                        <div><span>Missed forced mates</span><strong>{scout.tactics.analysis.missedMates}</strong><small>mate available before the move, not played</small></div>
                        <div><span>Move accuracy</span><strong>{scout.tactics.analysis.accuracy.toFixed(1)}%</strong><small>mean per game · mean ACPL {scout.tactics.analysis.acpl.toFixed(1)} cp</small></div>
                      </div>
                      <div className="tactic-insights">
                        <div>
                          <h4>Tactical strengths</h4>
                          <InsightList items={scout.tactics.strengths.length ? scout.tactics.strengths : [{ title: 'No strength rule triggered', detail: `No tactical-strength threshold was met across ${scout.tactics.analysis.moves} analyzed moves.`, tone: 'info' }]} />
                        </div>
                        <div>
                          <h4>Tactical weaknesses</h4>
                          <InsightList items={scout.tactics.weaknesses.length ? scout.tactics.weaknesses : [{ title: 'No weakness rule triggered', detail: `No tactical-weakness threshold was met across ${scout.tactics.analysis.moves} analyzed moves.`, tone: 'info' }]} />
                        </div>
                      </div>
                    </>
                  )}
                </Card>

                <Card className="mating-card">
                  <CardHeader icon={<Sparkles size={18} />} title="Mating patterns" subtitle={`Checkmates delivered by the player across ${sample.games} games. Mates received are not counted here.`} />
                  {scout.tactics.matingPatterns.length === 0 ? (
                    <p className="muted-note">No checkmates were delivered by this player in the current sample.</p>
                  ) : (
                    <div className="mating-list">
                      {scout.tactics.matingPatterns.map((m) => (
                        <div className="mating-row" key={m.name}>
                          <span>{m.name}</span>
                          <div className="mating-bar"><i style={{ width: `${(m.count / Math.max(...scout.tactics.matingPatterns.map((x) => x.count))) * 100}%` }} /></div>
                          <strong>{m.count}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="mating-note">
                    <strong>Classification rules:</strong> knight mate with every king-adjacent square blocked by the defender&apos;s own pieces → Smothered mate; rook or queen mate with the king on its home rank → Back-rank mate; otherwise named for the mating piece.
                  </div>
                </Card>
              </div>

              <Card className="brilliant-card">
                <CardHeader icon={<Sparkles size={18} />} title="Engine-verified brilliant moves" subtitle="A brilliant move sacrifices at least 1.5 pawns by static exchange evaluation, loses at most 20 cp against Stockfish's best, and keeps a winning evaluation (+100 cp or more for the mover)." />
                {scout.tactics.analysis.brilliantExamples.length === 0 ? (
                  <p className="muted-note">
                    {scout.tactics.analysis.moves === 0
                      ? 'Run background analysis to check for brilliant moves in this sample.'
                      : `No brilliant moves were found in the ${scout.tactics.analysis.moves} analyzed player moves. That is a real zero for this definition and sample.`}
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table brilliant-table">
                      <thead>
                        <tr>
                          <th>Move</th>
                          <th>Color</th>
                          <th>Game</th>
                          <th>Opening</th>
                          <th className="num">Stockfish eval after</th>
                          <th className="num">CPL</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {scout.tactics.analysis.brilliantExamples.map((b, i) => (
                          <tr key={`${b.gameRecordId}-${b.ply}-${i}`}>
                            <td><strong>{b.moveNumber}{b.color === 'w' ? '.' : '…'} {b.san}!!</strong></td>
                            <td>{b.color === 'w' ? 'White' : 'Black'}</td>
                            <td>{b.opponent} · {formatDate(b.date || 0)}</td>
                            <td>{b.opening}</td>
                            <td className="num good-text">{formatEval(b.evalAfter)}</td>
                            <td className="num">{b.cpl} cp</td>
                            <td><Button variant="secondary" size="sm" onClick={() => openGame(b.gameRecordId, { ply: b.ply + 1, brilliant: b.ply + 1 })} title="Open the board at the brilliant move"><Play size={13} /> Replay</Button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* =============================== RIVALS =============================== */}
          {tab === 'rivals' && (
            <div className="scout-tab-body">
              {scout.rivals.all.length === 0 ? (
                <Card>
                  <EmptyState icon={<Users size={26} />} title="No named opponents in this sample">
                    Rivals are grouped by the opponent name stored with each imported game. Games against “Anonymous” or missing names are left out. Import games with opponent names or widen the filter.
                  </EmptyState>
                </Card>
              ) : (
                <>
                  <div className="rivals-two-col">
                    <Card className="rivals-list-card">
                      <CardHeader icon={<Users size={18} />} title="Frequent opponents" subtitle="At least 2 games in the current filter. Select one to open the head-to-head dossier." />
                      {scout.rivals.frequent.length === 0 ? (
                        <p className="muted-note">No opponent has faced this player twice in the current sample yet.</p>
                      ) : (
                        <div className="rival-mini-list">
                          {scout.rivals.frequent.slice(0, 8).map((r) => (
                            <RivalMiniCard key={r.key} rival={r} active={selectedRival?.key === r.key} onSelect={() => setRivalKey(r.key)} />
                          ))}
                        </div>
                      )}
                    </Card>
                    <Card className="rivals-list-card">
                      <CardHeader icon={<TrendingDown size={18} />} title="Toughest matchups" subtitle="Lowest score among opponents faced at least twice. Small samples are leads, not conclusions." />
                      {scout.rivals.toughest.length === 0 ? (
                        <p className="muted-note">No opponent has faced this player twice, so “toughest” cannot be ranked yet.</p>
                      ) : (
                        <div className="rival-mini-list">
                          {scout.rivals.toughest.slice(0, 8).map((r) => (
                            <RivalMiniCard key={r.key} rival={r} active={selectedRival?.key === r.key} onSelect={() => setRivalKey(r.key)} />
                          ))}
                        </div>
                      )}
                    </Card>
                  </div>

                  <div className="rivals-main-grid">
                    <Card className="rivals-all-card">
                      <CardHeader
                        icon={<Search size={18} />}
                        title={`All opponents (${scout.rivals.all.length})`}
                        subtitle={`Denominator for each row is that opponent's games in the current filter.`}
                        action={
                          <div className="input-with-icon input-sm">
                            <Search size={14} />
                            <input type="search" placeholder="Search opponents" value={rivalSearch} onChange={(e) => setRivalSearch(e.target.value)} aria-label="Search opponents" />
                          </div>
                        }
                      />
                      <div className="rival-all-list">
                        {visibleRivals.map((r) => (
                          <RivalMiniCard key={r.key} rival={r} active={selectedRival?.key === r.key} onSelect={() => setRivalKey(r.key)} />
                        ))}
                        {rivalRows.length === 0 && <p className="muted-note">No opponent name matches “{rivalSearch}”.</p>}
                      </div>
                      {rivalRows.length > 8 && (
                        <button type="button" className="link-btn table-toggle" onClick={() => setShowAllRivals((v) => !v)}>
                          {showAllRivals ? 'Show top 8' : `Show all ${rivalRows.length} opponents`} {showAllRivals ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      )}
                    </Card>

                    <Card className="rival-detail-card">
                      <RivalDetail rival={selectedRival} accountId={accountId} onReplay={(recordId) => openGame(recordId)} />
                    </Card>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {/* Save preset */}
      <Modal
        open={presetOpen}
        onClose={() => setPresetOpen(false)}
        title="Save Insights preset"
        subtitle="Presets store the player, date range, color and time controls locally. They do not copy games."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPresetOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void savePreset()} disabled={!presetName.trim()}>
              <Save size={15} /> Save preset
            </Button>
          </>
        }
      >
        <label className="field">
          <span>Preset name</span>
          <input type="text" value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="e.g. Blitz as White, 2026" maxLength={50} autoFocus onKeyDown={(e) => e.key === 'Enter' && void savePreset()} />
        </label>
        <div className="preset-current">
          <strong>{account?.displayName}</strong>
          <span>
            {filter.color === 'all' ? 'Both colors' : filter.color === 'w' ? 'White only' : 'Black only'} ·{' '}
            {filter.timeClasses.length === TIME_CLASSES.length ? 'All time controls' : filter.timeClasses.map((t) => TC_LABEL[t]).join(', ') || 'No time controls'} ·{' '}
            {filter.from || 'first game'} → {filter.to || 'latest game'}
          </span>
        </div>
      </Modal>

      <Modal
        open={archetypeInfoOpen}
        onClose={() => setArchetypeInfoOpen(false)}
        title="Player archetypes"
        subtitle="Six playing styles. Player Insights matches the selected player to the closest style from the games in the current filter."
        size="lg"
      >
        <div className="archetype-list">
          {ARCHETYPES.map((archetype) => {
            const isCurrent = archetypeResult?.archetype.id === archetype.id;
            return (
              <div className={`archetype-list-item ${isCurrent ? 'is-current' : ''}`} key={archetype.id}>
                <div className="archetype-list-icon" aria-hidden="true">
                  {ARCHETYPE_ICON[archetype.id]}
                </div>
                <div className="archetype-list-main">
                  <div className="archetype-list-head">
                    <strong>{archetype.name}</strong>
                    {isCurrent && <Badge tone="purple">Current player</Badge>}
                  </div>
                  <span className="archetype-list-legend">{archetype.legend} · {archetype.tagline}</span>
                  <p>{archetype.description}</p>
                  <div className="archetype-traits">
                    {archetype.traits.map((trait) => (
                      <span key={trait}>{trait}</span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Modal>

      <ChessWrapped
        open={wrappedOpen}
        report={wrappedReport}
        onClose={closeWrapped}
        filters={wrappedDraft}
        onFiltersChange={changeWrappedFilters}
        onGenerate={generateWrapped}
        progress={{
          total: wrappedGames.length,
          analyzed: wrappedAnalyzed,
          running: analysis.running,
          paused: analysis.paused,
          current: analysis.current,
          error: !analysis.running && wrappedNeedsAnalysis ? analysis.lastError : null,
          depth: settings.analysisDepth,
          onRun: runWrappedAnalysis,
        }}
      />

      <GameViewer
        game={viewingGame}
        onClose={closeViewer}
        title={viewingGame ? `${account?.displayName ?? 'Player'} vs ${viewingGame.opponent}` : undefined}
        initialPly={viewingPly}
        brilliantPly={brilliantPly}
      />
    </div>
  );
}

// Re-exporting keeps local imports tidy in tests and pages that reuse these shapes.
export type { ScoutData, OpeningRow, RivalRow };
export type { Color };
