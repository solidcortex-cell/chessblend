import { Chess } from 'chess.js';
import type { Difficulty, TimeClass } from '../types';
import { DIFFICULTIES } from '../types';
import type { BlendBook, ThinkPhase } from './blend';
import { clamp, normalizeFenKey, phaseForPly } from './chess';
import { getMaia, getStockfish, type MaiaClient, type StockfishClient } from './engine';

export const BOT_MODE_LABEL = 'Maia-3 5M + Stockfish 19 + history blend';

export const DIFFICULTY_INFO: Record<Difficulty, { label: string; title: string; description: string }> = {
  [-600]: {
    label: '−600',
    title: '600 below base',
    description: 'Looser quality filter and flatter Maia choices. Realistic inaccuracies, but Stockfish still blocks gross blunders.',
  },
  [-400]: {
    label: '−400',
    title: '400 below base',
    description: 'More inaccuracies and a wider candidate pool. Known moves still appear when they are playable.',
  },
  [-200]: {
    label: '−200',
    title: '200 below base',
    description: 'Slightly weaker than the blended base. Keeps human patterns with a moderate error allowance.',
  },
  [0]: {
    label: '±0',
    title: 'At the estimated base',
    description: 'Plays at the blend\'s estimated Elo with the default balance of history, Maia and engine checks.',
  },
  [200]: {
    label: '+200',
    title: '200 above base',
    description: 'Tighter quality filter and a stronger preference for Maia\'s leading moves.',
  },
  [400]: {
    label: '+400',
    title: '400 above base',
    description: 'Only near-best candidates survive. Maia\'s strongest predictions carry more weight.',
  },
  [600]: {
    label: '+600',
    title: '600 above base',
    description: 'Maximum sharpening. Very small error allowance; Maia-3 at the top of its range drives move choice.',
  },
};

export function formatDifficulty(difficulty: number): string {
  if (difficulty > 0) return `+${difficulty}`;
  if (difficulty < 0) return `−${Math.abs(difficulty)}`;
  return '±0';
}

export function isDifficulty(value: number): value is Difficulty {
  return (DIFFICULTIES as number[]).includes(value);
}

export interface BookLookup {
  total: number;
  topUci: string | null;
  topProb: number;
  moves: Record<string, number>;
}

export function lookupBook(book: BlendBook, fen: string, legalUcis: string[]): BookLookup {
  const entry = book.positions[normalizeFenKey(fen)];
  if (!entry) return { total: 0, topUci: null, topProb: 0, moves: {} };
  const legal = new Set(legalUcis);
  let total = 0;
  let topUci: string | null = null;
  let topWeight = 0;
  const moves: Record<string, number> = {};
  for (const [uci, weight] of Object.entries(entry.moves)) {
    if (!legal.has(uci) || !(weight > 0)) continue;
    moves[uci] = weight;
    total += weight;
    if (weight > topWeight) {
      topWeight = weight;
      topUci = uci;
    }
  }
  return { total, topUci, topProb: total > 0 ? topWeight / total : 0, moves };
}

export interface BotCandidateInput {
  uci: string;
  san: string;
  /** Maia-3 policy probability for this legal move. */
  maiaProb: number;
  /** Centipawn loss against Stockfish's best move; 0 when Stockfish is unavailable. */
  cpl: number;
  historyWeight: number;
  /** 0-1 attacking features of this move: capture, check and advanced pawn push. */
  styleSignal?: number;
}

export interface BlendedCandidate extends BotCandidateInput {
  weight: number;
  probability: number;
  allowed: boolean;
  maiaShare: number;
  historyShare: number;
}

export interface BlendDecision {
  chosen: BlendedCandidate;
  candidates: BlendedCandidate[];
  lambda: number;
  gamma: number;
  cplCap: number;
  temperature: number;
  historyStrength: number;
  bookTopProb: number;
}

export interface BotTopMove {
  rank: number;
  uci: string;
  san: string;
  /** Actual chance the bot picks this move, 0..1. */
  probability: number;
  chosen: boolean;
  maiaShare: number;
  historyShare: number;
  cpl: number;
}

/** Take the bot's three most likely legal moves from a computed decision. */
export function topBotMoves(decision: BlendDecision, chosenUci: string, limit = 3): BotTopMove[] {
  return decision.candidates
    .filter((c) => c.allowed && c.probability > 0)
    .sort(
      (a, b) =>
        b.probability - a.probability ||
        (a.uci === chosenUci ? -1 : b.uci === chosenUci ? 1 : a.san.localeCompare(b.san)),
    )
    .slice(0, limit)
    .map((c, index) => ({
      rank: index + 1,
      uci: c.uci,
      san: c.san,
      probability: c.probability,
      chosen: c.uci === chosenUci,
      maiaShare: c.maiaShare,
      historyShare: c.historyShare,
      cpl: c.cpl,
    }));
}

/**
 * Difficulty table. `cplCap` is the largest Stockfish centipawn loss allowed
 * (unless every candidate is worse), `temperature` controls how strongly
 * engine loss is penalized, and `gamma` flattens (>1 sharpens) Maia's policy.
 */
const QUALITY_TABLE: Record<Difficulty, { cplCap: number; temperature: number; gamma: number; lambdaMax: number }> = {
  [-600]: { cplCap: 260, temperature: 200, gamma: 0.70, lambdaMax: 0.68 },
  [-400]: { cplCap: 180, temperature: 140, gamma: 0.80, lambdaMax: 0.64 },
  [-200]: { cplCap: 120, temperature: 90, gamma: 0.90, lambdaMax: 0.60 },
  [0]: { cplCap: 70, temperature: 55, gamma: 1.0, lambdaMax: 0.56 },
  [200]: { cplCap: 42, temperature: 30, gamma: 1.12, lambdaMax: 0.52 },
  [400]: { cplCap: 24, temperature: 16, gamma: 1.25, lambdaMax: 0.48 },
  [600]: { cplCap: 12, temperature: 8, gamma: 1.4, lambdaMax: 0.42 },
};

export function blendCandidates(
  inputs: BotCandidateInput[],
  difficulty: Difficulty,
  rng: () => number = Math.random,
  styleAggression: number | null = null,
  openingBook: Record<string, number> | null = null,
): BlendDecision {
  if (!inputs.length) throw new Error('No legal moves to choose from.');
  const table = QUALITY_TABLE[difficulty] ?? QUALITY_TABLE[0];
  // In the opening, a bot follows its repertoire: the legend's signature
  // lines or the player's learned opening book. This is what makes a bot
  // open with the typical playstyle of the players in its blend.
  const openingWeights = openingBook
    ? inputs.map((c) => Math.max(0, openingBook[c.uci] ?? 0))
    : [];
  const openingSum = openingWeights.reduce((sum, v) => sum + v, 0);
  if (openingSum > 0) {
    const maiaSum = inputs.reduce((sum, c) => sum + Math.max(0, c.maiaProb), 0);
    const uniform = 1 / inputs.length;
    const bookTopProb = Math.max(...openingWeights) / openingSum;
    const candidates: BlendedCandidate[] = inputs.map((c, i) => {
      const probability = openingWeights[i] / openingSum;
      return {
        ...c,
        weight: openingWeights[i],
        probability,
        allowed: openingWeights[i] > 0,
        maiaShare: maiaSum > 0 ? Math.max(0, c.maiaProb) / maiaSum : uniform,
        historyShare: probability,
      };
    });
    let r = clamp(rng(), 0, 0.999999999);
    let chosen = candidates.find((c) => c.allowed) ?? candidates[0];
    for (const c of candidates) {
      if (!c.allowed) continue;
      r -= c.probability;
      if (r <= 0) {
        chosen = c;
        break;
      }
    }
    return {
      chosen,
      candidates,
      lambda: 1,
      gamma: table.gamma,
      cplCap: table.cplCap,
      temperature: table.temperature,
      historyStrength: 1,
      bookTopProb,
    };
  }
  const styleWeight = styleAggression === null ? null : clamp(styleAggression / 100, 0, 1);
  let maiaSum = 0;
  let histSum = 0;
  for (const c of inputs) {
    maiaSum += Math.max(0, c.maiaProb);
    histSum += Math.max(0, c.historyWeight);
  }
  const historyStrength = histSum > 0 ? histSum / (histSum + 3) : 0;
  const lambda = table.lambdaMax * historyStrength;
  const uniform = 1 / inputs.length;
  const maiaBase = inputs.map((c) => (maiaSum > 0 ? Math.max(0, c.maiaProb) / maiaSum : uniform));
  const maiaPowered = maiaBase.map((p) => (p > 0 ? Math.pow(p, table.gamma) : 0));
  const poweredSum = maiaPowered.reduce((s, v) => s + v, 0) || 1;
  const maiaShare = maiaPowered.map((p) => p / poweredSum);
  const histShare = inputs.map((c) => (histSum > 0 ? Math.max(0, c.historyWeight) / histSum : 0));
  const mixed = inputs.map((_, i) => lambda * histShare[i] + (1 - lambda) * maiaShare[i] + (1 - lambda) * 1e-9);
  const minCpl = Math.min(...inputs.map((c) => c.cpl));
  const base: Omit<BlendedCandidate, 'weight' | 'probability' | 'allowed'>[] = inputs.map((c, i) => ({
    ...c,
    maiaShare: maiaShare[i],
    historyShare: histShare[i],
  }));
  const allowedMask = inputs.map((c) => c.cpl <= table.cplCap);
  const anyAllowed = allowedMask.some(Boolean);
  const rawWeights = base.map((c, i) => {
    const allowed = anyAllowed ? allowedMask[i] : c.cpl === minCpl;
    if (!allowed) return 0;
    const styleFactor =
      styleWeight === null ? 1 : Math.exp((styleWeight - 0.5) * 1.1 * (c.styleSignal ?? 0));
    return mixed[i] * styleFactor * Math.exp(-Math.max(0, c.cpl) / table.temperature);
  });
  const sum = rawWeights.reduce((s, v) => s + v, 0) || 1;
  const candidates: BlendedCandidate[] = base.map((c, i) => ({
    ...c,
    weight: rawWeights[i],
    probability: rawWeights[i] / sum,
    allowed: rawWeights[i] > 0,
  }));
  let r = clamp(rng(), 0, 0.999999999);
  let chosen = candidates.find((c) => c.allowed) ?? candidates[0];
  for (const c of candidates) {
    if (!c.allowed) continue;
    r -= c.probability;
    if (r <= 0) {
      chosen = c;
      break;
    }
  }
  const bookTopProb = histSum > 0 ? Math.max(...inputs.map((c) => c.historyWeight)) / histSum : 0;
  return {
    chosen,
    candidates,
    lambda,
    gamma: table.gamma,
    cplCap: table.cplCap,
    temperature: table.temperature,
    historyStrength,
    bookTopProb,
  };
}

export function effectiveMaiaElo(baseElo: number, difficulty: Difficulty): number {
  return clamp(Math.round(baseElo + difficulty), 600, 2600);
}

const SF_DEPTH: Record<Difficulty, number> = {
  [-600]: 6,
  [-400]: 6,
  [-200]: 7,
  [0]: 8,
  [200]: 9,
  [400]: 10,
  [600]: 11,
};
const SF_MULTIPV: Record<Difficulty, number> = {
  [-600]: 5,
  [-400]: 5,
  [-200]: 4,
  [0]: 4,
  [200]: 4,
  [400]: 3,
  [600]: 3,
};

export function stockfishSettingsFor(difficulty: Difficulty): { depth: number; multipv: number } {
  return { depth: SF_DEPTH[difficulty] ?? 8, multipv: SF_MULTIPV[difficulty] ?? 4 };
}

export interface ThinkInput {
  legalCount: number;
  phase: ThinkPhase;
  bookTopProb: number;
  historicalMedianSec: number | null;
  remainingSec: number | null;
  uncertaintyCp: number;
  thinkMode?: 'realistic' | 'quick';
  rng?: () => number;
}

/**
 * Simulated thinking time:
 * - anchor on the player's historical seconds per move in this phase, when available;
 * - scale with legal-move count and engine uncertainty (position complexity);
 * - move faster in well-known book positions and in quick mode;
 * - never plan to use more than a modest slice of the remaining clock.
 */
export function estimateThinkTimeMs(input: ThinkInput): number {
  const rng = input.rng ?? Math.random;
  const fallbackBase = input.phase === 'opening' ? 1.6 : input.phase === 'middlegame' ? 3.2 : 2.4;
  const base = clamp(input.historicalMedianSec ?? fallbackBase, 0.35, 24);
  const legalNorm = clamp(input.legalCount / 45, 0, 1);
  const uncertainty = clamp(input.uncertaintyCp / 80, 0, 1);
  let factor = 0.65 + 0.7 * legalNorm + 0.35 * uncertainty;
  if (input.bookTopProb > 0.65) factor *= 0.55;
  else if (input.bookTopProb > 0.4) factor *= 0.8;
  const jitter = 0.8 + 0.45 * clamp(rng(), 0, 1);
  let target = base * factor * jitter;
  if (input.remainingSec !== null && input.remainingSec !== undefined) {
    if (input.remainingSec <= 0) return 0;
    const cap = input.remainingSec < 20 ? input.remainingSec * 0.12 : input.remainingSec * 0.18;
    target = Math.min(target, Math.max(0.2, cap));
  }
  if (input.thinkMode === 'quick') target = clamp(target * 0.45, 0.35, 1.8);
  else target = clamp(target, 0.4, 10);
  return Math.round(target * 1000);
}

export interface BotDecisionPreview {
  /** Position where the bot chose its move. */
  fen: string;
  uci: string;
  san: string;
  usedBook: boolean;
  mode: BotEngineMode;
  decision: BlendDecision;
}

export interface BotMoveRequest {
  chess: Chess;
  book: BlendBook;
  difficulty: Difficulty;
  baseElo: number;
  historyUcis: string[];
  startFen?: string;
  /** Seconds remaining on the bot's clock, or null when there is no clock. */
  remainingSec: number | null;
  thinkMode?: 'realistic' | 'quick';
  rng?: () => number;
  signal?: AbortSignal;
  maia?: MaiaClient;
  sf?: StockfishClient;
  onStage?: (stage: string) => void;
  /** Called as soon as the move weights are known, before the thinking pause. */
  onDecision?: (preview: BotDecisionPreview) => void;
}

export type BotEngineMode = 'maia+stockfish+history' | 'maia+history' | 'stockfish+history';

export interface BotMoveResult {
  /** Position where the bot chose this move. */
  fen?: string;
  uci: string;
  san: string;
  mode: BotEngineMode;
  decision: BlendDecision;
  targetMs: number;
  elapsedMs: number;
  maiaElo: number;
  warnings: string[];
  maiaProbability: Record<string, number>;
  sfLines: number;
  usedBook: boolean;
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Bot move cancelled.'), { name: 'AbortError' }));
      return;
    }
    const started = Date.now();
    const tick = () => {
      if (signal?.aborted) {
        cleanup();
        reject(Object.assign(new Error('Bot move cancelled.'), { name: 'AbortError' }));
        return;
      }
      if (Date.now() - started >= ms) {
        cleanup();
        resolve();
      }
    };
    const timer = setInterval(tick, 40);
    const onAbort = () => {
      cleanup();
      reject(Object.assign(new Error('Bot move cancelled.'), { name: 'AbortError' }));
    };
    const cleanup = () => {
      clearInterval(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Choose one move using Maia-3, Stockfish, and the learned blended history. */
export async function chooseBotMove(req: BotMoveRequest): Promise<BotMoveResult> {
  const started = Date.now();
  const maia = req.maia ?? getMaia();
  const sf = req.sf ?? getStockfish();
  const rng = req.rng ?? Math.random;
  const chess = new Chess(req.chess.fen());
  const legal = chess.moves({ verbose: true });
  if (!legal.length) throw new Error('Game is already over.');
  const legalUcis = legal.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`);
  const fen = chess.fen();
  const ply = req.historyUcis.length;
  const phase = phaseForPly(fen, ply) as ThinkPhase;
  const bookLookup = lookupBook(req.book, fen, legalUcis);
  const maiaElo = effectiveMaiaElo(req.baseElo, req.difficulty);
  const { depth, multipv } = stockfishSettingsFor(req.difficulty);

  req.onStage?.('Comparing Maia-3 predictions with Stockfish');
  const maiaPromise = maia
    .predict({
      fen,
      startFen: req.startFen,
      historyUcis: req.historyUcis,
      legalUcis,
      selfElo: maiaElo,
      oppoElo: maiaElo,
    })
    .then((p) => ({ ok: true as const, p }))
    .catch((err: Error) => ({ ok: false as const, error: err }));
  const sfPromise = sf
    .analyze(fen, { depth, multipv })
    .then((r) => ({ ok: true as const, r }))
    .catch((err: Error) => ({ ok: false as const, error: err }));

  const [maiaRes, sfRes] = await Promise.all([maiaPromise, sfPromise]);
  if (req.signal?.aborted) {
    throw Object.assign(new Error('Bot move cancelled.'), { name: 'AbortError' });
  }
  if (!maiaRes.ok && !sfRes.ok) {
    throw new Error(`Both engines are unavailable. Maia: ${maiaRes.error.message}. Stockfish: ${sfRes.error.message}`);
  }
  const warnings: string[] = [];
  let mode: BotEngineMode = 'maia+stockfish+history';
  let maiaProb: Record<string, number> = {};
  if (maiaRes.ok) maiaProb = maiaRes.p;
  else {
    warnings.push(`Maia-3 unavailable: ${maiaRes.error.message}. Using Stockfish quality with the history book.`);
    mode = 'stockfish+history';
  }

  const cplByUci = new Map<string, number>();
  let sfLines = 0;
  let uncertaintyCp = 60;
  if (sfRes.ok) {
    sfLines = sfRes.r.lines.length;
    const lines = sfRes.r.lines;
    const bestCp = lines[0]?.cp ?? 0;
    let worstCpl = 0;
    const known = new Map<string, number>();
    for (const line of lines) {
      const uci = line.pv[0];
      if (!uci) continue;
      const cpl = clamp(bestCp - line.cp, 0, 1000);
      known.set(uci, cpl);
      if (cpl > worstCpl) worstCpl = cpl;
    }
    for (const uci of legalUcis) {
      cplByUci.set(uci, known.has(uci) ? known.get(uci)! : Math.min(1000, worstCpl + 80));
    }
    if (lines.length >= 2) uncertaintyCp = clamp(lines[0].cp - lines[1].cp, 0, 400);
  } else {
    warnings.push(`Stockfish unavailable: ${sfRes.error.message}. Quality filtering is off for this move.`);
    mode = maiaRes.ok ? 'maia+history' : 'stockfish+history';
    for (const uci of legalUcis) cplByUci.set(uci, 0);
  }

  // Book weights are normalized so each active account adds at most 1 TOTAL
  // across all its games. Scale them back to move-count units so the history
  // blend sees a real repertoire frequency, and favour the book in the opening.
  const historyScale = Math.max(1, req.book.sampleGames) * (phase === 'opening' ? 1.25 : 1);
  const mover = chess.turn();
  const inputs: BotCandidateInput[] = legal.map((move) => {
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const rank = Number(move.to[1]);
    const advancedPawn =
      move.piece === 'p' && ((mover === 'w' && rank >= 5) || (mover === 'b' && rank <= 4));
    const isCheck = move.san.includes('+') || move.san.includes('#');
    const styleSignal = (move.captured ? 0.35 : 0) + (isCheck ? 0.35 : 0) + (advancedPawn ? 0.3 : 0);
    return {
      uci,
      san: move.san,
      maiaProb: maiaProb[uci] ?? 0,
      cpl: cplByUci.get(uci) ?? 0,
      historyWeight: (bookLookup.moves[uci] ?? 0) * historyScale,
      styleSignal,
    };
  });
  // Follow the book whenever the current position is in it, even after the
  // opening phase, so a legend keeps its characteristic line while possible.
  const openingBook = bookLookup.total > 0 ? bookLookup.moves : null;
  const decision = blendCandidates(inputs, req.difficulty, rng, req.book.style.aggression, openingBook);
  const usedBook = bookLookup.total > 0;
  req.onDecision?.({ fen, uci: decision.chosen.uci, san: decision.chosen.san, usedBook, mode, decision });
  const targetMs = estimateThinkTimeMs({
    legalCount: legal.length,
    phase,
    bookTopProb: decision.bookTopProb,
    historicalMedianSec: req.book.thinkMedians[phase],
    remainingSec: req.remainingSec,
    uncertaintyCp,
    thinkMode: req.thinkMode,
    rng,
  });

  // Simulated human pace: let the engine work happen inside the think time.
  // If engines took longer than the target, play immediately.
  const elapsedBeforeWait = Date.now() - started;
  if (targetMs > elapsedBeforeWait) {
    req.onStage?.('Thinking like a human');
    await sleepAbortable(targetMs - elapsedBeforeWait, req.signal);
  }
  if (req.signal?.aborted) {
    throw Object.assign(new Error('Bot move cancelled.'), { name: 'AbortError' });
  }
  const elapsedMs = Date.now() - started;
  return {
    fen,
    uci: decision.chosen.uci,
    san: decision.chosen.san,
    mode,
    decision,
    targetMs,
    elapsedMs,
    maiaElo,
    warnings,
    maiaProbability: maiaProb,
    sfLines,
    usedBook,
  };
}

export type { TimeClass };
