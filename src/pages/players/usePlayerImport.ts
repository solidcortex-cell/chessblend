import { useRef, useState } from 'react';
import {
  importChessCom,
  importLichess,
  importPgn,
  type ImportProgress,
  type PgnPerspective,
} from '../../lib/importers';
import { normalizeBlendConfig } from '../../lib/blend';
import type { Toast } from '../../state/AppContext';
import type { BlendConfig, PlayerAccount } from '../../types';
import { errorMessage, type Feedback, type ImportTab } from './playersUtils';

/** Import form state and actions for Chess.com, Lichess and PGN files. */
export function usePlayerImport(input: {
  accounts: PlayerAccount[];
  importAccounts: (incoming: PlayerAccount[]) => Promise<{ added: number; duplicates: number }[]>;
  pushToast: (message: string, tone?: Toast['tone']) => void;
  updateConfig: (updater: (prev: BlendConfig) => BlendConfig) => void;
}) {
  const { accounts, importAccounts, pushToast, updateConfig } = input;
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

  const abort = () => abortRef.current?.abort();

  return {
    tab,
    setTab,
    platform,
    setPlatform,
    username,
    setUsername,
    maxGames,
    setMaxGames,
    importing,
    progress,
    feedback,
    setFeedback,
    pgnText,
    setPgnText,
    pgnName,
    setPgnName,
    perspective,
    setPerspective,
    pgnInputRef,
    startImport,
    startPgnImport,
    handleFile,
    abort,
  };
}

export type PlayerImportController = ReturnType<typeof usePlayerImport>;
