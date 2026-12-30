import { useCallback, useMemo, useRef, useState } from 'react';
import { ImportError, importChessCom, importLichess, importPgn, type ImportOutcome, type ImportProgress, type PgnPerspective } from '../lib/importers';
import { errorText, isAbort, plural } from '../lib/labels';
import type { PlayerAccount } from '../types';
import type { Toast } from './useToasts';

export type Site = 'chesscom' | 'lichess';

interface ImportState {
  busy: boolean;
  progress: ImportProgress | null;
  error: string | null;
  done: { text: string; notes: string[]; accountId: string | null } | null;
}

const IDLE: ImportState = { busy: false, progress: null, error: null, done: null };

const onPlayersPage = () => window.location.hash === '#/players';

function readableError(err: unknown): string {
  if (err instanceof ImportError) return err.message;
  const text = errorText(err, 'The import stopped before it finished. Try again.');
  return /Failed to fetch|NetworkError|Load failed/i.test(text) ? 'Could not reach the site. Check your connection and try again.' : text;
}

interface Options {
  importAccounts: (accounts: PlayerAccount[]) => Promise<{ added: number; duplicates: number }>;
  pushToast: (message: string, tone?: Toast['tone']) => void;
}

/** One import at a time. It lives with the app, so it carries on while the player looks at other screens. */
export function useImportJob({ importAccounts, pushToast }: Options) {
  const [state, setState] = useState<ImportState>(IDLE);
  const running = useRef<AbortController | null>(null);

  const run = useCallback(async (fetchGames: (signal: AbortSignal, onProgress: (p: ImportProgress) => void) => Promise<ImportOutcome>) => {
    if (running.current) return false;
    const controller = new AbortController();
    running.current = controller;
    setState({ ...IDLE, busy: true });
    try {
      const outcome = await fetchGames(controller.signal, (progress) => setState((prev) => ({ ...prev, progress })));
      const { added, duplicates } = await importAccounts(outcome.accounts);
      const names = outcome.accounts.map((a) => a.displayName);
      const who = names.length <= 2 ? names.join(' and ') : `${names.length} players`;
      const notes = [...outcome.warnings, ...(duplicates ? [`${plural(duplicates, 'game')} you already had`] : [])];
      const text = `Added ${plural(added, 'game')} for ${who}.`;
      if (!onPlayersPage()) pushToast(text, 'success');
      setState({ ...IDLE, done: { text, notes, accountId: outcome.accounts.length === 1 ? outcome.accounts[0].id : null } });
      return true;
    } catch (err) {
      const error = isAbort(err) ? null : readableError(err);
      if (error && !onPlayersPage()) pushToast(error, 'error');
      setState({ ...IDLE, error });
      return false;
    } finally {
      running.current = null;
    }
  }, [importAccounts, pushToast]);

  const fromSite = useCallback((site: Site, username: string, maxGames: number) => {
    const load = site === 'chesscom' ? importChessCom : importLichess;
    return run((signal, onProgress) => load(username, { maxGames, signal, onProgress }));
  }, [run]);

  const fromPgn = useCallback((text: string, perspective: PgnPerspective) => run(async (_signal, onProgress) => {
    // Let the progress line paint before a large file blocks the page.
    await new Promise((resolve) => setTimeout(resolve, 30));
    return importPgn(text, perspective, onProgress);
  }), [run]);

  const cancel = useCallback(() => running.current?.abort(), []);
  const fail = useCallback((error: string) => setState({ ...IDLE, error }), []);
  return useMemo(() => ({ ...state, fromSite, fromPgn, cancel, fail }), [state, fromSite, fromPgn, cancel, fail]);
}
