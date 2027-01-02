import { useEffect, useMemo, useRef, useState } from 'react';
import { LoaderCircle, Puzzle, Radar, RotateCcw, ScanSearch, Search, Sparkles, Swords, Users } from 'lucide-react';
import {
  EMPTY_FILTER,
  type Color,
  type GameFilter,
  type PlayerAccount,
  type ScoutPreset,
  type TimeClass,
} from '../types';
import { useApp } from '../state/AppContext';
import type { NavOptions, PageId } from '../nav';
import { analysisMatches } from '../lib/analysis';
import { estimateFromFilteredGames, scanScoutData, type OpeningRow, type RivalRow, type ScoutData, type ScoutScanProgress } from '../lib/scout';
import { classifyArchetype } from '../lib/archetypes';
import { buildChessWrapped, wrappedGamesFor, type WrappedFilters } from '../lib/wrapped';
import { ChessWrapped, EMPTY_WRAPPED_DRAFT, wrappedFiltersFromDraft, type WrappedDraftFilters } from '../components/ChessWrapped';
import { GameViewer } from '../components/GameViewer';
import { PuzzleTrainerModal } from '../components/PuzzleTrainerModal';
import { Button, Card, EmptyState, ProgressBar, Tabs } from '../components/ui';
import { analyzeBreakthroughPositions, verifyBreakthroughLines } from '../lib/breakthroughPuzzles';
import { getReckless } from '../lib/engine';
import {
  readPuzzleProgress,
  recordPuzzleSolved,
  utcDateKey,
  writePuzzleProgress,
  type TrainerPuzzle,
} from '../lib/puzzleTrainer';
import { SCOUT_TABS, sameFilter, type ScoutTab } from './scout/scoutShared';
import { ArchetypeBanner } from './scout/ArchetypeBanner';
import { ScoutControlsCard } from './scout/ScoutControlsCard';
import { OverviewTab } from './scout/OverviewTab';
import { PhasesTab } from './scout/PhasesTab';
import { PsychologyTab } from './scout/PsychologyTab';
import { OpeningsTab } from './scout/OpeningsTab';
import { TacticsTab } from './scout/TacticsTab';
import { RivalsTab } from './scout/RivalsTab';
import { ArchetypeInfoModal, SavePresetModal } from './scout/ScoutModals';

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
  const [breakthrough, setBreakthrough] = useState<{ puzzles: TrainerPuzzle[]; solved: string[] } | null>(null);
  const [breakthroughLoading, setBreakthroughLoading] = useState(false);
  const [scoutState, setScoutState] = useState<{ accountId: string; data: ScoutData } | null>(null);
  const [scanProgress, setScanProgress] = useState<ScoutScanProgress | null>(null);
  const scanCancelRef = useRef<(() => void) | null>(null);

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
  const scanning = scanProgress !== null;

  // The report is built only after the user presses Scan. Each generator step
  // runs in its own task, so there is no time slice or delay cap and the page
  // stays responsive. The progress card updates as every step finishes.
  const startScan = (target: PlayerAccount, nextFilter: GameFilter) => {
    scanCancelRef.current?.();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const steps = scanScoutData(target, nextFilter);
    const channel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
    const cleanup = () => {
      if (channel) {
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
      }
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      cleanup();
    };
    scanCancelRef.current = cancel;
    setScanProgress({ progress: 1, stage: 'Filtering games' });
    const schedule = () => {
      if (cancelled) return;
      if (channel) {
        channel.port2.postMessage(null);
      } else {
        timer = setTimeout(() => {
          timer = null;
          run();
        }, 0);
      }
    };
    const run = () => {
      if (cancelled) return;
      let step: ReturnType<typeof steps.next>;
      try {
        step = steps.next();
      } catch (err) {
        cleanup();
        if (scanCancelRef.current === cancel) scanCancelRef.current = null;
        setScanProgress(null);
        pushToast(err instanceof Error ? `Scan failed: ${err.message}` : 'Scan failed. Could not build the report.', 'error');
        return;
      }
      if (cancelled) return;
      if (step.done) {
        cleanup();
        setScoutState({ accountId: target.id, data: step.value });
        setScanProgress(null);
        if (scanCancelRef.current === cancel) scanCancelRef.current = null;
        return;
      }
      setScanProgress(step.value);
      schedule();
    };
    if (channel) channel.port1.onmessage = run;
    schedule();
  };

  const stopScan = () => {
    scanCancelRef.current?.();
    scanCancelRef.current = null;
    setScanProgress(null);
  };

  useEffect(() => () => scanCancelRef.current?.(), []);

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

  const openBreakthroughPuzzles = async () => {
    if (!account || breakthroughLoading) return;
    const result = analyzeBreakthroughPositions(account, appliedFilter);
    if (!result.puzzles.length) {
      pushToast(
        result.analyzedGames === 0
          ? 'Breakthrough Puzzles need engine analysis. Run analysis on the Accuracy page first.'
          : 'No recurring stuck positions or slippage points were found in this sample yet.',
        'info',
      );
      return;
    }
    setBreakthroughLoading(true);
    const saved = readPuzzleProgress(utcDateKey()).personalSolved;
    try {
      // Ask the engine for a line from each puzzle position. If the engine fails,
      // verifyBreakthroughLines keeps the single verified move.
      const depth = Math.min(settings.analysisDepth, 10);
      const puzzles = await verifyBreakthroughLines(result.puzzles, async (fen) => {
        const res = await getReckless().analyze(fen, { depth, multipv: 1 });
        const pv = res.lines[0]?.pv;
        if (pv?.length) return pv;
        return res.bestMove && res.bestMove !== '(none)' ? [res.bestMove] : [];
      });
      setBreakthrough({ puzzles, solved: saved });
    } catch {
      pushToast('Could not verify the puzzle lines with the engine. Showing the stored best moves instead.', 'info');
      setBreakthrough({ puzzles: result.puzzles, solved: saved });
    } finally {
      setBreakthroughLoading(false);
    }
  };

  const handleBreakthroughSolved = (puzzle: TrainerPuzzle) => {
    const next = recordPuzzleSolved(readPuzzleProgress(utcDateKey()), puzzle);
    writePuzzleProgress(next);
    setBreakthrough((prev) => (prev ? { ...prev, solved: next.personalSolved } : prev));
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

  const rescan = () => {
    if (!account || scanning) return;
    const copy = { ...filter, timeClasses: [...filter.timeClasses] };
    setAppliedFilter(copy);
    setPresetOpen(false);
    startScan(account, copy);
  };

  const resetFilter = () => {
    const empty = { ...EMPTY_FILTER, timeClasses: [...EMPTY_FILTER.timeClasses] };
    setFilter(empty);
    setSelectedPresetId('');
  };

  const applyPreset = (id: string) => {
    setSelectedPresetId(id);
    const preset = presets.find((p) => p.id === id);
    if (!preset) return;
    stopScan();
    setScoutState(null);
    setAccountId(preset.accountId);
    setFilter({ ...preset.filter, timeClasses: [...preset.filter.timeClasses] });
    pushToast(`Applied preset “${preset.name}”. Press Scan to update the report.`, 'info');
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
            <h1 className="page-title">Know any player</h1>
            <p className="page-subtitle">Scout an opponent or study your own games. This dossier uses only imported games: overview, psychology, openings, tactics and rivals.</p>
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
          <h1 className="page-title">Know any player</h1>
          <p className="page-subtitle">
            Scout an opponent or study your own games, separately from any blend. Every number comes from the imported games in the current filter, with its sample size beside it.
          </p>
        </div>
        <div className="page-actions">
          <Button
            variant={filtersDirty ? 'primary' : 'secondary'}
            onClick={rescan}
            disabled={!account || scanning}
            title="Scan the games in the current filter and build every Insights tab and the archetype"
            data-scout-scan
          >
            {scanning ? <LoaderCircle size={16} className="spin" /> : <ScanSearch size={16} />} {scanning ? 'Scanning…' : 'Scan'}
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
          <Button
            variant="secondary"
            onClick={openBreakthroughPuzzles}
            disabled={!account || scanning || breakthroughLoading || !sample || sample.games === 0}
            title="Generate puzzles from your recurring stuck positions and slippage points"
            aria-busy={breakthroughLoading}
          >
            {breakthroughLoading ? <LoaderCircle size={16} className="spin" /> : <Puzzle size={16} />} Breakthrough Puzzles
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
          <p className="scout-scan-note">You can move around the site while the scan runs. The report updates when it finishes.</p>
        </Card>
      )}

      {account && archetypeResult && (
        <ArchetypeBanner account={account} archetypeResult={archetypeResult} onShowInfo={() => setArchetypeInfoOpen(true)} />
      )}

      {/* Account selector + filters */}
      <ScoutControlsCard
        accounts={accounts}
        account={account}
        accountId={accountId}
        onAccountChange={(id) => {
          stopScan();
          setScoutState(null);
          setAccountId(id);
          setSelectedPresetId('');
        }}
        presets={presets}
        selectedPresetId={selectedPresetId}
        onApplyPreset={applyPreset}
        onOpenPreset={() => setPresetOpen(true)}
        onDeletePreset={() => void deletePreset()}
        filter={filter}
        onFilterField={setFilterField}
        onToggleTC={toggleTC}
        onResetFilter={resetFilter}
        filtersDirty={filtersDirty}
        sample={sample}
      />

      {scanning && !scout ? null : !scout ? (
        <Card>
          <EmptyState
            icon={<ScanSearch size={26} />}
            title="Scan this player to build the report"
            action={<Button variant="primary" onClick={rescan} disabled={!account || scanning}><ScanSearch size={15} /> Scan</Button>}
          >
            The report is not built automatically. Press Scan to build every Insights tab from the current filters.
          </EmptyState>
        </Card>
      ) : !account || !sample || sample.games === 0 ? (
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

          {tab === 'overview' && (
            <OverviewTab scout={scout} sample={sample} eloEstimate={eloEstimate} archetypeResult={archetypeResult} />
          )}

          {tab === 'phases' && (
            <PhasesTab scout={scout} sample={sample} onOpenGame={openGame} />
          )}

          {tab === 'psychology' && <PsychologyTab scout={scout} />}

          {tab === 'openings' && (
            <OpeningsTab
              scout={scout}
              sample={sample}
              showAllWhite={showAllWhite}
              showAllBlack={showAllBlack}
              onToggleWhite={() => setShowAllWhite((v) => !v)}
              onToggleBlack={() => setShowAllBlack((v) => !v)}
            />
          )}

          {tab === 'tactics' && <TacticsTab scout={scout} sample={sample} onOpenGame={openGame} />}

          {tab === 'rivals' && (
            <RivalsTab
              scout={scout}
              accountId={accountId}
              selectedRival={selectedRival}
              rivalSearch={rivalSearch}
              onRivalSearchChange={setRivalSearch}
              visibleRivals={visibleRivals}
              rivalRows={rivalRows}
              showAllRivals={showAllRivals}
              onToggleShowAll={() => setShowAllRivals((v) => !v)}
              onSelectRival={setRivalKey}
              onReplay={(recordId) => openGame(recordId)}
            />
          )}
        </>
      )}

      {/* Save preset */}
      <SavePresetModal
        open={presetOpen}
        onClose={() => setPresetOpen(false)}
        presetName={presetName}
        onPresetNameChange={setPresetName}
        onSave={() => void savePreset()}
        canSave={!!presetName.trim()}
        accountName={account?.displayName}
        filter={filter}
      />

      <ArchetypeInfoModal
        open={archetypeInfoOpen}
        onClose={() => setArchetypeInfoOpen(false)}
        currentArchetypeId={archetypeResult?.archetype.id ?? null}
      />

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

      <PuzzleTrainerModal
        open={breakthrough !== null}
        puzzles={breakthrough?.puzzles ?? []}
        initialPuzzleId={breakthrough?.puzzles[0]?.id ?? null}
        solvedDaily={[]}
        solvedPersonal={breakthrough?.solved ?? []}
        onSolved={handleBreakthroughSolved}
        onClose={() => setBreakthrough(null)}
      />
    </div>
  );
}

// Re-exporting keeps local imports tidy in tests and pages that reuse these shapes.
export type { ScoutData, OpeningRow, RivalRow };
export type { Color };
