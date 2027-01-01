import {
  DEFAULT_SETTINGS,
  type AccountMeta,
  type AppSettings,
  type PlayerAccount,
  type SavedBot,
  type ScoutPreset,
  type StoredGame,
} from '../types';

const DB_NAME = 'chessblend-db';
const DB_VERSION = 1;
const STORES = ['accounts', 'games', 'bots', 'presets', 'kv'] as const;
type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;
let memoryMode = false;
const memory: Record<StoreName, Map<string, any>> = {
  accounts: new Map(),
  games: new Map(),
  bots: new Map(),
  presets: new Map(),
  kv: new Map(),
};

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('accounts')) db.createObjectStore('accounts', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('games')) {
        const store = db.createObjectStore('games', { keyPath: 'recordId' });
        store.createIndex('accountId', 'accountId', { unique: false });
      }
      if (!db.objectStoreNames.contains('bots')) db.createObjectStore('bots', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('presets')) db.createObjectStore('presets', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'));
  });
  dbPromise = promise;
  promise.catch(() => {
    memoryMode = true;
    dbPromise = null;
  });
  return promise;
}

function reqAsPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

async function runTx<T>(stores: StoreName[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => Promise<T> | T): Promise<T> {
  if (memoryMode) throw new Error('memory-mode');
  const db = await openDb();
  const tx = db.transaction(stores, mode);
  const result = await fn(tx);
  await txDone(tx);
  return result;
}

function metaOf(account: PlayerAccount): AccountMeta {
  const { games: _games, ...meta } = account;
  return meta;
}

function sortGames(games: StoredGame[]): StoredGame[] {
  return games.sort((a, b) => (b.date || 0) - (a.date || 0));
}

/** Keep only known settings fields, so old stored difficulty values are dropped. */
function cleanSettings(raw: unknown): AppSettings {
  const r = raw && typeof raw === 'object' ? (raw as Partial<AppSettings>) : {};
  return {
    sound: typeof r.sound === 'boolean' ? r.sound : DEFAULT_SETTINGS.sound,
    animations: typeof r.animations === 'boolean' ? r.animations : DEFAULT_SETTINGS.animations,
    coordinates: typeof r.coordinates === 'boolean' ? r.coordinates : DEFAULT_SETTINGS.coordinates,
    evalSymbols: typeof r.evalSymbols === 'boolean' ? r.evalSymbols : DEFAULT_SETTINGS.evalSymbols,
    accuracyMeters: typeof r.accuracyMeters === 'boolean' ? r.accuracyMeters : DEFAULT_SETTINGS.accuracyMeters,
    positionFactors: typeof r.positionFactors === 'boolean' ? r.positionFactors : DEFAULT_SETTINGS.positionFactors,
    surfaceIdea: typeof r.surfaceIdea === 'boolean' ? r.surfaceIdea : DEFAULT_SETTINGS.surfaceIdea,
    deeperIdea: typeof r.deeperIdea === 'boolean' ? r.deeperIdea : DEFAULT_SETTINGS.deeperIdea,
    tacticsIdea: typeof r.tacticsIdea === 'boolean' ? r.tacticsIdea : DEFAULT_SETTINGS.tacticsIdea,
    threatsIdea: typeof r.threatsIdea === 'boolean' ? r.threatsIdea : DEFAULT_SETTINGS.threatsIdea,
    autoAnalyze: typeof r.autoAnalyze === 'boolean' ? r.autoAnalyze : DEFAULT_SETTINGS.autoAnalyze,
    analysisDepth: r.analysisDepth === 10 || r.analysisDepth === 12 ? r.analysisDepth : 8,
    botThink: r.botThink === 'quick' ? 'quick' : 'realistic',
  };
}

export interface LoadedData {
  accounts: PlayerAccount[];
  bots: SavedBot[];
  presets: ScoutPreset[];
  settings: AppSettings;
  persistence: 'indexeddb' | 'memory';
}

export async function loadAllData(): Promise<LoadedData> {
  try {
    await openDb();
    const data = await runTx<Omit<LoadedData, 'persistence'>>(['accounts', 'games', 'bots', 'presets', 'kv'], 'readonly', async (tx) => {
      const accountsReq = reqAsPromise(tx.objectStore('accounts').getAll() as IDBRequest<AccountMeta[]>);
      const gamesReq = reqAsPromise(tx.objectStore('games').getAll() as IDBRequest<StoredGame[]>);
      const botsReq = reqAsPromise(tx.objectStore('bots').getAll() as IDBRequest<SavedBot[]>);
      const presetsReq = reqAsPromise(tx.objectStore('presets').getAll() as IDBRequest<ScoutPreset[]>);
      const kvReq = reqAsPromise(tx.objectStore('kv').get('settings') as IDBRequest<{ key: string; value: AppSettings } | undefined>);
      const [metas, games, bots, presets, kv] = await Promise.all([accountsReq, gamesReq, botsReq, presetsReq, kvReq]);
      const byAccount = new Map<string, StoredGame[]>();
      for (const game of games) {
        if (!byAccount.has(game.accountId)) byAccount.set(game.accountId, []);
        byAccount.get(game.accountId)!.push(game);
      }
      const accounts: PlayerAccount[] = metas.map((meta) => ({ ...meta, games: sortGames(byAccount.get(meta.id) ?? []) }));
      accounts.sort((a, b) => b.updatedAt - a.updatedAt);
      return {
        accounts,
        bots: bots.sort((a, b) => b.createdAt - a.createdAt),
        presets: presets.sort((a, b) => b.createdAt - a.createdAt),
        settings: cleanSettings(kv?.value),
      };
    });
    return { ...data, persistence: 'indexeddb' };
  } catch {
    memoryMode = true;
    const metas = [...memory.accounts.values()] as AccountMeta[];
    const games = [...memory.games.values()] as StoredGame[];
    const byAccount = new Map<string, StoredGame[]>();
    for (const game of games) {
      if (!byAccount.has(game.accountId)) byAccount.set(game.accountId, []);
      byAccount.get(game.accountId)!.push(game);
    }
    return {
      accounts: metas.map((meta) => ({ ...meta, games: sortGames(byAccount.get(meta.id) ?? []) })),
      bots: [...memory.bots.values()] as SavedBot[],
      presets: [...memory.presets.values()] as ScoutPreset[],
      settings: cleanSettings((memory.kv.get('settings') as { value: AppSettings } | undefined)?.value),
      persistence: 'memory',
    };
  }
}

export async function saveAccountWithGames(account: PlayerAccount): Promise<void> {
  if (memoryMode) {
    memory.accounts.set(account.id, metaOf(account));
    for (const g of account.games) memory.games.set(g.recordId, g);
    return;
  }
  try {
    await runTx(['accounts', 'games'], 'readwrite', (tx) => {
      tx.objectStore('accounts').put(metaOf(account));
      const gameStore = tx.objectStore('games');
      for (const g of account.games) gameStore.put(g);
    });
  } catch {
    memoryMode = true;
    memory.accounts.set(account.id, metaOf(account));
    for (const g of account.games) memory.games.set(g.recordId, g);
  }
}

export async function saveAccountMeta(account: PlayerAccount): Promise<void> {
  if (memoryMode) {
    memory.accounts.set(account.id, metaOf(account));
    return;
  }
  try {
    await runTx(['accounts'], 'readwrite', (tx) => {
      tx.objectStore('accounts').put(metaOf(account));
    });
  } catch {
    memoryMode = true;
    memory.accounts.set(account.id, metaOf(account));
  }
}

export async function saveGameRecord(game: StoredGame): Promise<void> {
  if (memoryMode) {
    memory.games.set(game.recordId, game);
    return;
  }
  try {
    await runTx(['games'], 'readwrite', (tx) => {
      tx.objectStore('games').put(game);
    });
  } catch {
    memory.games.set(game.recordId, game);
  }
}

export async function deleteAccountRecord(accountId: string): Promise<void> {
  if (memoryMode) {
    memory.accounts.delete(accountId);
    for (const [key, game] of memory.games) {
      if ((game as StoredGame).accountId === accountId) memory.games.delete(key);
    }
    return;
  }
  try {
    await runTx(['accounts', 'games'], 'readwrite', (tx) => {
      tx.objectStore('accounts').delete(accountId);
      const index = tx.objectStore('games').index('accountId');
      const cursorReq = index.openKeyCursor(IDBKeyRange.only(accountId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          tx.objectStore('games').delete(cursor.primaryKey);
          cursor.continue();
        }
      };
    });
  } catch {
    memoryMode = true;
    memory.accounts.delete(accountId);
    for (const [key, game] of memory.games) {
      if ((game as StoredGame).accountId === accountId) memory.games.delete(key);
    }
  }
}

export async function saveBotRecord(bot: SavedBot): Promise<void> {
  if (memoryMode) return void memory.bots.set(bot.id, bot);
  try {
    await runTx(['bots'], 'readwrite', (tx) => {
      tx.objectStore('bots').put(bot);
    });
  } catch {
    memoryMode = true;
    memory.bots.set(bot.id, bot);
  }
}

export async function deleteBotRecord(id: string): Promise<void> {
  if (memoryMode) return void memory.bots.delete(id);
  try {
    await runTx(['bots'], 'readwrite', (tx) => {
      tx.objectStore('bots').delete(id);
    });
  } catch {
    memoryMode = true;
    memory.bots.delete(id);
  }
}

export async function savePresetRecord(preset: ScoutPreset): Promise<void> {
  if (memoryMode) return void memory.presets.set(preset.id, preset);
  try {
    await runTx(['presets'], 'readwrite', (tx) => {
      tx.objectStore('presets').put(preset);
    });
  } catch {
    memoryMode = true;
    memory.presets.set(preset.id, preset);
  }
}

export async function deletePresetRecord(id: string): Promise<void> {
  if (memoryMode) return void memory.presets.delete(id);
  try {
    await runTx(['presets'], 'readwrite', (tx) => {
      tx.objectStore('presets').delete(id);
    });
  } catch {
    memoryMode = true;
    memory.presets.delete(id);
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (memoryMode) return void memory.kv.set('settings', { key: 'settings', value: settings });
  try {
    await runTx(['kv'], 'readwrite', (tx) => {
      tx.objectStore('kv').put({ key: 'settings', value: settings });
    });
  } catch {
    memoryMode = true;
    memory.kv.set('settings', { key: 'settings', value: settings });
  }
}

const CHESSCOM_CACHE_PREFIX = 'chesscom-month:';
const chessComCacheMemory = new Map<string, string>();

/** Read a finished Chess.com archive month from the local cache. */
export async function readChessComMonthCache(url: string): Promise<string | null> {
  if (memoryMode || typeof indexedDB === 'undefined') return chessComCacheMemory.get(url) ?? null;
  try {
    const value = await runTx(['kv'], 'readonly', async (tx) => {
      const entry = await reqAsPromise(tx.objectStore('kv').get(`${CHESSCOM_CACHE_PREFIX}${url}`) as IDBRequest<{ key: string; value: unknown } | undefined>);
      return typeof entry?.value === 'string' ? entry.value : null;
    });
    return value;
  } catch {
    return chessComCacheMemory.get(url) ?? null;
  }
}

/** Save a completed Chess.com archive month. Cache failures never break an import. */
export async function writeChessComMonthCache(url: string, text: string): Promise<void> {
  if (memoryMode || typeof indexedDB === 'undefined') {
    chessComCacheMemory.set(url, text);
    return;
  }
  try {
    await runTx(['kv'], 'readwrite', (tx) => {
      tx.objectStore('kv').put({ key: `${CHESSCOM_CACHE_PREFIX}${url}`, value: text });
    });
  } catch {
    chessComCacheMemory.set(url, text);
  }
}

export async function clearAllRecords(): Promise<void> {
  chessComCacheMemory.clear();
  if (memoryMode) {
    for (const store of STORES) memory[store].clear();
    return;
  }
  try {
    await runTx([...STORES], 'readwrite', (tx) => {
      for (const store of STORES) tx.objectStore(store).clear();
    });
  } catch {
    memoryMode = true;
    for (const store of STORES) memory[store].clear();
  }
}

export function isMemoryMode(): boolean {
  return memoryMode;
}
