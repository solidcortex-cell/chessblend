import { describe, expect, it } from 'vitest';
import { DEFAULT_TC_INFLUENCE } from '../src/types';
import { MAX_MIX, addToMix, evenShares, moveSeam, normalizeShares, readMix, removeFromMix, writeMix, type MixEntry } from '../src/lib/mix';

const legend = (id: string, percent: number): MixEntry => ({ kind: 'legend', id, percent });
const total = (entries: MixEntry[]) => entries.reduce((sum, e) => sum + e.percent, 0);

describe('mixing players', () => {
  it('always adds up to 100 in whole numbers of 1 or more', () => {
    for (const raw of [[1, 1, 1], [100, 100], [0, 0, 0, 0], [1000, 1, 1, 1, 1, 1], [33, 33, 33], [99.6, 0.2, 0.2]]) {
      const result = normalizeShares(raw.map((p, i) => legend(String(i), p)));
      expect(total(result)).toBe(100);
      expect(result.every((e) => Number.isInteger(e.percent) && e.percent >= 1)).toBe(true);
    }
    expect(normalizeShares([])).toEqual([]);
  });

  it('gives a newcomer an equal share', () => {
    const two = addToMix(addToMix([], 'legend', 'tal'), 'account', 'me');
    expect(two.map((e) => e.percent)).toEqual([50, 50]);
    expect(addToMix(two, 'legend', 'karpov').map((e) => e.percent).sort()).toEqual([33, 33, 34]);
  });

  it('ignores duplicates and stops at the limit', () => {
    const one = addToMix([], 'legend', 'tal');
    expect(addToMix(one, 'legend', 'tal')).toBe(one);
    const full = Array.from({ length: MAX_MIX }, (_, i) => String(i)).reduce((mix, id) => addToMix(mix, 'legend', id), [] as MixEntry[]);
    expect(addToMix(full, 'legend', 'extra')).toBe(full);
  });

  it('a seam moves share between its two neighbours only', () => {
    const mix = [legend('a', 40), legend('b', 40), legend('c', 20)];
    expect(moveSeam(mix, 0, 10).map((e) => e.percent)).toEqual([50, 30, 20]);
    expect(moveSeam(mix, 0, 500).map((e) => e.percent)).toEqual([79, 1, 20]);
    expect(moveSeam(mix, 1, -500).map((e) => e.percent)).toEqual([40, 1, 59]);
    expect(moveSeam(mix, 2, 5)).toBe(mix);
  });

  it('refills to 100 when someone leaves', () => {
    expect(removeFromMix([legend('a', 50), legend('b', 25), legend('c', 25)], 'legend', 'a').map((e) => e.percent)).toEqual([50, 50]);
    expect(evenShares([legend('a', 90), legend('b', 10)]).map((e) => e.percent)).toEqual([50, 50]);
  });

  it('survives a round trip through the stored format', () => {
    const config = { name: 'Club', accounts: [{ accountId: 'me', percent: 100 }], legends: [{ legendId: 'tal', percent: 50 }], tcInfluence: { ...DEFAULT_TC_INFLUENCE } };
    const saved = writeMix(config, readMix(config));
    expect(saved).toMatchObject({ name: 'Club', accounts: [{ accountId: 'me', percent: 67 }], legends: [{ legendId: 'tal', percent: 33 }] });
    expect(readMix(saved)).toEqual(readMix(config));
  });
});
