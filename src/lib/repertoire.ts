export type RepertoireSort = 'recent' | 'oldest' | 'name' | 'bookmarked';

export type RepertoireKind = 'opening' | 'tactic';

/**
 * One saved analysis position or tactics sequence. `baseFen` +
 * `historyUcis` rebuild the move line that leads to the saved position, so
 * loading it restores the board and the move list. `sequenceUcis` holds the
 * tactics planner line that starts from that position.
 */
export interface RepertoireEntry {
  id: string;
  name: string;
  fen: string;
  baseFen: string;
  historyUcis: string[];
  opening: string | null;
  eco: string | null;
  bookmarked: boolean;
  kind: RepertoireKind;
  category: string;
  labels: string[];
  sequenceUcis: string[];
  createdAt: number;
  updatedAt: number;
}

export const REPERTOIRE_KEY = 'chessblend.repertoire';
export const MAX_REPERTOIRE = 200;
export const REPERTOIRE_CATEGORY_MAX = 40;
export const REPERTOIRE_LABEL_MAX = 40;
export const REPERTOIRE_MAX_LABELS = 8;

export interface NewRepertoireInput {
  name: string;
  fen: string;
  baseFen?: string;
  historyUcis?: string[];
  opening?: string | null;
  eco?: string | null;
  bookmarked?: boolean;
  kind?: RepertoireKind;
  category?: string;
  labels?: string[] | string;
  sequenceUcis?: string[];
  now?: number;
}

export function normalizeRepertoireCategory(value: string | null | undefined): string {
  return (value ?? '').trim().slice(0, REPERTOIRE_CATEGORY_MAX) || 'General';
}

/** Clean a comma-separated label list or an array of labels. */
export function parseRepertoireLabels(value: string | string[] | null | undefined): string[] {
  const raw = Array.isArray(value) ? value : (value ?? '').split(/[,\n]/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const label = item.trim().slice(0, REPERTOIRE_LABEL_MAX);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= REPERTOIRE_MAX_LABELS) break;
  }
  return out;
}

export function formatRepertoireLabels(labels: string[]): string {
  return labels.join(', ');
}

export function newRepertoireId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `rep-${crypto.randomUUID()}`;
    }
  } catch {
    /* fall back to a time-based id */
  }
  return `rep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Check one stored record and rebuild it. Returns null when it is not usable. */
export function sanitizeRepertoireEntry(raw: unknown): RepertoireEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return null;
  if (typeof r.name !== 'string' || !r.name.trim()) return null;
  if (typeof r.fen !== 'string' || !r.fen) return null;
  if (typeof r.baseFen !== 'string' || !r.baseFen) return null;
  const historyUcis = Array.isArray(r.historyUcis)
    ? r.historyUcis.filter((x): x is string => typeof x === 'string')
    : [];
  const sequenceUcis = Array.isArray(r.sequenceUcis)
    ? r.sequenceUcis.filter((x): x is string => typeof x === 'string')
    : [];
  const kind: RepertoireKind = r.kind === 'tactic' || (r.kind === undefined && sequenceUcis.length > 0) ? 'tactic' : 'opening';
  const labels = parseRepertoireLabels(Array.isArray(r.labels) ? r.labels : []);
  const now = Date.now();
  return {
    id: r.id,
    name: r.name.trim().slice(0, 80),
    fen: r.fen,
    baseFen: r.baseFen,
    historyUcis,
    opening: typeof r.opening === 'string' && r.opening ? r.opening : null,
    eco: typeof r.eco === 'string' && r.eco ? r.eco : null,
    bookmarked: r.bookmarked === true,
    kind,
    category: normalizeRepertoireCategory(typeof r.category === 'string' ? r.category : undefined),
    labels,
    sequenceUcis: kind === 'tactic' ? sequenceUcis : [],
    createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : now,
  };
}

/** Build a new repertoire entry from the position on the analysis board. */
export function buildRepertoireEntry(input: NewRepertoireInput): RepertoireEntry {
  const now = input.now ?? Date.now();
  const sequenceUcis = [...(input.sequenceUcis ?? [])];
  const kind: RepertoireKind = input.kind === 'tactic' || (input.kind === undefined && sequenceUcis.length > 0) ? 'tactic' : 'opening';
  const fallbackCategory = kind === 'tactic' ? 'Tactics' : input.opening ? 'Openings' : 'General';
  return {
    id: newRepertoireId(),
    name: input.name.trim().slice(0, 80) || 'Untitled position',
    fen: input.fen,
    baseFen: input.baseFen ?? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    historyUcis: [...(input.historyUcis ?? [])],
    opening: input.opening ?? null,
    eco: input.eco ?? null,
    bookmarked: input.bookmarked === true,
    kind,
    category: input.category?.trim() ? normalizeRepertoireCategory(input.category) : fallbackCategory,
    labels: parseRepertoireLabels(input.labels ?? []),
    sequenceUcis: kind === 'tactic' ? sequenceUcis : [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Replace an entry with the same id, or put a new entry first. */
export function upsertRepertoire(list: RepertoireEntry[], entry: RepertoireEntry): RepertoireEntry[] {
  const existing = list.find((e) => e.id === entry.id);
  if (existing) {
    return list.map((e) => (e.id === entry.id ? { ...entry, createdAt: existing.createdAt } : e)).slice(0, MAX_REPERTOIRE);
  }
  return [entry, ...list].slice(0, MAX_REPERTOIRE);
}

export function removeRepertoireFromList(list: RepertoireEntry[], id: string): RepertoireEntry[] {
  return list.filter((e) => e.id !== id);
}

/** Return a sorted copy of the list. The stored list order is not changed. */
export function sortRepertoire(list: RepertoireEntry[], sort: RepertoireSort): RepertoireEntry[] {
  const byRecent = (a: RepertoireEntry, b: RepertoireEntry) =>
    b.updatedAt - a.updatedAt || b.createdAt - a.createdAt || a.name.localeCompare(b.name);
  const byName = (a: RepertoireEntry, b: RepertoireEntry) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || byRecent(a, b);
  const copy = [...list];
  switch (sort) {
    case 'oldest':
      return copy.sort((a, b) => a.createdAt - b.createdAt || byName(a, b));
    case 'name':
      return copy.sort(byName);
    case 'bookmarked':
      return copy.sort((a, b) => Number(b.bookmarked) - Number(a.bookmarked) || byRecent(a, b));
    case 'recent':
    default:
      return copy.sort(byRecent);
  }
}

export function readRepertoire(): RepertoireEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(REPERTOIRE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const list: RepertoireEntry[] = [];
    for (const item of parsed) {
      const entry = sanitizeRepertoireEntry(item);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      list.push(entry);
    }
    return list.slice(0, MAX_REPERTOIRE);
  } catch {
    return [];
  }
}

export function writeRepertoire(list: RepertoireEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(REPERTOIRE_KEY, JSON.stringify(list.slice(0, MAX_REPERTOIRE)));
  } catch {
    /* ignore quota or privacy errors: the list stays in memory for this session */
  }
}
