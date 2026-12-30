import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  Clock,
  FileText,
  Globe,
  LoaderCircle,
  Play,
  Plus,
  Save,
  Swords,
  Trash2,
  TriangleAlert,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_TC_INFLUENCE,
  DIFFICULTIES,
  TIME_CLASSES,
  defaultBlendConfig,
  type BlendConfig,
  type Difficulty,
  type PlayerAccount,
  type SavedBot,
  type TimeClass,
} from '../types';
import { useApp } from '../state/AppContext';
import type { NavOptions, PageId } from '../nav';
import {
  ImportError,
  importChessCom,
  importLichess,
  importPgn,
  type ImportProgress,
  type PgnPerspective,
} from '../lib/importers';
import {
  blendEntryCount,
  buildBlendData,
  effectiveAccountShares,
  normalizeBlendConfig,
  summarizeBlendElo,
  summarizeWeightedElo,
  summarizeWeightedGames,
} from '../lib/blend';
import { GAME_PHASES, PHASE_LABEL } from '../lib/analysis';
import { BLEND_CONFIG_KEY, SELECTED_BOT_KEY, SELECTED_LEGEND_KEY, loadBuilderConfig } from '../lib/blendStorage';
import { LEGENDS, getLegend } from '../data/legends';
import { legendPortrait } from '../lib/legendPortraits';
import { formatDate } from '../lib/chess';
import { formatDifficulty, isDifficulty } from '../lib/bot';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Notice,
  PlatformBadge,
  ProgressBar,
  RangeSlider,
  ScoreBar,
} from '../components/ui';
import { FilterBar, FilterSearch, FilterSelect } from '../components/Filters';
import { filterAccounts, filterSavedBots, type PlatformFilter } from '../lib/listFilters';


type ImportTab = 'chesscom' | 'lichess' | 'pgn';

const TC_LABEL: Record<TimeClass, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Correspondence',
  other: 'Other / unknown',
};

const TC_COLOR: Record<TimeClass, string> = {
  bullet: '#f7d36b',
  blitz: '#8be36b',
  rapid: '#6fc7f7',
  classical: '#b99bf7',
  correspondence: '#f09b74',
  other: '#8b9a93',
};

function errorMessage(err: unknown): string {
  if (err instanceof ImportError) return err.message;
  if (err instanceof Error) {
    if (err.name === 'AbortError') return 'Import cancelled. Games received before cancellation were not saved.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(err.message)) {
      return 'Connection failed. Check your internet connection, then try again. The service may also be blocking browser requests.';
    }
    return err.message;
  }
  return 'Something went wrong during the import.';
}

interface Feedback {
  tone: 'success' | 'warn' | 'error';
  title: string;
  lines: string[];
}

export function Players({ onNavigate }: { onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  const { accounts, bots, ready, importAccounts, removeAccount, addBot, removeBot, pushToast, analysis } = useApp();
  const [tab, setTab] = useState<ImportTab>('chesscom');
  const [platform, setPlatform] = useState<'chesscom' | 'lichess'>('chesscom');
  const [username, setUsername] = useState('');
  const [maxGames, setMaxGames] = useState('100');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pgnText, setPgnText] = useState('');
  const [pgnName, setPgnName] = useState('');
  const [perspective, setPerspective] = useState<PgnPerspective>('both');
  const abortRef = useRef<AbortController | null>(null);
  const pgnInputRef = useRef<HTMLInputElement>(null);

  const [config, setConfig] = useState<BlendConfig>(() => defaultBlendConfig());
  const [difficulty, setDifficulty] = useState<Difficulty>(0);
  const [legendToAdd, setLegendToAdd] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryPlatform, setLibraryPlatform] = useState<PlatformFilter>('all');
  const [botQuery, setBotQuery] = useState('');

  // Load local blend config once accounts are ready.
  useEffect(() => {
    if (!ready || initialized) return;
    setConfig(loadBuilderConfig(accounts));
    setInitialized(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, initialized]);

  // Drop accounts that no longer exist; do not re-add removed accounts unless untouched.
  useEffect(() => {
    if (!ready || !initialized) return;
    setConfig((prev) => {
      const ids = new Set(accounts.map((a) => a.id));
      const filtered = prev.accounts.filter((a) => ids.has(a.accountId));
      if (filtered.length === prev.accounts.length) return prev;
      return { ...prev, accounts: filtered };
    });
  }, [accounts, ready, initialized]);

  useEffect(() => {
    if (!initialized) return;
    try {
      localStorage.setItem(BLEND_CONFIG_KEY, JSON.stringify(config));
    } catch {
      /* storage can be unavailable in private mode; blend still works in memory */
    }
  }, [config, initialized]);

  const updateConfig = (updater: (prev: BlendConfig) => BlendConfig) => {
    setConfig((prev) => updater(prev));
  };

  const startImport = async () => {
    if (importing) return;
    if (!username.trim()) {
      setFeedback({ tone: 'error', title: 'Username needed', lines: ['Enter a username before importing.'] });
      return;
    }
    setImporting(true);
    setFeedback(null);
    setProgress({ phase: 'Starting import', imported: 0 });
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const requested = Number(maxGames);
      if (!Number.isInteger(requested) || requested < 1 || requested > 500) {
        setFeedback({ tone: 'error', title: 'Enter a game limit', lines: ['Enter a whole number of games from 1 to 500.'] });
        setProgress(null);
        setImporting(false);
        return;
      }
      const limit = requested;
      const outcome =
        platform === 'chesscom'
          ? await importChessCom(username, { maxGames: limit, signal: controller.signal, onProgress: setProgress })
          : await importLichess(username, { maxGames: limit, signal: controller.signal, onProgress: setProgress });
      const results = await importAccounts(outcome.accounts);
      const added = results.reduce((s, r) => s + r.added, 0);
      const duplicates = results.reduce((s, r) => s + r.duplicates, 0);
      const lines = outcome.warnings.length ? outcome.warnings : [];
      if (duplicates > 0) lines.push(`${duplicates} duplicate game${duplicates === 1 ? '' : 's'} were skipped.`);
      lines.push('Background analysis starts automatically when enabled in Settings.');
      setFeedback({
        tone: 'success',
        title: `${outcome.accounts[0]?.displayName ?? username}: ${added} new game${added === 1 ? '' : 's'} imported`,
        lines,
      });
      pushToast(`${added} game${added === 1 ? '' : 's'} added for ${outcome.accounts[0]?.displayName ?? username}.`, 'success');
      // Add freshly imported accounts to the blend when slots are free.
      updateConfig((prev) => {
        const next = normalizeBlendConfig(accounts, prev);
        const list = [...next.accounts];
        for (const acc of outcome.accounts) {
          if (list.length < 6 && !list.some((a) => a.accountId === acc.id)) {
            list.push({ accountId: acc.id, percent: list.length === 0 ? 100 : 50 });
          }
        }
        return { ...next, accounts: list };
      });
    } catch (err) {
      const message = errorMessage(err);
      if ((err as Error).name === 'AbortError') {
        setFeedback({ tone: 'warn', title: 'Import cancelled', lines: [message] });
      } else {
        setFeedback({ tone: 'error', title: 'Import failed', lines: [message] });
      }
    } finally {
      setImporting(false);
      abortRef.current = null;
    }
  };

  const startPgnImport = async () => {
    if (importing) return;
    if (!pgnText.trim()) {
      setFeedback({ tone: 'error', title: 'PGN needed', lines: ['Choose a PGN file or paste PGN moves first.'] });
      return;
    }
    setImporting(true);
    setFeedback(null);
    setProgress({ phase: 'Parsing PGN', imported: 0 });
    try {
      // Yield once so the spinner paints before parsing large files.
      await new Promise((resolve) => setTimeout(resolve, 30));
      const outcome = importPgn(pgnText, perspective, setProgress);
      const results = await importAccounts(outcome.accounts);
      const added = results.reduce((s, r) => s + r.added, 0);
      const duplicates = results.reduce((s, r) => s + r.duplicates, 0);
      const lines = [...outcome.warnings];
      if (duplicates > 0) lines.push(`${duplicates} duplicate game${duplicates === 1 ? '' : 's'} were skipped.`);
      lines.push(`${outcome.accounts.length} player profile${outcome.accounts.length === 1 ? '' : 's'} created or updated: ${outcome.accounts.map((a) => a.displayName).join(', ')}.`);
      setFeedback({ tone: 'success', title: `${added} game${added === 1 ? '' : 's'} imported from ${pgnName || 'PGN'}`, lines });
      pushToast(`${added} game${added === 1 ? '' : 's'} imported from PGN.`, 'success');
      updateConfig((prev) => {
        const next = normalizeBlendConfig(accounts, prev);
        const list = [...next.accounts];
        for (const acc of outcome.accounts) {
          if (list.length < 6 && !list.some((a) => a.accountId === acc.id)) list.push({ accountId: acc.id, percent: list.length === 0 ? 100 : 50 });
        }
        return { ...next, accounts: list };
      });
      setPgnText('');
      setPgnName('');
      if (pgnInputRef.current) pgnInputRef.current.value = '';
    } catch (err) {
      setFeedback({ tone: 'error', title: 'PGN import failed', lines: [errorMessage(err)] });
    } finally {
      setImporting(false);
    }
  };

  const handleFile = async (file: File | undefined | null) => {
    if (!file) return;
    if (file.size > 40 * 1024 * 1024) {
      setFeedback({ tone: 'error', title: 'File too large', lines: ['PGN files up to 40 MB are supported in the browser.'] });
      return;
    }
    try {
      const text = await file.text();
      setPgnText(text);
      setPgnName(file.name);
    } catch {
      setFeedback({ tone: 'error', title: 'Could not read file', lines: ['The selected file could not be read. Try again or paste the PGN text.'] });
    }
  };

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const blend = useMemo(() => buildBlendData(accounts, config, { withBook: false }), [accounts, config]);
  const blendElo = useMemo(() => summarizeBlendElo(blend), [blend]);
  const blendSummary = useMemo(() => summarizeWeightedGames(blend.weightedGames), [blend]);
  const effective = useMemo(() => effectiveAccountShares(accounts, config), [accounts, config]);
  const legendConfig = config.legends ?? [];
  const shareRows = useMemo(
    () => [
      ...blend.accountShares.filter((a) => a.share > 0).map((a) => ({ id: a.accountId, name: a.name, share: a.share })),
      ...blend.legendShares.filter((l) => l.share > 0).map((l) => ({ id: `legend:${l.legendId}`, name: l.name, share: l.share })),
    ],
    [blend],
  );
  const [tcCounts, setTcCounts] = useState<Record<TimeClass, number>>({ bullet: 0, blitz: 0, rapid: 0, classical: 0, correspondence: 0, other: 0 });
  useEffect(() => {
    const selectedIds = new Set(config.accounts.map((a) => a.accountId));
    const counts: Record<TimeClass, number> = { bullet: 0, blitz: 0, rapid: 0, classical: 0, correspondence: 0, other: 0 };
    for (const acc of accounts) {
      if (!selectedIds.has(acc.id)) continue;
      for (const game of acc.games) counts[game.timeClass]++;
    }
    setTcCounts(counts);
  }, [accounts, config.accounts]);

  const visibleAccounts = useMemo(
    () => filterAccounts(accounts, libraryQuery, libraryPlatform),
    [accounts, libraryQuery, libraryPlatform],
  );
  const visibleBots = useMemo(() => filterSavedBots(bots, botQuery), [bots, botQuery]);
  const hasLibraryFilters = libraryQuery.trim() !== '' || libraryPlatform !== 'all';
  const hasBotFilter = botQuery.trim() !== '';
  const clearLibraryFilters = () => {
    setLibraryQuery('');
    setLibraryPlatform('all');
  };

  const analyzedGames = blend.weightedGames.filter((w) => w.game.analysis?.summary[w.game.playerColor]?.moves).length;
  const rawSelected = blend.weightedGames.length;
  const rawSliderSum = [...config.accounts, ...legendConfig].reduce((s, a) => s + a.percent, 0);
  const selectedCount = config.accounts.length + legendConfig.length;

  const addAccount = (accountId: string) => {
    if (selectedCount >= 6 || config.accounts.some((a) => a.accountId === accountId)) return;
    updateConfig((prev) => ({
      ...prev,
      accounts: [...prev.accounts, { accountId, percent: blendEntryCount(prev) === 0 ? 100 : 50 }],
    }));
  };

  const addLegend = (legendId: string) => {
    if (!legendId || selectedCount >= 6 || legendConfig.some((l) => l.legendId === legendId)) return;
    updateConfig((prev) => ({
      ...prev,
      legends: [...(prev.legends ?? []), { legendId, percent: blendEntryCount(prev) === 0 ? 100 : 50 }],
    }));
  };

  const removeFromBlend = (accountId: string) => {
    updateConfig((prev) => ({ ...prev, accounts: prev.accounts.filter((a) => a.accountId !== accountId) }));
  };

  const removeLegend = (legendId: string) => {
    updateConfig((prev) => ({ ...prev, legends: (prev.legends ?? []).filter((l) => l.legendId !== legendId) }));
  };

  const setPercent = (accountId: string, percent: number) => {
    updateConfig((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.accountId === accountId ? { ...a, percent } : a)),
    }));
  };

  const setLegendPercent = (legendId: string, percent: number) => {
    updateConfig((prev) => ({
      ...prev,
      legends: (prev.legends ?? []).map((l) => (l.legendId === legendId ? { ...l, percent } : l)),
    }));
  };

  const balanceAccounts = () => {
    updateConfig((prev) => {
      const legends = prev.legends ?? [];
      const n = prev.accounts.length + legends.length;
      if (!n) return prev;
      const base = Math.floor(100 / n);
      let remainder = 100 - base * n;
      const nextPercent = () => {
        const extra = remainder > 0 ? 1 : 0;
        if (extra) remainder--;
        return base + extra;
      };
      return {
        ...prev,
        accounts: prev.accounts.map((a) => ({ ...a, percent: nextPercent() })),
        legends: legends.map((l) => ({ ...l, percent: nextPercent() })),
      };
    });
  };

  const tcLastValueRef = useRef<Partial<Record<TimeClass, number>>>({});

  const setTc = (tc: TimeClass, value: number) => {
    if (value > 0) tcLastValueRef.current[tc] = value;
    updateConfig((prev) => ({ ...prev, tcInfluence: { ...prev.tcInfluence, [tc]: value } }));
  };

  const toggleTcExcluded = (tc: TimeClass) => {
    updateConfig((prev) => {
      const current = prev.tcInfluence[tc] ?? 0;
      if (current > 0) {
        tcLastValueRef.current[tc] = current;
        return { ...prev, tcInfluence: { ...prev.tcInfluence, [tc]: 0 } };
      }
      const restore = tcLastValueRef.current[tc] ?? DEFAULT_TC_INFLUENCE[tc] ?? 100;
      return { ...prev, tcInfluence: { ...prev.tcInfluence, [tc]: restore > 0 ? restore : 100 } };
    });
  };

  const excludeFastTcs = () => {
    updateConfig((prev) => {
      const next = { ...prev.tcInfluence };
      for (const tc of ['bullet', 'blitz'] as TimeClass[]) {
        if ((next[tc] ?? 0) > 0) tcLastValueRef.current[tc] = next[tc];
        next[tc] = 0;
      }
      return { ...prev, tcInfluence: next };
    });
  };

  const resetTc = () => {
    updateConfig((prev) => ({ ...prev, tcInfluence: { ...DEFAULT_TC_INFLUENCE } }));
  };

  const saveBot = async () => {
    if (!selectedCount) {
      pushToast('Add at least one account to the blend before saving a bot.', 'info');
      return;
    }
    const blendNames = [...blend.accountShares.map((a) => a.name), ...blend.legendShares.map((l) => l.name)];
    const name = (config.name ?? '').trim() || `${blendNames.map((n) => n.split(' ')[0]).slice(0, 2).join(' + ')} blend`;
    const savedConfig = normalizeBlendConfig(accounts, { ...config, name });
    const bot: SavedBot = {
      id: `bot:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
      name,
      config: savedConfig,
      difficulty,
      createdAt: Date.now(),
    };
    await addBot(bot);
    // Keep the name in the builder so the next game shows it too.
    setConfig(savedConfig);
    pushToast(`Saved bot “${name}” locally.`, 'success');
  };

  const loadBot = (bot: SavedBot) => {
    setConfig(normalizeBlendConfig(accounts, { ...bot.config, name: bot.name }));
    setDifficulty(isDifficulty(bot.difficulty) ? bot.difficulty : 0);
    // Loading only fills the builder. Play should use the edited builder blend.
    try {
      localStorage.removeItem(SELECTED_BOT_KEY);
      localStorage.removeItem(SELECTED_LEGEND_KEY);
    } catch {
      /* ignore */
    }
    pushToast(`Loaded “${bot.name}” into the blend builder.`, 'info');
  };

  const playBot = (bot?: SavedBot) => {
    if (bot) {
      setConfig(normalizeBlendConfig(accounts, { ...bot.config, name: bot.name }));
      setDifficulty(isDifficulty(bot.difficulty) ? bot.difficulty : 0);
      try {
        localStorage.setItem(SELECTED_BOT_KEY, bot.id);
        localStorage.removeItem(SELECTED_LEGEND_KEY);
      } catch {
        /* ignore */
      }
    } else {
      // Play the current builder blend, not a legend or saved bot selected earlier.
      try {
        localStorage.setItem(BLEND_CONFIG_KEY, JSON.stringify(normalizeBlendConfig(accounts, config)));
        localStorage.removeItem(SELECTED_BOT_KEY);
        localStorage.removeItem(SELECTED_LEGEND_KEY);
      } catch {
        /* ignore */
      }
    }
    onNavigate('play');
  };

  const removeAccountConfirmed = async (acc: PlayerAccount) => {
    const ok = window.confirm(`Remove ${acc.displayName} and all ${acc.games.length} stored games from this browser? This cannot be undone.`);
    if (!ok) return;
    await removeAccount(acc.id);
    pushToast(`Removed ${acc.displayName}.`, 'info');
  };

  return (
    <div className="page page-players">
      <div className="page-header">
        <div>
          <div className="eyebrow">Players &amp; blending</div>
          <h1 className="page-title">Build your blend</h1>
          <p className="page-subtitle">
            Import completed games, then mix up to six accounts and historical players with any number of time controls. Every game counts equally in its bin; age is never weighted.
          </p>
        </div>
        <div className="page-actions">
          <Button variant="secondary" onClick={() => onNavigate('scout')}>
            <Users size={16} /> Open Player Insights
          </Button>
          <Button variant="primary" onClick={() => playBot()}>
            <Play size={16} /> Play a bot
          </Button>
        </div>
      </div>

      {/* Import */}
      <Card className="import-card">
        <CardHeader
          icon={<Upload size={18} />}
          title="Import real games"
          subtitle="Choose a source. Games are stored locally in IndexedDB and never uploaded to a ChessBlend server."
          action={
            <div className="segmented">
              <button type="button" className={tab === 'chesscom' ? 'is-active' : ''} onClick={() => { setTab('chesscom'); setPlatform('chesscom'); setFeedback(null); }}>
                Chess.com
              </button>
              <button type="button" className={tab === 'lichess' ? 'is-active' : ''} onClick={() => { setTab('lichess'); setPlatform('lichess'); setFeedback(null); }}>
                Lichess
              </button>
              <button type="button" className={tab === 'pgn' ? 'is-active' : ''} onClick={() => { setTab('pgn'); setFeedback(null); }}>
                PGN file
              </button>
            </div>
          }
        />

        {tab !== 'pgn' ? (
          <div className="import-body">
            <div className="import-form">
              <label className="field field-grow">
                <span>{(tab === 'chesscom' ? 'Chess.com' : 'Lichess') + ' username'}</span>
                <div className="input-with-icon">
                  <Globe size={16} />
                  <input
                    type="text"
                    value={username}
                    placeholder={tab === 'chesscom' ? 'e.g. hikaru, erik, your username' : 'e.g. DrNykterstein, your username'}
                    onChange={(e) => setUsername(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && !importing && void startImport()}
                    disabled={importing}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
              </label>
              <label className="field field-count">
                <span>Games to import (1–500)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={3}
                  value={maxGames}
                  onChange={(e) => setMaxGames(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                  onBlur={() => {
                    const n = Number(maxGames);
                    if (!maxGames.trim()) return;
                    if (!Number.isFinite(n) || n < 1) setMaxGames('1');
                    else if (n > 500) setMaxGames('500');
                    else setMaxGames(String(Math.floor(n)));
                  }}
                  placeholder="e.g. 100"
                  disabled={importing}
                  aria-label="Number of games to import, 1 to 500"
                />
              </label>
              <Button variant="primary" size="lg" onClick={() => void startImport()} loading={importing} className="import-submit">
                {!importing && <Upload size={17} />} {importing ? 'Importing…' : 'Import games'}
              </Button>
            </div>
            <p className="import-help">
              {tab === 'chesscom'
                ? 'Uses the public Chess.com Published-Data API. Monthly archives are read newest first, one at a time, to respect rate limits. Variants are skipped; standard chess games are deduplicated by game ID.'
                : 'Uses the public Lichess game export stream. Only finished standard games are kept. Clock data is imported so ChessBlend can learn thinking time and time-trouble habits.'}
            </p>
          </div>
        ) : (
          <div className="import-body import-pgn">
            <div
              className="pgn-drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFile(e.dataTransfer.files?.[0]);
              }}
            >
              <FileText size={22} />
              <div>
                <strong>{pgnName || 'Drop a .pgn file here, or choose one'}</strong>
                <span>Multi-game PGN supported. Standard chess only. Clocks in comments are read when every move has one.</span>
              </div>
              <input
                ref={pgnInputRef}
                type="file"
                accept=".pgn,.txt,text/plain,application/x-chess-pgn"
                onChange={(e) => void handleFile(e.target.files?.[0])}
                disabled={importing}
                aria-label="Choose PGN file"
              />
              <Button variant="secondary" size="sm" onClick={() => pgnInputRef.current?.click()} disabled={importing}>
                Choose file
              </Button>
            </div>
            <textarea
              className="pgn-textarea"
              value={pgnText}
              onChange={(e) => {
                setPgnText(e.target.value);
                if (pgnName) setPgnName('');
              }}
              placeholder="…or paste PGN movetext here. Example:&#10;[Event &quot;Club game&quot;]&#10;[White &quot;Player A&quot;]&#10;[Black &quot;Player B&quot;]&#10;[Result &quot;1-0&quot;]&#10;&#10;1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0"
              spellCheck={false}
              disabled={importing}
              rows={5}
            />
            <div className="import-pgn-foot">
              <div className="field">
                <span>Import perspective</span>
                <div className="segmented">
                  <button type="button" className={perspective === 'both' ? 'is-active' : ''} onClick={() => setPerspective('both')} disabled={importing}>Both players</button>
                  <button type="button" className={perspective === 'white' ? 'is-active' : ''} onClick={() => setPerspective('white')} disabled={importing}>White only</button>
                  <button type="button" className={perspective === 'black' ? 'is-active' : ''} onClick={() => setPerspective('black')} disabled={importing}>Black only</button>
                </div>
              </div>
              <Button variant="primary" size="lg" onClick={() => void startPgnImport()} loading={importing}>
                {!importing && <FileText size={17} />} {importing ? 'Parsing…' : 'Import PGN'}
              </Button>
            </div>
          </div>
        )}

        {importing && (
          <div className="import-progress">
            <div className="import-progress-head">
              <span><LoaderCircle size={15} className="spin" /> {progress?.phase || 'Working…'}</span>
              <span>{progress?.detail || (progress?.total ? `${progress.imported} / ${progress.total}` : progress?.imported ? `${progress.imported} games` : '')}</span>
              <Button variant="ghost" size="sm" onClick={() => abortRef.current?.abort()}>
                <X size={14} /> Cancel
              </Button>
            </div>
            <ProgressBar value={progress?.total ? progress.imported : 35} max={progress?.total || 100} tone="green" />
          </div>
        )}

        {feedback && (
          <div className="import-feedback">
            <Notice tone={feedback.tone === 'success' ? 'success' : feedback.tone === 'warn' ? 'warn' : 'error'} icon={feedback.tone === 'success' ? <Check size={16} /> : <TriangleAlert size={16} />}>
              <strong>{feedback.title}</strong>
              {feedback.lines.length > 0 && (
                <ul>
                  {feedback.lines.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
            </Notice>
          </div>
        )}
      </Card>

      <div className="players-two-col">
        {/* Blend builder */}
        <Card className="blend-builder">
          <CardHeader
            icon={<Swords size={18} />}
            title="Blend builder"
            subtitle={`${selectedCount} of 6 player slots used · ${
              blendElo
                ? `≈ ${Math.round(blendElo.elo)} estimated Elo${blendElo.games ? ` from ${blendElo.games} analyzed game${blendElo.games === 1 ? '' : 's'}` : ''}${blendElo.source === 'legends' || blendElo.source === 'mixed' ? ' with legend strength targets' : ''}`
                : selectedCount ? 'no analyzed games yet' : 'select accounts or historical players to begin'
            }`}
            action={
              selectedCount > 0 ? (
                <Button variant="ghost" size="sm" onClick={balanceAccounts}>
                  Balance to 100%
                </Button>
              ) : undefined
            }
          />

          <div className="blend-add-row blend-legend-add">
            <label className="blend-add-label" htmlFor="add-legend-select">Add historical player:</label>
            <select
              id="add-legend-select"
              className="blend-legend-select"
              value={legendToAdd}
              onChange={(e) => setLegendToAdd(e.target.value)}
              disabled={selectedCount >= 6}
            >
              <option value="">{selectedCount >= 6 ? 'Blend is full (6 max)' : 'Choose a historical player…'}</option>
              {LEGENDS.filter((l) => !legendConfig.some((e) => e.legendId === l.id)).map((l) => (
                <option key={l.id} value={l.id}>{l.name} · ≈{l.strength} Elo · {l.signature}</option>
              ))}
            </select>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => { if (legendToAdd) { addLegend(legendToAdd); setLegendToAdd(''); } }}
              disabled={!legendToAdd || selectedCount >= 6}
            >
              <Plus size={14} /> Add historical player
            </Button>
            {selectedCount >= 6 && <span className="blend-add-limit">Limit reached: remove a player to add another.</span>}
          </div>

          {selectedCount === 0 ? (
            <EmptyState
              icon={<Users size={24} />}
              title="No players in the blend yet"
              compact
              action={
                accounts.length > 0 ? (
                  <Button variant="primary" onClick={() => updateConfig(() => defaultBlendConfig(accounts))}>
                    <Plus size={16} /> Blend first {Math.min(6, accounts.length)} account{accounts.length === 1 ? '' : 's'}
                  </Button>
                ) : undefined
              }
            >
              Pick accounts below, or add a historical player above. You can blend up to six accounts and historical players with percentage sliders. Total slider value is normalized to 100%.
            </EmptyState>
          ) : (
            <>
              <div className="blend-accounts">
                {config.accounts.map((entry) => {
                  const acc = accountById.get(entry.accountId);
                  if (!acc) return null;
                  const share = effective.find((e) => e.accountId === entry.accountId)?.share ?? 0;
                  return (
                    <div className="blend-account-row" key={entry.accountId}>
                      <div className="blend-account-id">
                        <Avatar name={acc.displayName} size={34} />
                        <div>
                          <strong>{acc.displayName}</strong>
                          <span>{acc.games.length.toLocaleString()} games · {acc.platform === 'chesscom' ? 'Chess.com' : acc.platform === 'lichess' ? 'Lichess' : 'PGN'}</span>
                        </div>
                        <Badge tone="green" title="Effective share after normalizing all account sliders">{(share * 100).toFixed(1)}% effective</Badge>
                      </div>
                      <div className="blend-account-control">
                        <RangeSlider
                          compact
                          label="Account influence"
                          value={entry.percent}
                          onChange={(v) => setPercent(entry.accountId, v)}
                          hint={`Raw slider sum is ${rawSliderSum}%. Effective account share is ${(share * 100).toFixed(1)}%.`}
                        />
                        <button type="button" className="icon-btn" onClick={() => removeFromBlend(entry.accountId)} aria-label={`Remove ${acc.displayName} from blend`} title="Remove from blend">
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {legendConfig.map((entry) => {
                  const leg = getLegend(entry.legendId);
                  if (!leg) return null;
                  const share = blend.legendShares.find((l) => l.legendId === entry.legendId)?.share ?? 0;
                  return (
                    <div className="blend-account-row" key={`legend:${entry.legendId}`}>
                      <div className="blend-account-id">
                        <Avatar name={leg.name} size={34} tone={leg.accent} image={legendPortrait(leg.id)} />
                        <div>
                          <strong>{leg.name}</strong>
                          <span>Historical player · ≈ {leg.strength} Elo · {leg.openings.join(', ')}</span>
                        </div>
                        <Badge tone="green" title="Effective share after normalizing all player sliders">{(share * 100).toFixed(1)}% effective</Badge>
                      </div>
                      <div className="blend-account-control">
                        <RangeSlider
                          compact
                          label="Player influence"
                          value={entry.percent}
                          onChange={(v) => setLegendPercent(entry.legendId, v)}
                          hint={`Raw slider sum is ${rawSliderSum}%. Effective share is ${(share * 100).toFixed(1)}%.`}
                        />
                        <button type="button" className="icon-btn" onClick={() => removeLegend(entry.legendId)} aria-label={`Remove ${leg.name} from blend`} title="Remove from blend">
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Available accounts */}
              {accounts.some((a) => !config.accounts.some((c) => c.accountId === a.id)) && (
                <div className="blend-add-row">
                  <span className="blend-add-label">Add account{selectedCount >= 6 ? ' (limit 6 reached)' : ''}:</span>
                  <div className="blend-add-chips">
                    {accounts
                      .filter((a) => !config.accounts.some((c) => c.accountId === a.id))
                      .map((acc) => (
                        <button
                          type="button"
                          key={acc.id}
                          className="add-chip"
                          disabled={selectedCount >= 6}
                          onClick={() => addAccount(acc.id)}
                          title={selectedCount >= 6 ? 'A blend can contain at most six players (accounts and historical players)' : `Add ${acc.displayName} to the blend`}
                        >
                          <Plus size={13} /> {acc.displayName}
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <div className="blend-section-head">
                <div>
                  <h4>Time control influence</h4>
                  <p>Each type gets its own 0–100 slider and an Exclude button. Excluded time controls stay out of the bot: they do not change its estimated Elo, learned opening book or move choices. Historical players have no imported time controls; their signature lines and strength apply at every time control. Your saved bots keep these exclusions.</p>
                </div>
                <div className="blend-section-actions">
                  <Button variant="ghost" size="sm" onClick={excludeFastTcs} title="Set bullet and blitz influence to 0">
                    Exclude bullet &amp; blitz
                  </Button>
                  <Button variant="ghost" size="sm" onClick={resetTc}>Reset</Button>
                </div>
              </div>
              <div className="tc-grid">
                {TIME_CLASSES.map((tc) => {
                  const share = (blend.tcShares[tc] ?? 0) * 100;
                  const count = tcCounts[tc] ?? 0;
                  const excluded = (config.tcInfluence[tc] ?? 0) === 0;
                  return (
                    <div className={`tc-row ${excluded ? 'is-off is-excluded' : ''}`} key={tc}>
                      <div className="tc-head">
                        <span className="tc-name"><i className="tc-dot" style={{ background: TC_COLOR[tc] }} /> {TC_LABEL[tc]}</span>
                        <div className="tc-head-right">
                          <span className="tc-count">{count} game{count === 1 ? '' : 's'} · {excluded ? 'excluded' : `${share.toFixed(1)}% of blend`}</span>
                          <button
                            type="button"
                            className={`tc-exclude-btn ${excluded ? 'is-excluded' : ''}`}
                            onClick={() => toggleTcExcluded(tc)}
                            disabled={count === 0}
                            aria-pressed={excluded}
                            title={excluded ? `Include ${TC_LABEL[tc]} games in the blend again` : `Exclude ${TC_LABEL[tc]} games from the blend and the bots built from it`}
                          >
                            {excluded ? 'Include' : 'Exclude'}
                          </button>
                        </div>
                      </div>
                      <RangeSlider
                        compact
                        label="Influence"
                        value={config.tcInfluence[tc]}
                        onChange={(v) => setTc(tc, v)}
                        accent={TC_COLOR[tc]}
                        disabled={count === 0}
                        hint={count === 0 ? 'No games of this time control in the selected accounts.' : excluded ? 'Excluded. Press Include, or raise the slider, to use this time control again.' : undefined}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Live summary */}
              <div className="blend-summary">
                <div className="blend-summary-head">
                  <div>
                    <span className="eyebrow">Estimated base Elo</span>
                    <div className="blend-elo-value">
                      {blendElo ? Math.round(blendElo.elo) : '—'}
                      {blendElo && <small>± {Math.round(blendElo.weight)} weighted weight</small>}
                    </div>
                    <p>
                      {blendElo
                        ? blendElo.games > 0
                          ? `Weighted mean of per-game performance from ${blendElo.games} analyzed game${blendElo.games === 1 ? '' : 's'} (of ${rawSelected} selected)${blendElo.source === 'legends' || blendElo.source === 'mixed' ? ' and historical player strength targets' : ''}, by slider share. Only Stockfish 19 move quality from the selected games is used; Chess.com and Lichess ratings are excluded, and dates are excluded.`
                          : 'Weighted mean of historical player strength targets by slider share. Add analyzed account games to include measured Elo; site ratings are never used.'
                        : selectedCount
                          ? 'No analyzed games in this blend yet. Stockfish analysis runs in the background and fills this estimate automatically.'
                          : 'Add accounts, games or historical players first.'}
                    </p>
                  </div>
                  <div className="blend-summary-side">
                    <div><span>Games in blend</span><strong>{rawSelected.toLocaleString()}</strong></div>
                    <div><span>Analyzed</span><strong>{analyzedGames}</strong></div>
                    <div><span>Avg. accuracy</span><strong>{blendElo && blendElo.games ? `${blendElo.accuracy.toFixed(1)}%` : '—'}</strong></div>
                    <div><span>Avg. ACPL</span><strong>{blendElo && blendElo.games ? `${blendElo.acpl.toFixed(0)} cp` : '—'}</strong></div>
                  </div>
                </div>
                <div className="phase-elo-grid blend-phase-grid">
                  {GAME_PHASES.map((phase) => {
                    const phaseElo = blendElo?.phases[phase] ?? null;
                    return (
                      <div className="phase-elo-item" key={phase}>
                        <span>{PHASE_LABEL[phase]} Elo</span>
                        <strong>{phaseElo && phaseElo.elo !== null ? Math.round(phaseElo.elo) : '—'}</strong>
                        <small>
                          {phaseElo && phaseElo.elo !== null
                            ? `${phaseElo.games} analyzed game${phaseElo.games === 1 ? '' : 's'} · ${phaseElo.moves} moves${phaseElo.accuracy !== null ? ` · ${phaseElo.accuracy.toFixed(1)}% acc` : ''}`
                            : 'No analyzed moves in this phase yet'}
                        </small>
                      </div>
                    );
                  })}
                </div>
                <div className="blend-distribution">
                  <div className="blend-dist-head">
                    <span>Effective account split</span>
                    <span>Time control split</span>
                  </div>
                  <div className="stacked-bar" aria-label="Effective account split">
                    {shareRows.map((a, i) => (
                      <span key={a.id} style={{ width: `${a.share * 100}%`, background: ['#8be36b', '#6fc7f7', '#f7d36b', '#b99bf7', '#f09b74', '#e58eb8'][i % 6] }} title={`${a.name}: ${(a.share * 100).toFixed(1)}%`} />
                    ))}
                  </div>
                  <div className="stacked-legend">
                    {shareRows.map((a, i) => (
                      <span key={a.id}><i style={{ background: ['#8be36b', '#6fc7f7', '#f7d36b', '#b99bf7', '#f09b74', '#e58eb8'][i % 6] }} /> {a.name} {(a.share * 100).toFixed(1)}%</span>
                    ))}
                  </div>
                  <div className="stacked-bar" aria-label="Time control split">
                    {TIME_CLASSES.filter((tc) => (blend.tcShares[tc] ?? 0) > 0).map((tc) => (
                      <span key={tc} style={{ width: `${(blend.tcShares[tc] ?? 0) * 100}%`, background: TC_COLOR[tc] }} title={`${TC_LABEL[tc]}: ${((blend.tcShares[tc] ?? 0) * 100).toFixed(1)}%`} />
                    ))}
                  </div>
                  <div className="stacked-legend">
                    {TIME_CLASSES.filter((tc) => (blend.tcShares[tc] ?? 0) > 0).map((tc) => (
                      <span key={tc}><i style={{ background: TC_COLOR[tc] }} /> {TC_LABEL[tc]} {((blend.tcShares[tc] ?? 0) * 100).toFixed(1)}%</span>
                    ))}
                  </div>
                </div>
                <div className="blend-wdl">
                  <ScoreBar wins={blendSummary.wins} draws={blendSummary.draws} losses={blendSummary.losses} height={8} />
                </div>
              </div>

              {/* Save bot */}
              <div className="save-bot-row">
                <label className="field field-grow">
                  <span>Bot name (optional)</span>
                  <input type="text" value={config.name ?? ''} onChange={(e) => updateConfig((prev) => ({ ...prev, name: e.target.value }))} placeholder="e.g. Club Blend 1700" maxLength={40} />
                </label>
                <label className="field">
                  <span>Default difficulty</span>
                  <select value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value) as Difficulty)}>
                    {DIFFICULTIES.map((d) => (
                      <option key={d} value={d}>
                        {formatDifficulty(d)} Elo
                      </option>
                    ))}
                  </select>
                </label>
                <Button variant="primary" onClick={() => void saveBot()} disabled={!selectedCount || !ready}>
                  <Save size={16} /> Save custom bot
                </Button>
              </div>
              {analysis.running && (
                <p className="blend-analysis-note">
                  <LoaderCircle size={14} className="spin" /> Analysis in progress: {analysis.done} of {analysis.total} games at depth {analysis.depth}. Elo updates as games finish.
                </p>
              )}
            </>
          )}
        </Card>

        {/* Library + bots */}
        <div className="players-side">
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
                        <Button variant="ghost" size="icon" onClick={() => void removeAccountConfirmed(acc)} aria-label={`Remove ${acc.displayName}`} title="Remove account and its stored games">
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

          <Card className="saved-bots-card">
            <CardHeader icon={<Save size={18} />} title="Saved bots" subtitle={`${bots.length} saved on this device`} />
            {bots.length === 0 ? (
              <EmptyState icon={<Swords size={22} />} title="No saved bots yet" compact>
                Configure a blend above and press “Save custom bot”. It keeps its account weights, time-control influences and default difficulty.
              </EmptyState>
            ) : (
              <>
                <FilterBar
                  count={`${visibleBots.length} of ${bots.length} saved bots`}
                  onReset={hasBotFilter ? () => setBotQuery('') : undefined}
                >
                  <FilterSearch
                    value={botQuery}
                    onChange={setBotQuery}
                    placeholder="Search saved bots by name…"
                    ariaLabel="Search saved bots"
                  />
                </FilterBar>
                {visibleBots.length === 0 ? (
                  <div className="filter-empty">No saved bots match these filters.</div>
                ) : (
              <div className="saved-bots-list">
                {visibleBots.map((bot) => (
                  <div className="saved-bot-row" key={bot.id}>
                    <div className="saved-bot-main">
                      <strong>{bot.name}</strong>
                      <span>
                        {bot.config.accounts.length} account{bot.config.accounts.length === 1 ? '' : 's'}{(bot.config.legends?.length ?? 0) > 0 ? ` · ${bot.config.legends!.length} historical player${bot.config.legends!.length === 1 ? '' : 's'}` : ''} · difficulty {formatDifficulty(bot.difficulty)} · saved {formatDate(bot.createdAt)}
                      </span>
                    </div>
                    <div className="saved-bot-actions">
                      <Button variant="ghost" size="sm" onClick={() => loadBot(bot)} title="Load into the blend builder">Load</Button>
                      <Button variant="secondary" size="sm" onClick={() => playBot(bot)}>
                        <Play size={13} /> Play
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => void removeBot(bot.id)} aria-label={`Delete ${bot.name}`} title="Delete saved bot">
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
                )}
              </>
            )}
            <div className="saved-bots-foot">
              <Button variant="ghost" size="sm" onClick={() => onNavigate('analysis')}>
                How Elo is estimated <ArrowRight size={14} />
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
