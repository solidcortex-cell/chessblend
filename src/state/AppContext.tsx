import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type GameAnalysis,
  type PlayerAccount,
  type SavedBot,
  type ScoutPreset,
} from '../types';
import { mergeAccount, withAnalysis } from '../lib/accounts';
import type { Backup } from '../lib/backup';
import { readActiveGames, removeActiveGameFromList, upsertActiveGame, writeActiveGames, type ActiveGame } from '../lib/activeGames';
import { readGameHistory, removeHistoryGameFromList, upsertHistoryGame, writeGameHistory, type HistoryGame } from '../lib/gameHistory';
import { readRepertoire, removeRepertoireFromList, upsertRepertoire, writeRepertoire, type RepertoireEntry } from '../lib/repertoire';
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
import { useAnalysisQueue } from './useAnalysisQueue';
import { useImportJob } from './useImportJob';
import { useStoredList } from './useStoredList';
import { useToasts } from './useToasts';

const AUTO_ANALYSIS_DELAY_MS = 500;

function useAppState() {
  const [ready, setReady] = useState(false);
  const [persistence, setPersistence] = useState<'indexeddb' | 'memory'>('indexeddb');
  const [accounts, setAccounts] = useState<PlayerAccount[]>([]);
  const [bots, setBots] = useState<SavedBot[]>([]);
  const [presets, setPresets] = useState<ScoutPreset[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeGames, updateActiveGames] = useStoredList<ActiveGame>(readActiveGames, writeActiveGames);
  const [historyGames, updateHistory] = useStoredList<HistoryGame>(readGameHistory, writeGameHistory);
  const [repertoire, updateRepertoireList] = useStoredList<RepertoireEntry>(readRepertoire, writeRepertoire);
  const { toasts, pushToast, dismissToast } = useToasts();

  const accountsRef = useRef<PlayerAccount[]>([]);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);

  const replaceAccounts = useCallback((next: PlayerAccount[]) => {
    accountsRef.current = next;
    setAccounts(next);
  }, []);

  const storeAnalysis = useCallback((accountId: string, recordId: string, analysis: GameAnalysis) => {
    replaceAccounts(withAnalysis(accountsRef.current, accountId, recordId, analysis));
    const game = accountsRef.current.find((a) => a.id === accountId)?.games.find((g) => g.recordId === recordId);
    if (game) void saveGameRecord(game);
  }, [replaceAccounts]);

  const queue = useAnalysisQueue({ accountsRef, onResult: storeAnalysis, pushToast });
  const { startAnalysis, cancelAnalysis } = queue;

  useEffect(() => {
    let cancelled = false;
    void loadAllData().then((data) => {
      if (cancelled) return;
      replaceAccounts(data.accounts);
      setBots(data.bots);
      setPresets(data.presets);
      settingsRef.current = data.settings;
      setSettings(data.settings);
      setPersistence(data.persistence);
      setReady(true);
    });
    return () => { cancelled = true; };
  }, [replaceAccounts]);

  // Pick up unfinished background checks from the last visit.
  useEffect(() => {
    if (!ready || !settingsRef.current.autoAnalyze) return;
    const timer = window.setTimeout(() => startAnalysis(settingsRef.current.analysisDepth), AUTO_ANALYSIS_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [ready, startAnalysis]);

  const importAccounts = useCallback(async (incoming: PlayerAccount[]) => {
    let added = 0;
    let duplicates = 0;
    for (const item of incoming) {
      const existing = accountsRef.current.find((a) => a.id === item.id);
      const result = mergeAccount(existing, item);
      await saveAccountWithGames(result.account);
      const current = accountsRef.current;
      replaceAccounts(existing ? current.map((a) => (a.id === item.id ? result.account : a)) : [result.account, ...current]);
      added += result.added;
      duplicates += result.duplicates;
    }
    if (settingsRef.current.autoAnalyze) startAnalysis(settingsRef.current.analysisDepth);
    return { added, duplicates };
  }, [replaceAccounts, startAnalysis]);

  const importJob = useImportJob({ importAccounts, pushToast });

  const removeAccount = useCallback(async (accountId: string) => {
    replaceAccounts(accountsRef.current.filter((a) => a.id !== accountId));
    await deleteAccountRecord(accountId);
  }, [replaceAccounts]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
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

  const saveActiveGame = useCallback((game: ActiveGame) => updateActiveGames((prev) => upsertActiveGame(prev, game)), [updateActiveGames]);
  const removeActiveGame = useCallback((id: string) => updateActiveGames((prev) => (prev.some((g) => g.id === id) ? removeActiveGameFromList(prev, id) : prev)), [updateActiveGames]);
  const recordHistoryGame = useCallback((game: HistoryGame) => updateHistory((prev) => upsertHistoryGame(prev, game)), [updateHistory]);
  const removeHistoryGame = useCallback((id: string) => updateHistory((prev) => (prev.some((g) => g.id === id) ? removeHistoryGameFromList(prev, id) : prev)), [updateHistory]);
  const savePosition = useCallback((entry: RepertoireEntry) => updateRepertoireList((prev) => upsertRepertoire(prev, entry)), [updateRepertoireList]);
  const removePosition = useCallback((id: string) => updateRepertoireList((prev) => removeRepertoireFromList(prev, id)), [updateRepertoireList]);
  const updatePosition = useCallback((id: string, patch: Partial<Pick<RepertoireEntry, 'name' | 'bookmarked'>>) => {
    updateRepertoireList((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch, name: (patch.name ?? e.name).trim().slice(0, 80) || e.name, updatedAt: Date.now() } : e)));
  }, [updateRepertoireList]);

  /** Bring back everything in a backup. Games and positions already here are kept as they are. */
  const restoreBackup = useCallback(async (backup: Backup) => {
    const addMissing = <T extends { id: string }>(saved: T[]) => (prev: T[]) => [...prev, ...saved.filter((item) => !prev.some((p) => p.id === item.id))];
    const { added } = await importAccounts(backup.accounts);
    await Promise.all([...backup.bots.map(addBot), ...backup.presets.map(addPreset)]);
    updateActiveGames(addMissing(backup.activeGames));
    updateHistory(addMissing(backup.historyGames));
    updateRepertoireList(addMissing(backup.repertoire));
    if (backup.settings) updateSettings(backup.settings);
    return added;
  }, [importAccounts, addBot, addPreset, updateActiveGames, updateHistory, updateRepertoireList, updateSettings]);

  const clearAllData = useCallback(async () => {
    cancelAnalysis();
    replaceAccounts([]);
    setBots([]);
    setPresets([]);
    updateActiveGames(() => []);
    updateHistory(() => []);
    updateRepertoireList(() => []);
    await clearAllRecords();
    updateSettings(DEFAULT_SETTINGS);
  }, [cancelAnalysis, replaceAccounts, updateActiveGames, updateHistory, updateRepertoireList, updateSettings]);

  return {
    ready, persistence, accounts, bots, presets, settings, activeGames, historyGames, repertoire, toasts, ...queue,
    importAccounts, importJob, removeAccount, updateSettings, addBot, removeBot, addPreset, removePreset,
    saveActiveGame, removeActiveGame, recordHistoryGame, removeHistoryGame,
    savePosition, updatePosition, removePosition, restoreBackup, clearAllData, pushToast, dismissToast,
  };
}

type AppState = ReturnType<typeof useAppState>;

const AppContext = createContext<AppState | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const state = useAppState();
  const value = useMemo(() => state, Object.values(state)); // eslint-disable-line react-hooks/exhaustive-deps
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppState {
  const state = useContext(AppContext);
  if (!state) throw new Error('useApp must be used inside AppProvider');
  return state;
}
