import type { BlendConfig } from '../types';

/** A mix is edited as one ordered list whose whole-number shares add up to 100. */
export interface MixEntry {
  kind: 'account' | 'legend';
  id: string;
  percent: number;
}

export const MAX_MIX = 6;
export const MIN_SHARE = 1;

/** Scale to whole numbers that add up to 100, keeping everyone at 1 or more. */
export function normalizeShares(entries: MixEntry[]): MixEntry[] {
  if (!entries.length) return [];
  const total = entries.reduce((sum, e) => sum + Math.max(0, e.percent), 0);
  const exact = entries.map((e) => (total > 0 ? (Math.max(0, e.percent) / total) * 100 : 100 / entries.length));
  const whole = exact.map((v) => Math.max(MIN_SHARE, Math.floor(v)));
  const order = exact.map((v, i) => ({ i, rest: v - Math.floor(v) })).sort((a, b) => b.rest - a.rest);
  let left = 100 - whole.reduce((a, b) => a + b, 0);
  const extra = whole.map(() => 0);
  for (let n = 0; left > 0; n++, left--) extra[order[n % order.length].i]++;
  const largest = whole.indexOf(Math.max(...whole));
  return entries.map((e, i) => ({ ...e, percent: whole[i] + extra[i] + (i === largest && left < 0 ? left : 0) }));
}

export function readMix(config: BlendConfig): MixEntry[] {
  return normalizeShares([
    ...config.accounts.map((a) => ({ kind: 'account' as const, id: a.accountId, percent: a.percent })),
    ...(config.legends ?? []).map((l) => ({ kind: 'legend' as const, id: l.legendId, percent: l.percent })),
  ].slice(0, MAX_MIX));
}

export function writeMix(config: BlendConfig, entries: MixEntry[]): BlendConfig {
  return {
    ...config,
    accounts: entries.filter((e) => e.kind === 'account').map((e) => ({ accountId: e.id, percent: e.percent })),
    legends: entries.filter((e) => e.kind === 'legend').map((e) => ({ legendId: e.id, percent: e.percent })),
  };
}

/** The newcomer gets an equal share; the others keep their proportions. */
export function addToMix(entries: MixEntry[], kind: MixEntry['kind'], id: string): MixEntry[] {
  if (entries.length >= MAX_MIX || entries.some((e) => e.kind === kind && e.id === id)) return entries;
  const total = entries.reduce((sum, e) => sum + e.percent, 0) || 100;
  return normalizeShares([...entries, { kind, id, percent: entries.length ? total / entries.length : 100 }]);
}

export function removeFromMix(entries: MixEntry[], kind: MixEntry['kind'], id: string): MixEntry[] {
  return normalizeShares(entries.filter((e) => e.kind !== kind || e.id !== id));
}

/** Move the seam after `index`: one neighbour gains what the other loses. */
export function moveSeam(entries: MixEntry[], index: number, delta: number): MixEntry[] {
  const left = entries[index];
  const right = entries[index + 1];
  if (!left || !right) return entries;
  const change = Math.max(MIN_SHARE - left.percent, Math.min(right.percent - MIN_SHARE, Math.round(delta)));
  if (!change) return entries;
  return entries.map((e, i) => (i === index ? { ...e, percent: e.percent + change } : i === index + 1 ? { ...e, percent: e.percent - change } : e));
}

export function evenShares(entries: MixEntry[]): MixEntry[] {
  return normalizeShares(entries.map((e) => ({ ...e, percent: 1 })));
}
