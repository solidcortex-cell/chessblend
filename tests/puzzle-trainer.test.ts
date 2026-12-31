import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import pool from '../src/data/puzzlePool.json';
import {
  buildDailyQueue,
  DAILY_CACHE_KEY,
  emptyProgress,
  isLegalSolution,
  parseLichessDaily,
  PROGRESS_KEY,
  PUZZLE_TIERS,
  readDailyCache,
  readPuzzleProgress,
  recordPuzzleSolved,
  themeLabel,
  tierForRating,
  utcDateKey,
  withLiveDaily,
  writeDailyCache,
  writePuzzleProgress,
  type TrainerPuzzle,
} from '../src/lib/puzzleTrainer';
import {
  analyzedGameCount,
  buildMistakeDrills,
  MAX_MISTAKE_DRILLS,
} from '../src/lib/personalDrills';
import { replayMoves, uciToMove } from '../src/lib/chess';
import type { GameAnalysis, MoveAssessment, PlayerAccount, StoredGame } from '../src/types';

function replaySan(fen: string, solution: string[]): string[] {
  const chess = new Chess(fen);
  return solution.map((uci) => {
    const move = chess.move(uciToMove(uci));
    if (!move) throw new Error(`illegal ${uci}`);
    return move.san;
  });
}

describe('bundled daily puzzle pool', () => {
  it('has 120 validated puzzles per tier with verified PGNs and legal lines', () => {
    expect(pool.beginner).toHaveLength(120);
    expect(pool.hard).toHaveLength(120);
    expect(pool.grandmaster).toHaveLength(120);
    for (const tier of PUZZLE_TIERS) {
      for (const p of pool[tier]) {
        expect(p.tier).toBe(tier);
        expect(p.solution.length % 2).toBe(1);
        expect(p.solution.length).toBeLessThanOrEqual(7);
        expect(p.solution.every((m) => /^[a-h][1-8][a-h][1-8]$/.test(m))).toBe(true);
        expect(isLegalSolution(p.fen, p.solution), p.id).toBe(true);
        expect(replaySan(p.fen, p.solution)).toEqual(p.san);
        expect(p.gameUrl).toMatch(/^https:\/\/lichess\.org\//);
        expect(p.pgnUrl).toMatch(/^https:\/\/raw\.githubusercontent\.com\/BucciMobile\/SchachKenner\//);
        expect(p.pgn).toContain(`[PuzzleId "${p.id}"]`);
        expect(p.pgn).toContain(`[FEN "${p.fen}"]`);
        expect(p.pgn).toContain(`[Solution "${p.solution.join(' ')}"]`);
        expect(p.pgn).toContain('[SetUp "1"]');
        if (tier === 'beginner') expect(p.rating).toBeLessThan(1200);
        if (tier === 'hard') {
          expect(p.rating).toBeGreaterThanOrEqual(1700);
          expect(p.rating).toBeLessThan(2400);
        }
        if (tier === 'grandmaster') expect(p.rating).toBeGreaterThanOrEqual(2400);
      }
    }
  });

  it('rejects illegal solutions', () => {
    expect(isLegalSolution(new Chess().fen(), ['e2e4', 'e7e5'])).toBe(true);
    expect(isLegalSolution(new Chess().fen(), ['e2e5'])).toBe(false);
    expect(isLegalSolution(new Chess().fen(), ['e2e4', 'e2e4'])).toBe(false);
  });
});

describe('daily queue logic', () => {
  it('is deterministic and balanced 3/3/3 for a UTC date', () => {
    const first = buildDailyQueue('2026-12-31');
    const second = buildDailyQueue('2026-12-31');
    expect(first).toHaveLength(9);
    expect(first.map((p) => p.id)).toEqual(second.map((p) => p.id));
    for (const tier of PUZZLE_TIERS) {
      expect(first.filter((p) => p.tier === tier)).toHaveLength(3);
    }
    expect(new Set(first.map((p) => p.id)).size).toBe(9);
    expect(first.every((p) => isLegalSolution(p.fen, p.solution))).toBe(true);
  });

  it('changes the set daily and does not repeat after 20 days', () => {
    const today = buildDailyQueue('2026-12-31').map((p) => p.id);
    const tomorrow = buildDailyQueue('2027-01-01').map((p) => p.id);
    const twentyDaysLater = buildDailyQueue('2027-01-20').map((p) => p.id);
    expect(tomorrow).not.toEqual(today);
    expect(tomorrow.filter((id) => today.includes(id))).toHaveLength(0);
    expect(twentyDaysLater).not.toEqual(today);
    expect(new Set(twentyDaysLater).size).toBe(9);
    expect(utcDateKey(new Date('2026-12-31T23:59:59Z'))).toBe('2026-12-31');
    expect(utcDateKey(new Date('2027-01-01T00:00:00Z'))).toBe('2027-01-01');
  });

  it('maps ratings into the three tiers and rejects the gap between them', () => {
    expect(tierForRating(900)).toBe('beginner');
    expect(tierForRating(1199)).toBe('beginner');
    expect(tierForRating(1200)).toBeNull();
    expect(tierForRating(1699)).toBeNull();
    expect(tierForRating(1700)).toBe('hard');
    expect(tierForRating(2399)).toBe('hard');
    expect(tierForRating(2400)).toBe('grandmaster');
  });

  it('parses a live Lichess daily response and merges it without breaking 3/3/3', () => {
    const sample = pool.beginner[3];
    const raw = {
      game: {
        players: [
          { color: 'white', name: 'Alice' },
          { color: 'black', name: 'Bob' },
        ],
      },
      puzzle: {
        id: 'liveTest',
        rating: 2450,
        fen: sample.fen,
        solution: sample.solution,
        themes: ['fork', 'mateIn2'],
      },
    };
    const live = parseLichessDaily(raw);
    expect(live).toBeTruthy();
    expect(live!.tier).toBe('grandmaster');
    expect(live!.source).toBe('lichess-daily');
    expect(live!.side).toBe(new Chess(sample.fen).turn());
    expect(live!.san).toEqual(sample.san);
    expect(live!.context).toContain('Alice vs Bob');
    expect(live!.sourceUrl).toContain('lichess.org/training/liveTest');

    const base = buildDailyQueue('2026-12-31');
    const merged = withLiveDaily(base, live);
    expect(merged).toHaveLength(9);
    expect(merged.filter((p) => p.tier === 'grandmaster')).toHaveLength(3);
    expect(merged.filter((p) => p.tier === 'beginner')).toHaveLength(3);
    expect(merged.filter((p) => p.tier === 'hard')).toHaveLength(3);
    expect(merged.some((p) => p.id === live!.id)).toBe(true);
    expect(merged.filter((p) => p.tier === 'beginner').map((p) => p.id)).toEqual(
      base.filter((p) => p.tier === 'beginner').map((p) => p.id),
    );

    const grandmasterIds = base.filter((p) => p.tier === 'grandmaster').map((p) => p.id);
    const protectedMerge = withLiveDaily(base, live, [grandmasterIds[2]]);
    expect(protectedMerge.some((p) => p.id === grandmasterIds[2])).toBe(true);
    expect(protectedMerge.some((p) => p.id === live!.id)).toBe(true);
    expect(protectedMerge.filter((p) => p.tier === 'grandmaster')).toHaveLength(3);
    expect(withLiveDaily(base, live, grandmasterIds)).toBe(base);
  });

  it('ignores malformed, illegal or out-of-band live responses', () => {
    expect(parseLichessDaily(null)).toBeNull();
    expect(parseLichessDaily({ puzzle: { fen: new Chess().fen(), solution: ['e2e5'] } })).toBeNull();
    expect(parseLichessDaily({ puzzle: { fen: new Chess().fen(), solution: [] } })).toBeNull();
    const sample = pool.beginner[3];
    const withRating = (rating: number) =>
      parseLichessDaily({
        puzzle: { id: `rating-${rating}`, rating, fen: sample.fen, solution: sample.solution, themes: [] },
      });
    expect(withRating(900)?.tier).toBe('beginner');
    expect(withRating(1500)).toBeNull();
    expect(withRating(1699)).toBeNull();
    expect(withRating(1700)?.tier).toBe('hard');
    expect(withRating(2400)?.tier).toBe('grandmaster');
  });

  it('tracks daily and personal solves independently without duplicates', () => {
    const daily = buildDailyQueue('2026-12-31')[0];
    const personal: TrainerPuzzle = {
      ...daily,
      id: 'mistake:test',
      tier: null,
      source: 'personal',
      solution: [daily.solution[0]],
      san: [daily.san[0]],
    };
    const start = emptyProgress('2026-12-31');
    const one = recordPuzzleSolved(start, daily);
    const two = recordPuzzleSolved(one, daily);
    const three = recordPuzzleSolved(two, personal);
    const four = recordPuzzleSolved(three, personal);
    expect(two.dailySolved).toEqual([daily.id]);
    expect(four.dailySolved).toEqual([daily.id]);
    expect(four.personalSolved).toEqual([personal.id]);
    expect(themeLabel('mateIn2')).toBe('Mate In 2');
  });
});

function withMemoryStorage(fn: () => void): void {
  const memory = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return memory.size;
    },
    clear: () => memory.clear(),
    getItem: (key) => (memory.has(key) ? memory.get(key)! : null),
    key: (index) => [...memory.keys()][index] ?? null,
    removeItem: (key) => {
      memory.delete(key);
    },
    setItem: (key, value) => {
      memory.set(key, String(value));
    },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  try {
    fn();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete (globalThis as unknown as { localStorage?: Storage }).localStorage;
  }
}

describe('daily cache and progress persistence', () => {
  it('round-trips a balanced queue and rejects stale, malformed or unbalanced caches', () => {
    withMemoryStorage(() => {
      const dateKey = '2026-12-31';
      const queue = buildDailyQueue(dateKey);
      writeDailyCache({ dateKey, puzzles: queue, live: true, updatedAt: 123 });
      const cached = readDailyCache(dateKey);
      expect(cached?.puzzles.map((p) => p.id)).toEqual(queue.map((p) => p.id));
      expect(cached?.puzzles.every((p) => p.san.length === p.solution.length)).toBe(true);
      expect(cached?.live).toBe(true);
      expect(cached?.updatedAt).toBe(123);
      expect(readDailyCache('2027-01-01')).toBeNull();

      localStorage.setItem(
        DAILY_CACHE_KEY,
        JSON.stringify({ dateKey, puzzles: queue.slice(0, 8), live: false, updatedAt: 1 }),
      );
      expect(readDailyCache(dateKey)).toBeNull();

      const illegal = queue.map((p, i) => (i === 0 ? { ...p, solution: ['e2e5'] } : p));
      localStorage.setItem(DAILY_CACHE_KEY, JSON.stringify({ dateKey, puzzles: illegal, live: false, updatedAt: 1 }));
      expect(readDailyCache(dateKey)).toBeNull();

      localStorage.setItem(DAILY_CACHE_KEY, 'not json');
      expect(readDailyCache(dateKey)).toBeNull();
    });
  });

  it('resets daily solves on a new date but keeps personal solves and tolerates bad data', () => {
    withMemoryStorage(() => {
      const queue = buildDailyQueue('2026-12-31');
      const daily = queue[0];
      const personal: TrainerPuzzle = {
        ...daily,
        id: 'mistake:persisted',
        tier: null,
        source: 'personal',
        solution: [daily.solution[0]],
        san: [daily.san[0]],
      };
      let progress = recordPuzzleSolved(emptyProgress('2026-12-31'), daily);
      progress = recordPuzzleSolved(progress, personal);
      writePuzzleProgress(progress);
      const sameDay = readPuzzleProgress('2026-12-31');
      expect(sameDay.dailySolved).toEqual([daily.id]);
      expect(sameDay.personalSolved).toEqual([personal.id]);
      const nextDay = readPuzzleProgress('2027-01-01');
      expect(nextDay.dateKey).toBe('2027-01-01');
      expect(nextDay.dailySolved).toEqual([]);
      expect(nextDay.personalSolved).toEqual([personal.id]);

      localStorage.setItem(PROGRESS_KEY, 'not json');
      expect(readPuzzleProgress('2026-12-31')).toEqual(emptyProgress('2026-12-31'));
    });
  });
});

function game(overrides: Partial<StoredGame> & { id: string }): StoredGame {
  return {
    platform: 'lichess',
    opponent: 'Rival',
    playerColor: 'w',
    result: 'win',
    date: 1_700_000_000_000,
    timeControl: '300+0',
    timeClass: 'blitz',
    termination: 'resignation',
    moves: ['f3', 'e5', 'g4', 'Qh4#'],
    recordId: `rec-${overrides.id}`,
    accountId: 'acc-1',
    importedAt: 1,
    ...overrides,
  };
}

function assessment(overrides: Partial<MoveAssessment>): MoveAssessment {
  return {
    ply: 2,
    uci: 'g2g4',
    san: 'g4',
    cpl: 900,
    cls: 'blunder',
    evalBefore: 0,
    evalAfter: -900,
    sacrifice: false,
    ...overrides,
  };
}

function colorSummary(moves: number) {
  return { moves, acpl: 0, accuracy: 100, estElo: 1500, blunders: 0, mistakes: 0, inaccuracies: 0, brilliants: 0, bestMoves: moves };
}

function analysis(overrides: Partial<GameAnalysis>): GameAnalysis {
  return {
    version: 1,
    depth: 8,
    analyzedAt: 1,
    evals: [0, 0, 0, 0, 0],
    bestMoves: ['e2e4', 'e7e5', 'd2d4', 'd8h4', ''],
    assessments: { w: [], b: [] },
    summary: { w: colorSummary(2), b: colorSummary(2) },
    ...overrides,
  };
}

function account(games: StoredGame[]): PlayerAccount {
  return {
    id: 'acc-1',
    platform: 'lichess',
    username: 'tester',
    displayName: 'Tester',
    importedAt: 1,
    updatedAt: 1,
    games,
    counts: { imported: games.length, skipped: 0, duplicates: 0, variantsSkipped: 0 },
  };
}

describe('personal mistake drills', () => {
  it('extracts a position before a blunder with a validated best move and alternatives', () => {
    const moves = ['f3', 'e5', 'g4', 'Qh4#'];
    const replay = replayMoves(moves);
    const stakes = game({
      id: 'blunder-game',
      moves,
      url: 'https://lichess.org/game123',
      opening: 'Barnes Opening',
      playerRating: 1450,
    });
    // Slightly worse (−0.65) still counts: this guards the real-game mate blunder case.
    const blunder = assessment({ evalBefore: -65 });
    stakes.analysis = analysis({
      assessments: { w: [assessment({ ply: 0, uci: 'g2g4', san: 'f3', cpl: 40, cls: 'inaccuracy', evalBefore: 20, evalAfter: -20 }), blunder], b: [] },
      topMoves: [[], [], ['d2d4', 'b1c3'], [], []],
    });
    const drills = buildMistakeDrills([account([stakes])]);
    expect(drills).toHaveLength(1);
    const drill = drills[0];
    expect(drill.source).toBe('personal');
    expect(drill.tier).toBeNull();
    expect(drill.fen).toBe(replay.positions[2]);
    expect(drill.solution).toEqual(['d2d4']);
    expect(drill.san).toEqual(['d4']);
    expect(drill.accepted).toEqual(['d2d4', 'b1c3']);
    expect(drill.accepted!.every((uci) => isLegalSolution(drill.fen, [uci]))).toBe(true);
    expect(drill.side).toBe('w');
    expect(drill.context).toContain('Rival');
    expect(drill.personal?.playedSan).toBe('g4');
    expect(drill.personal?.cpl).toBe(900);
    expect(drill.personal?.opening).toBe('Barnes Opening');
    expect(drill.personal?.url).toBe('https://lichess.org/game123');
    expect(drill.sourceUrl).toBe('https://lichess.org/game123');
  });

  it('includes missed wins and excludes losing positions, tiny errors and promotion answers', () => {
    const missedWinGame = game({
      id: 'missed-win',
      moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
    });
    missedWinGame.analysis = analysis({
      evals: [0, 0, 0, 0, 0, 0, 0, 0],
      bestMoves: ['e2e4', 'e7e5', 'd2d4', 'b8c6', 'f1c4', 'g8f6', 'h5f7', ''],
      topMoves: [['e2e4'], ['e7e5'], ['d2d4'], ['b8c6'], ['f1c4'], ['g8f6'], ['h5f7'], []],
      assessments: {
        w: [
          assessment({ ply: 2, uci: 'd1h5', san: 'Qh5', cpl: 110, cls: 'inaccuracy', evalBefore: 200, evalAfter: 40 }),
          assessment({ ply: 6, uci: 'h5f7', san: 'Qxf7#', cpl: 0, cls: 'best', evalBefore: 500, evalAfter: 10000 }),
        ],
        b: [],
      },
      summary: { w: colorSummary(4), b: colorSummary(3) },
    });

    const losingGame = game({ id: 'losing', moves: ['f3', 'e5', 'g4', 'Qh4#'] });
    losingGame.analysis = analysis({
      assessments: { w: [assessment({ cpl: 500, cls: 'blunder', evalBefore: -150, evalAfter: -650 })], b: [] },
    });

    const tinyErrorGame = game({ id: 'tiny', moves: ['f3', 'e5', 'g4', 'Qh4#'] });
    tinyErrorGame.analysis = analysis({
      assessments: { w: [assessment({ cpl: 80, cls: 'inaccuracy', evalBefore: 20, evalAfter: -60 })], b: [] },
    });

    const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const promoGame = game({ id: 'promo', moves: [], startFen: promoFen });
    promoGame.analysis = analysis({
      evals: [0],
      bestMoves: ['a7a8q'],
      assessments: {
        w: [assessment({ ply: 0, uci: 'a7a8q', san: 'a8=Q+', cpl: 900, cls: 'blunder', evalBefore: 800, evalAfter: 0 })],
        b: [],
      },
      summary: { w: colorSummary(1), b: colorSummary(0) },
    });

    const unanalyzed = game({ id: 'no-analysis' });
    const drillAccount = account([missedWinGame, losingGame, tinyErrorGame, promoGame, unanalyzed]);
    const drills = buildMistakeDrills([drillAccount]);
    expect(drills).toHaveLength(1);
    expect(drills[0].id).toContain('missed-win:2');
    expect(drills[0].personal?.missedWin).toBe(true);
    expect(drills[0].themes).toContain('missedWin');
    expect(drills[0].solution).toEqual(['d2d4']);
    expect(analyzedGameCount([drillAccount])).toBe(4);
    expect(analyzedGameCount([account([unanalyzed])])).toBe(0);
  });

  it('deduplicates repeated positions, respects the cap and skips missing analysis', () => {
    const moves = ['f3', 'e5', 'g4', 'Qh4#'];
    const games: StoredGame[] = [];
    for (let i = 0; i < 30; i++) {
      const g = game({ id: `dup-${i}`, moves: [], startFen: new Chess().fen(), date: 1000 + i });
      g.analysis = analysis({
        bestMoves: ['e2e4'],
        topMoves: [['e2e4']],
        assessments: {
          w: [assessment({ ply: 0, uci: 'g2g4', san: 'g4', cpl: 400 + i, cls: 'blunder', evalBefore: 10, evalAfter: -300 - i })],
          b: [],
        },
      });
      games.push(g);
    }
    const drills = buildMistakeDrills([account(games)]);
    expect(drills).toHaveLength(1);
    expect(MAX_MISTAKE_DRILLS).toBeGreaterThan(0);

    const second = game({
      id: 'limit-second',
      moves,
      date: 2000,
    });
    second.analysis = analysis({ assessments: { w: [assessment({})], b: [] } });
    const withTwo = buildMistakeDrills([account([games[0], second])], 1);
    expect(withTwo).toHaveLength(1);
    expect(withTwo[0].personal!.cpl).toBe(900);
  });
});
