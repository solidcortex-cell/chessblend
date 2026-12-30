import { ImportError } from '../../lib/importers';
import type { TimeClass } from '../../types';

export type ImportTab = 'chesscom' | 'lichess' | 'pgn';

export const TC_LABEL: Record<TimeClass, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Correspondence',
  other: 'Other / unknown',
};

export const TC_COLOR: Record<TimeClass, string> = {
  bullet: '#f7d36b',
  blitz: '#8be36b',
  rapid: '#6fc7f7',
  classical: '#b99bf7',
  correspondence: '#f09b74',
  other: '#8b9a93',
};

export interface Feedback {
  tone: 'success' | 'warn' | 'error';
  title: string;
  lines: string[];
}

export function errorMessage(err: unknown): string {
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
