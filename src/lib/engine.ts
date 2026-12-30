import { START_FEN, clamp } from './chess';
import type { PositionEval } from './analysis';

/** Asset URLs can be overridden by the standalone single-file build. */
export function assetUrl(relative: string): string {
  const override = (globalThis as any).__CHESSBLEND_ASSETS__?.[relative];
  if (override) return override as string;
  if (typeof document !== 'undefined') return new URL(relative, document.baseURI).toString();
  return relative;
}

interface Waiter {
  predicate: (line: string) => boolean;
  errorPredicate?: (line: string) => boolean;
  resolve: (line: string) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  onLine?: (line: string) => void;
}

class UciWorkerBase {
  protected worker: Worker | null = null;
  protected waiters = new Set<Waiter>();
  protected listeners = new Set<(line: string) => void>();
  protected ready = false;
  protected statusListeners = new Set<(status: string, detail?: string) => void>();
  status: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  errorMessage = '';
  protected workerUrl: string;
  protected chain: Promise<void> = Promise.resolve();

  constructor(workerUrl: string) {
    this.workerUrl = workerUrl;
  }

  protected setStatus(status: UciWorkerBase['status'], detail = '') {
    this.status = status;
    this.errorMessage = status === 'error' ? detail : '';
    for (const fn of this.statusListeners) fn(status, detail);
  }

  onStatus(fn: (status: string, detail?: string) => void): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  protected enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task);
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  protected handleLine(line: string) {
    for (const waiter of [...this.waiters]) {
      try {
        waiter.onLine?.(line);
      } catch {
        /* listener errors are not protocol errors */
      }
      if (waiter.errorPredicate?.(line)) {
        this.clearWaiter(waiter);
        waiter.reject(new Error(line));
        continue;
      }
      if (waiter.predicate(line)) {
        this.clearWaiter(waiter);
        waiter.resolve(line);
      }
    }
    for (const listener of [...this.listeners]) listener(line);
  }

  private clearWaiter(waiter: Waiter) {
    clearTimeout(waiter.timer);
    this.waiters.delete(waiter);
  }

  protected waitFor(
    predicate: (line: string) => boolean,
    timeoutMs: number,
    options: { errorPredicate?: (line: string) => boolean; onLine?: (line: string) => void } = {},
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        predicate,
        errorPredicate: options.errorPredicate,
        onLine: options.onLine,
        resolve: (line) => {
          this.clearWaiter(waiter);
          resolve(line);
        },
        reject: (error) => {
          this.clearWaiter(waiter);
          reject(error);
        },
        timer: setTimeout(() => {
          this.clearWaiter(waiter);
          reject(new Error('Engine timed out.'));
        }, timeoutMs),
      };
      this.waiters.add(waiter);
    });
  }

  protected send(command: string) {
    if (!this.worker) throw new Error('Engine worker is not running.');
    this.worker.postMessage(command);
  }

  protected spawn(): Worker {
    this.worker = new Worker(this.workerUrl);
    this.worker.onmessage = (event: MessageEvent) => {
      const data = event.data;
      const line = typeof data === 'string' ? data : typeof data?.data === 'string' ? data.data : String(data ?? '');
      this.handleLine(line);
    };
    this.worker.onerror = (event: ErrorEvent) => {
      const message = event.message || 'Engine worker failed to load.';
      this.setStatus('error', message);
      for (const waiter of [...this.waiters]) waiter.reject(new Error(message));
    };
    return this.worker;
  }

  protected failAll(error: Error) {
    for (const waiter of [...this.waiters]) waiter.reject(error);
  }
}

export interface StockfishLine {
  multipv: number;
  depth: number;
  /** Centipawns from the side to move's point of view (mates converted near +/-10000). */
  cp: number;
  mate: number | null;
  pv: string[];
}

export interface StockfishResult {
  bestMove: string;
  lines: StockfishLine[];
}

function mateToCp(mate: number): number {
  if (mate > 0) return 10000 - Math.min(500, mate) * 10;
  if (mate < 0) return -10000 + Math.min(500, Math.abs(mate)) * 10;
  return -10000;
}

function parseInfoLine(line: string): StockfishLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const mpvMatch = / multipv (\d+)/.exec(line);
  const depthMatch = / depth (\d+)/.exec(line);
  const scoreMatch = / score (cp|mate) (-?\d+)/.exec(line);
  const pvIdx = line.indexOf(' pv ');
  if (!scoreMatch || pvIdx < 0) return null;
  const pv = line.slice(pvIdx + 4).trim().split(/\s+/).filter(Boolean);
  if (!pv.length) return null;
  const mate = scoreMatch[1] === 'mate' ? Number(scoreMatch[2]) : null;
  const cp = mate !== null ? mateToCp(mate) : Number(scoreMatch[2]);
  return {
    multipv: mpvMatch ? Number(mpvMatch[1]) : 1,
    depth: depthMatch ? Number(depthMatch[1]) : 0,
    cp,
    mate,
    pv,
  };
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Search cancelled.', 'AbortError');
}

export class StockfishClient extends UciWorkerBase {
  private cache = new Map<string, PositionEval>();

  constructor() {
    super(assetUrl('engine/stockfish-19-lite-single.js'));
  }

  private async ensureReady(): Promise<void> {
    if (this.ready && this.worker) return;
    if (!this.worker) {
      this.setStatus('loading');
      this.spawn();
    }
    try {
      const uciWaiter = this.waitFor((line) => line.trim() === 'uciok', 30000, {
        errorPredicate: (line) => line.startsWith('info string error'),
      });
      this.send('uci');
      await uciWaiter;
      const readyWaiter = this.waitFor((line) => line.trim() === 'readyok', 30000, {
        errorPredicate: (line) => line.startsWith('info string error'),
      });
      this.send('isready');
      await readyWaiter;
      this.ready = true;
      this.setStatus('ready');
    } catch (err) {
      this.ready = false;
      this.setStatus('error', (err as Error).message);
      try {
        this.worker?.terminate();
      } catch {
        /* ignore */
      }
      this.worker = null;
      throw err;
    }
  }

  private async runAnalyze(fen: string, depth: number, multipv: number, signal?: AbortSignal): Promise<StockfishResult> {
    throwIfAborted(signal);
    await this.ensureReady();
    throwIfAborted(signal);
    const lines = new Map<number, StockfishLine>();
    let latestDepth = 0;
    this.send(`setoption name MultiPV value ${multipv}`);
    this.send(`position fen ${fen}`);
    const bestLinePromise = this.waitFor((line) => line.startsWith('bestmove '), 90000, {
      errorPredicate: (line) => line.startsWith('info string error'),
      onLine: (line) => {
        const parsed = parseInfoLine(line);
        if (!parsed) return;
        if (parsed.depth < latestDepth && lines.size >= multipv) return;
        if (parsed.depth > latestDepth) latestDepth = parsed.depth;
        lines.set(parsed.multipv, parsed);
      },
    });
    this.send(`go depth ${depth}`);
    // "stop" makes the engine answer at once, so the queue moves on to the next search.
    const stop = () => this.worker?.postMessage('stop');
    signal?.addEventListener('abort', stop, { once: true });
    const bestLine = await bestLinePromise.finally(() => signal?.removeEventListener('abort', stop));
    throwIfAborted(signal);
    const bestMove = bestLine.split(/\s+/)[1] ?? '';
    const ordered = [...lines.values()].sort((a, b) => a.multipv - b.multipv);
    if (!ordered.length && bestMove && bestMove !== '(none)') {
      ordered.push({ multipv: 1, depth, cp: 0, mate: null, pv: [bestMove] });
    }
    return { bestMove, lines: ordered };
  }

  /** Search one position. Aborting drops a queued search or stops a running one. */
  analyze(fen: string, options: { depth?: number; multipv?: number; signal?: AbortSignal } = {}): Promise<StockfishResult> {
    const depth = options.depth ?? 10;
    const multipv = options.multipv ?? 1;
    return this.enqueue(() => this.runAnalyze(fen, depth, multipv, options.signal));
  }

  /** Position evaluation with a small in-memory cache (opening positions repeat a lot). */
  async evaluate(fen: string, depth: number, signal?: AbortSignal): Promise<PositionEval> {
    const key = `${fen}|${depth}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const result = await this.analyze(fen, { depth, multipv: 1, signal });
    const first = result.lines[0];
    const value: PositionEval = {
      cp: first ? first.cp : 0,
      bestMove: result.bestMove,
    };
    if (this.cache.size > 40000) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) this.cache.delete(firstKey);
    }
    this.cache.set(key, value);
    return value;
  }

  clearCache() {
    this.cache.clear();
  }
}

export interface MaiaRequest {
  fen: string;
  startFen?: string;
  historyUcis: string[];
  legalUcis: string[];
  selfElo: number;
  oppoElo: number;
}

export class MaiaClient extends UciWorkerBase {
  loadProgress = { loaded: 0, total: 0 };
  private progressListeners = new Set<(loaded: number, total: number) => void>();

  constructor() {
    super(assetUrl('maia/maia3-worker.js'));
  }

  onProgress(fn: (loaded: number, total: number) => void): () => void {
    this.progressListeners.add(fn);
    return () => this.progressListeners.delete(fn);
  }

  protected override handleLine(line: string) {
    const loadMatch = /^info string load (\d+) (\d+)/.exec(line);
    if (loadMatch) {
      const loaded = Number(loadMatch[1]);
      const total = Number(loadMatch[2]) || this.loadProgress.total;
      this.loadProgress = { loaded, total };
      for (const fn of this.progressListeners) fn(loaded, total);
    }
    super.handleLine(line);
  }

  private async ensureReady(): Promise<void> {
    if (this.ready && this.worker) return;
    if (!this.worker) {
      this.setStatus('loading');
      this.spawn();
    }
    try {
      const uciWaiter = this.waitFor((line) => line.trim() === 'uciok', 20000, {
        errorPredicate: (line) => line.startsWith('info string error'),
      });
      this.send('uci');
      await uciWaiter;
      const readyWaiter = this.waitFor((line) => line.trim() === 'readyok', 180000, {
        errorPredicate: (line) => line.startsWith('info string error'),
      });
      this.send('isready');
      await readyWaiter;
      this.ready = true;
      this.setStatus('ready');
    } catch (err) {
      this.ready = false;
      this.setStatus('error', (err as Error).message.replace(/^info string error\s*/, ''));
      try {
        this.worker?.terminate();
      } catch {
        /* ignore */
      }
      this.worker = null;
      throw err;
    }
  }

  private async runPredict(req: MaiaRequest): Promise<Record<string, number>> {
    if (!req.legalUcis.length) return {};
    await this.ensureReady();
    // Start with the current position as the minimum. History is flattened to
    // the last eight plies by Maia's own worker protocol.
    const startIsCustom = !!req.startFen && req.startFen !== START_FEN;
    const moves = req.historyUcis.join(' ');
    if (startIsCustom) this.send(`position fen ${req.startFen}${moves ? ` moves ${moves}` : ''}`);
    else this.send(`position startpos${moves ? ` moves ${moves}` : ''}`);
    this.send(`setoption name SelfElo value ${clamp(Math.round(req.selfElo), 0, 5000)}`);
    this.send(`setoption name OppoElo value ${clamp(Math.round(req.oppoElo), 0, 5000)}`);
    let policyLine = '';
    const donePromise = this.waitFor((line) => line.startsWith('bestmove '), 90000, {
      errorPredicate: (line) => line.startsWith('info string error'),
      onLine: (line) => {
        if (line.startsWith('info string policy ')) policyLine = line;
      },
    });
    this.send(`go searchmoves ${req.legalUcis.join(' ')}`);
    const bestLine = await donePromise;
    const best = bestLine.split(/\s+/)[1] ?? '';
    const out: Record<string, number> = {};
    if (policyLine) {
      const body = policyLine.slice('info string policy '.length).trim();
      for (const item of body.split(/\s+/)) {
        const idx = item.lastIndexOf(':');
        if (idx <= 0) continue;
        const uci = item.slice(0, idx);
        const p = Number(item.slice(idx + 1));
        if (Number.isFinite(p) && p > 0) out[uci] = p;
      }
    }
    const sum = Object.values(out).reduce((s, v) => s + v, 0);
    if (sum <= 0) {
      out[best] = 1;
      return out;
    }
    for (const key of Object.keys(out)) out[key] /= sum;
    return out;
  }

  predict(req: MaiaRequest): Promise<Record<string, number>> {
    return this.enqueue(() => this.runPredict(req));
  }
}

let stockfishSingleton: StockfishClient | null = null;
let maiaSingleton: MaiaClient | null = null;

export function getStockfish(): StockfishClient {
  if (!stockfishSingleton) stockfishSingleton = new StockfishClient();
  return stockfishSingleton;
}

export function getMaia(): MaiaClient {
  if (!maiaSingleton) maiaSingleton = new MaiaClient();
  return maiaSingleton;
}
