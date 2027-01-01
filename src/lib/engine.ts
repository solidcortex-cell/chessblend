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
  protected workerOptions?: WorkerOptions;
  protected chain: Promise<void> = Promise.resolve();

  constructor(workerUrl: string, workerOptions?: WorkerOptions) {
    this.workerUrl = workerUrl;
    this.workerOptions = workerOptions;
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
    this.worker = new Worker(this.workerUrl, this.workerOptions);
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

export interface RecklessLine {
  multipv: number;
  depth: number;
  /** Centipawns from the side to move's point of view (mates converted near +/-10000). */
  cp: number;
  mate: number | null;
  pv: string[];
}

export interface RecklessResult {
  bestMove: string;
  lines: RecklessLine[];
}

/**
 * Local Reckless engine client (WASM in a module worker).
 * Reckless is a UCI engine; its worker returns JSON built from `info` lines.
 * https://github.com/codedeliveryservice/Reckless
 */
export class RecklessClient extends UciWorkerBase {
  private cache = new Map<string, PositionEval>();
  private requestSeq = 0;

  constructor() {
    super(assetUrl('engine/reckless-worker.js'), { type: 'module' });
  }

  private async ensureReady(): Promise<void> {
    if (this.ready && this.worker) return;
    if (!this.worker) {
      this.setStatus('loading');
      this.spawn();
    }
    try {
      await this.waitFor((line) => line.trim() === 'ready', 180000, {
        errorPredicate: (line) => line.startsWith('error '),
      });
      this.ready = true;
      this.setStatus('ready');
    } catch (err) {
      const message = (err as Error).message.replace(/^error\s*/, '');
      this.ready = false;
      this.setStatus('error', message);
      try {
        this.worker?.terminate();
      } catch {
        /* ignore */
      }
      this.worker = null;
      throw new Error(message);
    }
  }

  private async runAnalyze(fen: string, depth: number, multipv: number): Promise<RecklessResult> {
    await this.ensureReady();
    const id = ++this.requestSeq;
    const resultLine = this.waitFor((line) => line.startsWith(`ok ${id} `), 180000, {
      errorPredicate: (line) => line.startsWith(`err ${id} `),
    });
    this.worker?.postMessage({ type: 'analyze', id, fen, depth, multipv });
    let line: string;
    try {
      line = await resultLine;
    } catch (err) {
      const message = (err as Error).message;
      const match = /^err \d+\s*(.*)$/.exec(message);
      throw new Error(match ? match[1] || 'Reckless could not analyze this position.' : message);
    }
    const payload = JSON.parse(line.slice(`ok ${id} `.length)) as {
      bestMove?: string;
      lines?: RecklessLine[];
    };
    const bestMove = payload.bestMove || '(none)';
    const lines = Array.isArray(payload.lines) ? payload.lines : [];
    if (!lines.length && bestMove && bestMove !== '(none)') {
      lines.push({ multipv: 1, depth, cp: 0, mate: null, pv: [bestMove] });
    }
    return { bestMove, lines };
  }

  analyze(fen: string, options: { depth?: number; multipv?: number } = {}): Promise<RecklessResult> {
    const depth = options.depth ?? 10;
    const multipv = options.multipv ?? 1;
    return this.enqueue(() => this.runAnalyze(fen, depth, multipv));
  }

  /** Position evaluation with a small in-memory cache (opening positions repeat a lot). */
  async evaluate(fen: string, depth: number): Promise<PositionEval> {
    const key = `${fen}|${depth}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const result = await this.analyze(fen, { depth, multipv: 1 });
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

let recklessSingleton: RecklessClient | null = null;
let maiaSingleton: MaiaClient | null = null;

export function getReckless(): RecklessClient {
  if (!recklessSingleton) recklessSingleton = new RecklessClient();
  return recklessSingleton;
}

export function getMaia(): MaiaClient {
  if (!maiaSingleton) maiaSingleton = new MaiaClient();
  return maiaSingleton;
}
