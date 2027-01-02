import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  DEFAULT_SETTINGS,
  defaultBlendConfig,
  type AppSettings,
  type BlendConfig,
  type GameAnalysis,
  type PlayerAccount,
  type SavedBot,
  type ScoutPreset,
  type StoredGame,
} from '../types';
import { analysisMatches, analyzeGame } from '../lib/analysis';
import { getReckless } from '../lib/engine';
import {
  readActiveGames,
  removeActiveGameFromList,
  upsertActiveGame,
  writeActiveGames,
  type ActiveGame,
} from '../lib/activeGames';
import {
  readGameHistory,
  removeHistoryGameFromList,
  upsertHistoryGame,
  writeGameHistory,
  type HistoryGame,
} from '../lib/gameHistory';
import {
  buildArenaActiveGame,
  cancelArenaMatch,
  configureArenaMatch,
  getArenaMatchState,
  isArenaMatchViewed,
  subscribeArenaMatch,
} from '../lib/arenaMatch';
import {
  normalizeRepertoireCategory,
  parseRepertoireLabels,
  readRepertoire,
  removeRepertoireFromList,
  upsertRepertoire,
  writeRepertoire,
  type RepertoireEntry,
} from '../lib/repertoire';
import {
  clearAllRecords,
  deleteAccountRecord,
  deleteBotRecord,
  deletePresetRecord,
  loadAllData,
  saveAccountWithGames,
  saveBotRecord,
  saveGameRecord,
  savePresetRecord,
  saveSettings,
} from '../lib/storage';

export interface Toast {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export interface AnalysisState {
  running: boolean;
  paused: boolean;
  done: number;
  total: number;
  current: string;
  currentGameId: string | null;
  errors: number;
  lastError: string | null;
  depth: number;
}

interface Job {
  accountId: string;
  recordId: string;
}

interface AppContextValue {
  ready: boolean;
  persistence: 'indexeddb' | 'memory';
  accounts: PlayerAccount[];
  bots: SavedBot[];
  presets: ScoutPreset[];
  settings: AppSettings;
  analysis: AnalysisState;
  /** Ongoing Play games plus a live AI vs AI match, shown on the Active games page. */
  activeGames: ActiveGame[];
  /** Finished games against bots, shown on the History page. */
  historyGames: HistoryGame[];
  /** Saved analysis positions in the Repertoire list. */
  repertoire: RepertoireEntry[];
  toasts: Toast[];
  importAccounts: (incoming: PlayerAccount[]) => Promise<{ added: number; duplicates: number }[]>;
  removeAccount: (accountId: string) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => void;
  addBot: (bot: SavedBot) => Promise<void>;
  removeBot: (id: string) => Promise<void>;
  addPreset: (preset: ScoutPreset) => Promise<void>;
  removePreset: (id: string) => Promise<void>;
  startAnalysis: (depth?: number, silent?: boolean) => void;
  pauseAnalysis: () => void;
  resumeAnalysis: () => void;
  cancelAnalysis: () => void;
  clearAllData: () => Promise<void>;
  saveActiveGame: (game: ActiveGame) => void;
  removeActiveGame: (id: string) => void;
  recordHistoryGame: (game: HistoryGame) => void;
  removeHistoryGame: (id: string) => void;
  saveRepertoire: (entry: RepertoireEntry) => void;
  updateRepertoire: (id: string, patch: Partial<Pick<RepertoireEntry, 'name' | 'bookmarked' | 'category' | 'labels'>>) => void;
  removeRepertoire: (id: string) => void;
  pushToast: (message: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
  defaultBlend: () => BlendConfig;
}

const AppContext = createContext<AppContextValue | null>(null);

const INITIAL_ANALYSIS: AnalysisState = {
  running: false,
  paused: false,
  done: 0,
  total: 0,
  current: '',
  currentGameId: null,
  errors: 0,
  lastError: null,
  depth: 8,
};

function collectJobs(accountList: PlayerAccount[], depth: number): Job[] {
  const jobs: Job[] = [];
  for (const account of accountList) {
    for (const game of account.games) {
      if (!analysisMatches(game.analysis, depth)) jobs.push({ accountId: account.id, recordId: game.recordId });
    }
  }
  return jobs;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [persistence, setPersistence] = useState<'indexeddb' | 'memory'>('indexeddb');
  const [accounts, setAccounts] = useState<PlayerAccount[]>([]);
  const [bots, setBots] = useState<SavedBot[]>([]);
  const [presets, setPresets] = useState<ScoutPreset[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [analysis, setAnalysis] = useState<AnalysisState>(INITIAL_ANALYSIS);
  const [activeGames, setActiveGames] = useState<ActiveGame[]>([]);
  const [historyGames, setHistoryGames] = useState<HistoryGame[]>([]);
  const [repertoire, setRepertoire] = useState<RepertoireEntry[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // A live AI vs AI match is listed in Active games while it runs. It comes
  // straight from the runner, so it is never saved and cannot go stale.
  const arenaState = useSyncExternalStore(subscribeArenaMatch, getArenaMatchState);
  const arenaActiveGame = useMemo(() => buildArenaActiveGame(arenaState), [arenaState]);
  const shownActiveGames = useMemo(
    () => (arenaActiveGame ? [arenaActiveGame, ...activeGames] : activeGames),
    [activeGames, arenaActiveGame],
  );

  const accountsRef = useRef<PlayerAccount[]>([]);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const analysisRef = useRef<AnalysisState>(INITIAL_ANALYSIS);
  analysisRef.current = analysis;
  const jobsRef = useRef<Job[]>([]);
  const runningRef = useRef(false);
  const pauseRequestedRef = useRef(false);
  const generationRef = useRef(0);
  const countersRef = useRef({ done: 0, total: 0, errors: 0 });
  const depthRef = useRef(8);
  const toastIdRef = useRef(1);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: Toast['tone'] = 'info') => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5200);
    },
    [],
  );

  const setAccountsBoth = useCallback((updater: (prev: PlayerAccount[]) => PlayerAccount[]) => {
    const next = updater(accountsRef.current);
    accountsRef.current = next;
    setAccounts(next);
    return next;
  }, []);

  const applyAnalysis = useCallback((accountId: string, recordId: string, gameAnalysis: GameAnalysis) => {
    let updatedGame: StoredGame | null = null;
    const next = accountsRef.current.map((account) => {
      if (account.id !== accountId) return account;
      let changed = false;
      const games = account.games.map((game) => {
        if (game.recordId !== recordId) return game;
        changed = true;
        updatedGame = { ...game, analysis: gameAnalysis };
        return updatedGame;
      });
      return changed ? { ...account, games } : account;
    });
    accountsRef.current = next;
    setAccounts(next);
    if (updatedGame) void saveGameRecord(updatedGame);
  }, []);

  const runLoop = useCallback(
    async (generation: number, depth: number, silent: boolean) => {
      runningRef.current = true;
      let consecutiveErrors = 0;
      while (jobsRef.current.length && generation === generationRef.current && !pauseRequestedRef.current) {
        const job = jobsRef.current.shift()!;
        const account = accountsRef.current.find((a) => a.id === job.accountId);
        const game = account?.games.find((g) => g.recordId === job.recordId);
        if (!account || !game || analysisMatches(game.analysis, depth)) continue;
        setAnalysis((a) => ({
          ...a,
          running: true,
          paused: false,
          current: `${account.displayName} · vs ${game.opponent || 'Unknown'}`,
          currentGameId: game.recordId,
        }));
        try {
          const result = await analyzeGame(game, depth, (fen, d) => getReckless().evaluate(fen, d));
          if (generation !== generationRef.current) return;
          applyAnalysis(job.accountId, job.recordId, result);
          consecutiveErrors = 0;
          countersRef.current.done++;
          setAnalysis((a) => ({
            ...a,
            done: countersRef.current.done,
            total: countersRef.current.total,
            current: '',
            currentGameId: null,
          }));
        } catch (err) {
          if (generation !== generationRef.current) return;
          consecutiveErrors++;
          countersRef.current.errors++;
          setAnalysis((a) => ({
            ...a,
            errors: countersRef.current.errors,
            lastError: (err as Error).message,
            current: '',
            currentGameId: null,
          }));
          if (consecutiveErrors >= 3) {
            jobsRef.current = [];
            break;
          }
        }
      }
      if (generation !== generationRef.current) return;
      runningRef.current = false;
      const paused = pauseRequestedRef.current && jobsRef.current.length > 0;
      setAnalysis((a) => ({ ...a, running: false, paused, current: '', currentGameId: null }));
      if (!paused && !silent && countersRef.current.total > 0 && countersRef.current.errors === 0) {
        pushToast(`Analysis complete: ${countersRef.current.done} game${countersRef.current.done === 1 ? '' : 's'} at depth ${depth}.`, 'success');
      }
    },
    [applyAnalysis, pushToast],
  );

  const startAnalysis = useCallback(
    (depthInput?: number, silent = false) => {
      const depth = depthInput ?? settingsRef.current.analysisDepth;
      if (runningRef.current) {
        if (analysisRef.current.depth !== depth) {
          if (!silent) pushToast(`Analysis is already running at depth ${analysisRef.current.depth}. Cancel it before changing depth.`, 'info');
          return;
        }
        pauseRequestedRef.current = false;
        setAnalysis((a) => ({ ...a, paused: false }));
        if (jobsRef.current.length) {
          generationRef.current++;
          void runLoop(generationRef.current, depth, silent);
        }
        return;
      }
      const jobs = collectJobs(accountsRef.current, depth);
      if (!jobs.length) {
        setAnalysis((a) => ({ ...a, running: false, paused: false, done: 0, total: 0, current: '', currentGameId: null, depth }));
        if (!silent) pushToast(`Every imported game is already analyzed at depth ${depth}.`, 'info');
        return;
      }
      jobsRef.current = jobs;
      countersRef.current = { done: 0, total: jobs.length, errors: 0 };
      pauseRequestedRef.current = false;
      depthRef.current = depth;
      generationRef.current++;
      const generation = generationRef.current;
      setAnalysis({
        running: true,
        paused: false,
        done: 0,
        total: jobs.length,
        current: '',
        currentGameId: null,
        errors: 0,
        lastError: null,
        depth,
      });
      void runLoop(generation, depth, silent);
    },
    [pushToast, runLoop],
  );

  const pauseAnalysis = useCallback(() => {
    if (!runningRef.current) return;
    pauseRequestedRef.current = true;
    setAnalysis((a) => ({ ...a, paused: true }));
  }, []);

  const resumeAnalysis = useCallback(() => {
    pauseRequestedRef.current = false;
    if (runningRef.current) {
      setAnalysis((a) => ({ ...a, paused: false }));
      return;
    }
    const depth = depthRef.current || analysisRef.current.depth;
    if (!jobsRef.current.length) {
      const jobs = collectJobs(accountsRef.current, depth);
      if (!jobs.length) return;
      jobsRef.current = jobs;
      countersRef.current = { done: 0, total: jobs.length, errors: 0 };
      setAnalysis((a) => ({ ...a, done: 0, total: jobs.length, errors: 0, lastError: null }));
    }
    setAnalysis((a) => ({ ...a, running: true, paused: false, depth }));
    generationRef.current++;
    void runLoop(generationRef.current, depth, false);
  }, [runLoop]);

  const cancelAnalysis = useCallback(() => {
    generationRef.current++;
    jobsRef.current = [];
    runningRef.current = false;
    pauseRequestedRef.current = false;
    countersRef.current = { done: 0, total: 0, errors: 0 };
    setAnalysis((a) => ({ ...a, running: false, paused: false, current: '', currentGameId: null, done: 0, total: 0 }));
  }, []);

  // Initial load.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await loadAllData();
      if (cancelled) return;
      accountsRef.current = data.accounts;
      setAccounts(data.accounts);
      setBots(data.bots);
      setPresets(data.presets);
      settingsRef.current = data.settings;
      setSettings(data.settings);
      depthRef.current = data.settings.analysisDepth;
      setPersistence(data.persistence);
      setActiveGames(readActiveGames());
      setHistoryGames(readGameHistory());
      setRepertoire(readRepertoire());
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Resume unfinished background analysis automatically after load.
  useEffect(() => {
    if (!ready) return;
    if (!settingsRef.current.autoAnalyze) return;
    const jobs = collectJobs(accountsRef.current, settingsRef.current.analysisDepth);
    if (!jobs.length) return;
    const timer = window.setTimeout(() => {
      if (!runningRef.current && generationRef.current === 0) startAnalysis(settingsRef.current.analysisDepth, true);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [ready, startAnalysis]);

  const importAccounts = useCallback(
    async (incoming: PlayerAccount[]) => {
      const results: { added: number; duplicates: number }[] = [];
      const mergedAccounts: PlayerAccount[] = [];
      let next = accountsRef.current;
      for (const incomingAccount of incoming) {
        const existing = next.find((a) => a.id === incomingAccount.id);
        const existingIds = new Set(existing?.games.map((g) => g.id) ?? []);
        const fresh = incomingAccount.games.filter((g) => {
          if (existingIds.has(g.id) || existing?.games.some((eg) => eg.recordId === g.recordId)) {
            incomingAccount.counts.duplicates++;
            return false;
          }
          existingIds.add(g.id);
          return true;
        });
        const merged: PlayerAccount = existing
          ? {
              ...existing,
              displayName: incomingAccount.displayName || existing.displayName,
              title: incomingAccount.title ?? existing.title,
              avatar: incomingAccount.avatar ?? existing.avatar,
              profileUrl: incomingAccount.profileUrl ?? existing.profileUrl,
              updatedAt: Date.now(),
              games: [...existing.games, ...fresh].sort((a, b) => (b.date || 0) - (a.date || 0)),
              counts: {
                imported: existing.games.length + fresh.length,
                skipped: existing.counts.skipped + incomingAccount.counts.skipped,
                duplicates: existing.counts.duplicates + incomingAccount.counts.duplicates,
                variantsSkipped: existing.counts.variantsSkipped + incomingAccount.counts.variantsSkipped,
              },
              warnings: incomingAccount.warnings,
            }
          : incomingAccount;
        await saveAccountWithGames(merged);
        next = next.some((a) => a.id === merged.id)
          ? next.map((a) => (a.id === merged.id ? merged : a))
          : [merged, ...next];
        accountsRef.current = next;
        setAccounts(next);
        mergedAccounts.push(merged);
        results.push({ added: fresh.length, duplicates: incomingAccount.counts.duplicates });
      }
      // Queue background analysis for the freshly imported games.
      if (settingsRef.current.autoAnalyze) {
        const depth = depthRef.current || settingsRef.current.analysisDepth;
        const jobs = mergedAccounts.flatMap((acc) => collectJobs([acc], depth));
        if (jobs.length) {
          jobsRef.current.push(...jobs);
          countersRef.current.total += jobs.length;
          pauseRequestedRef.current = false;
          if (runningRef.current) {
            setAnalysis((a) => ({ ...a, total: countersRef.current.total, paused: false }));
          } else {
            generationRef.current++;
            const gen = generationRef.current;
            setAnalysis((a) => ({
              ...a,
              running: true,
              paused: false,
              total: countersRef.current.total,
              done: countersRef.current.done,
              errors: countersRef.current.errors,
              current: '',
              currentGameId: null,
              depth,
            }));
            void runLoop(gen, depth, false);
          }
        }
      }
      return results;
    },
    [runLoop],
  );

  const removeAccount = useCallback(async (accountId: string) => {
    setAccountsBoth((prev) => prev.filter((a) => a.id !== accountId));
    jobsRef.current = jobsRef.current.filter((j) => j.accountId !== accountId);
    await deleteAccountRecord(accountId);
  }, [setAccountsBoth]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    depthRef.current = next.analysisDepth;
    setSettings(next);
    setAccounts((prev) => prev);
    void saveSettings(next);
  }, []);

  const addBot = useCallback(async (bot: SavedBot) => {
    setBots((prev) => [bot, ...prev.filter((b) => b.id !== bot.id)]);
    await saveBotRecord(bot);
  }, []);

  const removeBot = useCallback(async (id: string) => {
    setBots((prev) => prev.filter((b) => b.id !== id));
    await deleteBotRecord(id);
  }, []);

  const addPreset = useCallback(async (preset: ScoutPreset) => {
    setPresets((prev) => [preset, ...prev.filter((p) => p.id !== preset.id)]);
    await savePresetRecord(preset);
  }, []);

  const removePreset = useCallback(async (id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
    await deletePresetRecord(id);
  }, []);

  const saveActiveGame = useCallback((game: ActiveGame) => {
    setActiveGames((prev) => {
      const next = upsertActiveGame(prev, game);
      writeActiveGames(next);
      return next;
    });
  }, []);

  const removeActiveGame = useCallback((id: string) => {
    const arena = getArenaMatchState();
    if (arena.matchId === id && (arena.status === 'playing' || arena.status === 'paused')) {
      cancelArenaMatch();
      return;
    }
    setActiveGames((prev) => {
      if (!prev.some((g) => g.id === id)) return prev;
      const next = removeActiveGameFromList(prev, id);
      writeActiveGames(next);
      return next;
    });
  }, []);

  const recordHistoryGame = useCallback((game: HistoryGame) => {
    setHistoryGames((prev) => {
      const next = upsertHistoryGame(prev, game);
      writeGameHistory(next);
      return next;
    });
  }, []);

  const removeHistoryGame = useCallback((id: string) => {
    setHistoryGames((prev) => {
      if (!prev.some((g) => g.id === id)) return prev;
      const next = removeHistoryGameFromList(prev, id);
      writeGameHistory(next);
      return next;
    });
  }, []);

  // The AI vs AI runner lives here, so a match keeps playing on other pages.
  // Finished matches are added to History from the runner callback.
  useEffect(() => {
    if (!ready) return;
    configureArenaMatch({
      getAccounts: () => accountsRef.current,
      getSoundEnabled: () => settingsRef.current.sound,
      onFinished: (game) => {
        recordHistoryGame(game);
        if (!isArenaMatchViewed()) {
          pushToast(`${game.title}: ${game.botName}. Saved to History.`, 'info');
        }
      },
    });
  }, [ready, recordHistoryGame, pushToast]);

  const saveRepertoire = useCallback((entry: RepertoireEntry) => {
    setRepertoire((prev) => {
      const next = upsertRepertoire(prev, entry);
      writeRepertoire(next);
      return next;
    });
  }, []);

  const updateRepertoire = useCallback(
    (id: string, patch: Partial<Pick<RepertoireEntry, 'name' | 'bookmarked' | 'category' | 'labels'>>) => {
      setRepertoire((prev) => {
        if (!prev.some((e) => e.id === id)) return prev;
        const now = Date.now();
        const next = prev.map((e) =>
          e.id === id
            ? {
                ...e,
                ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 80) || e.name } : {}),
                ...(patch.bookmarked !== undefined ? { bookmarked: patch.bookmarked } : {}),
                ...(patch.category !== undefined ? { category: normalizeRepertoireCategory(patch.category) } : {}),
                ...(patch.labels !== undefined ? { labels: parseRepertoireLabels(patch.labels) } : {}),
                updatedAt: now,
              }
            : e,
        );
        writeRepertoire(next);
        return next;
      });
    },
    [],
  );

  const removeRepertoire = useCallback((id: string) => {
    setRepertoire((prev) => {
      if (!prev.some((e) => e.id === id)) return prev;
      const next = removeRepertoireFromList(prev, id);
      writeRepertoire(next);
      return next;
    });
  }, []);

  const clearAllData = useCallback(async () => {
    cancelArenaMatch();
    generationRef.current++;
    jobsRef.current = [];
    runningRef.current = false;
    pauseRequestedRef.current = false;
    countersRef.current = { done: 0, total: 0, errors: 0 };
    setAnalysis({ ...INITIAL_ANALYSIS, depth: DEFAULT_SETTINGS.analysisDepth });
    accountsRef.current = [];
    settingsRef.current = DEFAULT_SETTINGS;
    depthRef.current = DEFAULT_SETTINGS.analysisDepth;
    setAccounts([]);
    setBots([]);
    setPresets([]);
    setSettings(DEFAULT_SETTINGS);
    setActiveGames([]);
    writeActiveGames([]);
    setHistoryGames([]);
    writeGameHistory([]);
    setRepertoire([]);
    writeRepertoire([]);
    await clearAllRecords();
    await saveSettings(DEFAULT_SETTINGS);
  }, []);

  const defaultBlend = useCallback(() => defaultBlendConfig(), []);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      persistence,
      accounts,
      bots,
      presets,
      settings,
      analysis,
      activeGames: shownActiveGames,
      historyGames,
      repertoire,
      toasts,
      importAccounts,
      removeAccount,
      updateSettings,
      addBot,
      removeBot,
      addPreset,
      removePreset,
      startAnalysis,
      pauseAnalysis,
      resumeAnalysis,
      cancelAnalysis,
      clearAllData,
      saveActiveGame,
      removeActiveGame,
      recordHistoryGame,
      removeHistoryGame,
      saveRepertoire,
      updateRepertoire,
      removeRepertoire,
      pushToast,
      dismissToast,
      defaultBlend,
    }),
    [
      ready,
      persistence,
      accounts,
      bots,
      presets,
      settings,
      analysis,
      shownActiveGames,
      historyGames,
      repertoire,
      toasts,
      importAccounts,
      removeAccount,
      updateSettings,
      addBot,
      removeBot,
      addPreset,
      removePreset,
      startAnalysis,
      pauseAnalysis,
      resumeAnalysis,
      cancelAnalysis,
      clearAllData,
      saveActiveGame,
      removeActiveGame,
      recordHistoryGame,
      removeHistoryGame,
      saveRepertoire,
      updateRepertoire,
      removeRepertoire,
      pushToast,
      dismissToast,
      defaultBlend,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function useAccount(accountId: string | null | undefined): PlayerAccount | undefined {
  const { accounts } = useApp();
  return useMemo(() => accounts.find((a) => a.id === accountId), [accounts, accountId]);
}

export type { BlendConfig };
