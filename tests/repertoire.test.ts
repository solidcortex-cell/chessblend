import { describe, expect, it } from 'vitest';
import {
  buildRepertoireEntry,
  formatRepertoireLabels,
  MAX_REPERTOIRE,
  parseRepertoireLabels,
  removeRepertoireFromList,
  sanitizeRepertoireEntry,
  sortRepertoire,
  upsertRepertoire,
  type RepertoireEntry,
} from '../src/lib/repertoire';
import { START_FEN } from '../src/lib/chess';

function makeEntry(id: string, overrides: Partial<RepertoireEntry> = {}): RepertoireEntry {
  return {
    id,
    name: `Position ${id}`,
    fen: START_FEN,
    baseFen: START_FEN,
    historyUcis: [],
    opening: null,
    eco: null,
    bookmarked: false,
    kind: 'opening',
    category: 'General',
    labels: [],
    sequenceUcis: [],
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('repertoire list', () => {
  it('builds an entry with a name, line, opening and bookmark flag', () => {
    const entry = buildRepertoireEntry({
      name: '  Italian main line  ',
      fen: 'fen-after-e4',
      baseFen: START_FEN,
      historyUcis: ['e2e4'],
      opening: 'Italian Game',
      eco: 'C50',
      bookmarked: true,
      now: 5000,
    });
    expect(entry.name).toBe('Italian main line');
    expect(entry.fen).toBe('fen-after-e4');
    expect(entry.historyUcis).toEqual(['e2e4']);
    expect(entry.opening).toBe('Italian Game');
    expect(entry.eco).toBe('C50');
    expect(entry.bookmarked).toBe(true);
    expect(entry.kind).toBe('opening');
    expect(entry.category).toBe('Openings');
    expect(entry.labels).toEqual([]);
    expect(entry.sequenceUcis).toEqual([]);
    expect(entry.createdAt).toBe(5000);
    expect(entry.updatedAt).toBe(5000);
    expect(entry.id).toMatch(/^rep-/);
  });

  it('keeps tactic sequences with categories and labels', () => {
    const entry = buildRepertoireEntry({
      name: 'Qxf7 mate line',
      fen: 'fen-after-e4',
      opening: 'Italian Game',
      kind: 'tactic',
      category: ' Mate ', 
      labels: ' fork, mating attack, Fork , , king safety',
      sequenceUcis: ['h5f7', 'e8f7'],
      bookmarked: true,
      now: 7000,
    });
    expect(entry.kind).toBe('tactic');
    expect(entry.category).toBe('Mate');
    expect(entry.labels).toEqual(['fork', 'mating attack', 'king safety']);
    expect(entry.sequenceUcis).toEqual(['h5f7', 'e8f7']);
    expect(parseRepertoireLabels('a, A, b')).toEqual(['a', 'b']);
    expect(formatRepertoireLabels(entry.labels)).toBe('fork, mating attack, king safety');

    const restored = sanitizeRepertoireEntry(JSON.parse(JSON.stringify(entry)));
    expect(restored?.kind).toBe('tactic');
    expect(restored?.category).toBe('Mate');
    expect(restored?.labels).toEqual(['fork', 'mating attack', 'king safety']);
    expect(restored?.sequenceUcis).toEqual(['h5f7', 'e8f7']);
    // Old entries without the new fields stay usable as opening bookmarks.
    const old = sanitizeRepertoireEntry({ id: 'old', name: 'Old', fen: 'f', baseFen: 'b' });
    expect(old?.kind).toBe('opening');
    expect(old?.category).toBe('General');
    expect(old?.labels).toEqual([]);
    expect(old?.sequenceUcis).toEqual([]);
  });

  it('puts a new entry first and keeps createdAt when an existing entry is updated', () => {
    const a = makeEntry('a', { updatedAt: 1000 });
    const b = makeEntry('b', { createdAt: 2000, updatedAt: 2000 });
    let list = upsertRepertoire([a], b);
    expect(list.map((e) => e.id)).toEqual(['b', 'a']);
    list = upsertRepertoire(list, { ...a, name: 'Renamed', bookmarked: true, updatedAt: 3000 });
    expect(list).toHaveLength(2);
    expect(list.find((e) => e.id === 'a')?.name).toBe('Renamed');
    expect(list.find((e) => e.id === 'a')?.bookmarked).toBe(true);
    expect(list.find((e) => e.id === 'a')?.createdAt).toBe(1000);
  });

  it('caps the list at the maximum size', () => {
    let list: RepertoireEntry[] = [];
    for (let i = 0; i < MAX_REPERTOIRE + 5; i++) list = upsertRepertoire(list, makeEntry(`e${i}`));
    expect(list).toHaveLength(MAX_REPERTOIRE);
    expect(list[0].id).toBe(`e${MAX_REPERTOIRE + 4}`);
  });

  it('removes one entry and leaves the rest', () => {
    const list = [makeEntry('a'), makeEntry('b')];
    expect(removeRepertoireFromList(list, 'a').map((e) => e.id)).toEqual(['b']);
    expect(removeRepertoireFromList(list, 'missing')).toHaveLength(2);
  });

  it('sorts by newest, oldest, name and bookmarked first without changing the source list', () => {
    const list = [
      makeEntry('a', { name: 'Zeta', createdAt: 1000, updatedAt: 5000 }),
      makeEntry('b', { name: 'alpha', createdAt: 2000, updatedAt: 3000, bookmarked: true }),
      makeEntry('c', { name: 'Beta', createdAt: 3000, updatedAt: 4000 }),
      makeEntry('d', { name: 'Gamma', createdAt: 4000, updatedAt: 1000, bookmarked: true }),
    ];
    expect(sortRepertoire(list, 'recent').map((e) => e.id)).toEqual(['a', 'c', 'b', 'd']);
    expect(sortRepertoire(list, 'oldest').map((e) => e.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(sortRepertoire(list, 'name').map((e) => e.id)).toEqual(['b', 'c', 'd', 'a']);
    expect(sortRepertoire(list, 'bookmarked').map((e) => e.id)).toEqual(['b', 'd', 'a', 'c']);
    expect(list.map((e) => e.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('rebuilds a valid saved record and rejects broken data', () => {
    const entry = makeEntry('keep', { name: '  My line ', bookmarked: true, opening: 'Sicilian', eco: 'B20', historyUcis: ['e2e4', 'c7c5'] });
    const restored = sanitizeRepertoireEntry(JSON.parse(JSON.stringify(entry)));
    expect(restored).not.toBeNull();
    expect(restored).toEqual({ ...entry, name: 'My line' });

    expect(sanitizeRepertoireEntry(null)).toBeNull();
    expect(sanitizeRepertoireEntry({ ...entry, id: '' })).toBeNull();
    expect(sanitizeRepertoireEntry({ ...entry, name: '   ' })).toBeNull();
    expect(sanitizeRepertoireEntry({ ...entry, fen: '' })).toBeNull();
    expect(sanitizeRepertoireEntry({ ...entry, bookmarked: 'yes' })?.bookmarked).toBe(false);
    expect(sanitizeRepertoireEntry({ ...entry, historyUcis: ['e2e4', 4] })?.historyUcis).toEqual(['e2e4']);
  });
});
