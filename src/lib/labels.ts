import type { Color, TimeClass } from '../types';

export const TIME_LABEL: Record<TimeClass, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Daily',
  other: 'Other',
};

export function colorName(color: Color): 'White' | 'Black' {
  return color === 'w' ? 'White' : 'Black';
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

export function timeAgo(timestamp: number, now = Date.now()): string {
  const minutes = Math.round(Math.max(0, now - timestamp) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${plural(hours, 'hour')} ago`;
  return `${plural(Math.round(hours / 24), 'day')} ago`;
}

export function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export function isAbort(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/** Drop sample-size notes such as "(n=75 positions)" from report text. The numbers are shown elsewhere. */
export function withoutSampleNotes(text: string): string {
  return text.replace(/\s*\([^()]*\bn\s*=[^()]*\)/g, '').replace(/\s+([.,;])/g, '$1');
}
