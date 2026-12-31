import { describe, expect, it } from 'vitest';
import {
  analyzeBreakthroughPositions,
  verifyBreakthroughLines,
  MAX_BREAKTHROUGH_PUZZLES,
} from '../src/lib/breakthroughPuzzles';
import { isLegalSolution, puzzlePrinciple, type TrainerPuzzle } from '../src/lib/puzzleTrainer';
import { applySolverMove, initialSolverState } from '../src/lib/puzzleSolver';
import { replayMoves } from '../src/lib/chess';
import type {
  GameAnalysis,
  MoveAssessment,
  PlayerAccount,
  StoredGame,
} from '../src/types';
import { EMPTY_FILTER, TIME_CLASSES, type GameFilter } from '../src/types';

function game(overrides: Partial<StoredGame> & { id: string }): StoredGame {
  return {
    platform: 'lichess',
    opponent: 'Rival',
    playerColor: 'w',
    result: 'loss',
    date: 1_700_000_000_000,
    timeControl: '300+0',
    timeClass: 'blitz',
    termination: 'resignation',
    moves: ['e4', 'e5'],
    recordId: `rec-${overrides.id}`,
    accountId: 'acc-1',
    importedAt: 1,
    ...overrides,
  };
}

function assessment(overrides: Partial<MoveAssessment>): MoveAssessment {
  return {
    ply: 2,
    uci: 'd1h5',
    san: 'Qh5',
    cpl: 200,
    cls: 'mistake',
    evalBefore: 20,
    evalAfter: -180,
    sacrifice: false,
    ...overrides,
  };
}

function colorSummary(moves: number) {
  return {
    moves,
    acpl: 0,
    accuracy: 100,
    estElo: 1500,
    blunders: 0,
    mistakes: 0,
    inaccuracies: 0,
    brilliants: 0,
    bestMoves: moves,
  };
}

function analysis(overrides: Partial<GameAnalysis>): GameAnalysis {
  return {
    version: 2,
    depth: 8,
    analyzedAt: 1,
    evals: [0, 0, 0, 0, 0, 0, 0, 0],
    bestMoves: ['', '', '', '', '', '', '', ''],
    assessments: { w: [], b: [] },
    summary: { w: colorSummary(4), b: colorSummary(4) },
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

const filter = (overrides: Partial<GameFilter> = {}): GameFilter => ({
  ...EMPTY_FILTER,
  timeClasses: [...TIME_CLASSES],
  ...overrides,
});

const puzzlesOf = (acc: PlayerAccount, gameFilter = filter(), limit?: number): TrainerPuzzle[] =>
  analyzeBreakthroughPositions(acc, gameFilter, limit).puzzles;

const scholarMoves = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
const backtrackMoves = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];

describe('Breakthrough Puzzles analysis', () => {
  it('finds a recurring stuck position with low quality, long think and backtracking signals', () => {
    // 1.Nf3 Nf6 2.Ng1 Ng8: the knight returns to g1 and the start position repeats.
    const replay = replayMoves(backtrackMoves);
    const makeStuckGame = (id: string, cpl: number) => {
      const g = game({
        id,
        moves: backtrackMoves,
        opponent: 'Rival',
        initialClock: 300,
        // White's second turn (ply 2) uses 60 seconds: clocks[0] - clocks[2].
        clocks: [295, 294, 235, 293],
        opening: 'Retreat Opening',
        url: 'https://lichess.org/stuck',
        date: 1_700_000_000_000 + cpl,
      });
      g.analysis = analysis({
        bestMoves: ['g1f3', 'g8f6', 'e2e4', 'e7e5', ''],
        topMoves: [['g1f3'], ['g8f6'], ['e2e4', 'd2d4'], ['e7e5'], []],
        assessments: {
          w: [
            assessment({
              ply: 2,
              uci: 'f3g1',
              san: 'Ng1',
              cpl,
              cls: 'mistake',
              evalBefore: 20,
              evalAfter: -100,
            }),
          ],
          b: [],
        },
      });
      return g;
    };
    const accountData = account([makeStuckGame('stuck-1', 120), makeStuckGame('stuck-2', 180)]);
    const result = analyzeBreakthroughPositions(accountData, filter());

    expect(result.analyzedGames).toBe(2);
    expect(result.puzzles).toHaveLength(1);
    const puzzle = result.puzzles[0];
    expect(puzzle.source).toBe('breakthrough');
    expect(puzzle.tier).toBeNull();
    expect(puzzle.fen).toBe(replay.positions[2]);
    expect(puzzle.side).toBe('w');
    expect(puzzle.breakthrough?.kind).toBe('stalemate');
    expect(puzzle.breakthrough?.frequency).toBe(2);
    expect(puzzle.breakthrough?.patterns).toEqual(
      expect.arrayContaining(['Low move quality', 'Long think', 'Repeated backtracking']),
    );
    expect(puzzle.breakthrough?.explanation).toContain('2 times');
    expect(puzzle.themes).toEqual(expect.arrayContaining(['breakthrough', 'stalemate', 'lowQuality', 'longThink', 'backtracking']));
    expect(puzzle.breakthrough?.opponent).toBe('Rival');
    expect(puzzle.sourceUrl).toBe('https://lichess.org/stuck');
    expect(puzzlePrinciple(puzzle)).toBe('Control the centre');

    // Before engine verification, only the stored best move for the puzzle position is shown.
    expect(puzzle.solution).toEqual(['e2e4']);
    expect(puzzle.san).toEqual(['e4']);
    expect(isLegalSolution(puzzle.fen, puzzle.solution)).toBe(true);
  });

  it('finds slippage points, prefers frequency, and verifies engine continuation lines', async () => {
    // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6 4.Qxf7# (Scholar's Mate line).
    const makeWinToDraw = (id: string, date: number) => {
      const g = game({ id, moves: scholarMoves, date });
      g.analysis = analysis({
        bestMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'h5f7', ''],
        topMoves: [['e2e4'], ['e7e5'], ['g1f3', 'f1c4'], ['b8c6'], ['f1c4'], ['g8f6'], ['h5f7'], []],
        assessments: {
          w: [
            assessment({
              ply: 2,
              uci: 'd1h5',
              san: 'Qh5',
              cpl: 210,
              cls: 'mistake',
              evalBefore: 250,
              evalAfter: 40,
            }),
          ],
          b: [],
        },
      });
      return g;
    };
    const drawToLoss = (() => {
      const g = game({ id: 'draw-to-loss', moves: scholarMoves });
      g.analysis = analysis({
        bestMoves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'g1f3', 'g8f6', 'h5f7', ''],
        topMoves: [['e2e4'], ['e7e5'], ['d1h5'], ['b8c6'], ['g1f3'], ['g8f6'], ['h5f7'], []],
        assessments: {
          w: [
            assessment({
              ply: 4,
              uci: 'f1c4',
              san: 'Bc4',
              cpl: 200,
              cls: 'blunder',
              evalBefore: 0,
              evalAfter: -200,
            }),
          ],
          b: [],
        },
      });
      return g;
    })();

    const result = analyzeBreakthroughPositions(
      account([makeWinToDraw('slip-1', 1000), makeWinToDraw('slip-2', 2000), drawToLoss]),
      filter(),
    );

    expect(result.puzzles.length).toBeGreaterThanOrEqual(2);
    const first = result.puzzles[0];
    expect(first.breakthrough?.kind).toBe('slippage');
    expect(first.breakthrough?.patterns).toContain('Win to draw');
    expect(first.breakthrough?.frequency).toBe(2);
    expect(first.breakthrough?.explanation).toContain('winning');
    expect(first.breakthrough?.explanation).toContain('level');
    expect(first.fen).toBe(replayMoves(scholarMoves).positions[2]);
    expect(first.solution).toEqual(['g1f3']);
    expect(first.san).toEqual(['Nf3']);
    expect(isLegalSolution(first.fen, first.solution)).toBe(true);
    expect(puzzlePrinciple(first)).toBe('Development');
    expect(puzzlePrinciple({ fen: first.fen, solution: [] })).toBeNull();
    expect(puzzlePrinciple({ fen: first.fen, solution: ['e2e5'] })).toBeNull();
    // Black to move at fullmove 9 is ply 18, which is still an opening move.
    const blackToMove = (fullmove: number) => `1n2k3/8/8/8/8/8/8/4K3 b - - 0 ${fullmove}`;
    expect(puzzlePrinciple({ fen: blackToMove(9), solution: ['b8c6'] })).toBe('Development');
    // At fullmove 10, the same move is ply 20, which is no longer an opening move.
    expect(puzzlePrinciple({ fen: blackToMove(10), solution: ['b8c6'] })).toBe('Control the centre');

    // Engine analysis from the puzzle position supplies the continuation.
    const [verifiedFirst] = await verifyBreakthroughLines([first], async (fen) => {
      expect(fen).toBe(first.fen);
      return ['g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1'];
    });
    expect(verifiedFirst.solution).toEqual(['g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1']);
    expect(verifiedFirst.san).toEqual(['Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O']);
    expect(isLegalSolution(verifiedFirst.fen, verifiedFirst.solution)).toBe(true);

    // A multi-move breakthrough puzzle uses the line solver: the opponent answers
    // automatically, then the player must find the next moves in the line.
    const start = initialSolverState(verifiedFirst);
    const move1 = applySolverMove(verifiedFirst, start, 'g1', 'f3');
    expect(move1.solved).toBe(false);
    expect(move1.state.status).toBe('solving');
    expect(move1.state.step).toBe(2);
    const move2 = applySolverMove(verifiedFirst, move1.state, 'f1', 'c4');
    expect(move2.solved).toBe(false);
    expect(move2.state.step).toBe(4);
    const move3 = applySolverMove(verifiedFirst, move2.state, 'e1', 'g1');
    expect(move3.solved).toBe(true);
    expect(move3.state.status).toBe('solved');
    expect(move3.state.feedback).toContain('Nf3 Nc6 Bc4 Nf6 O-O');

    const second = result.puzzles.find((p) => p.breakthrough?.patterns.includes('Draw to loss'));
    expect(second).toBeTruthy();
    expect(second!.breakthrough?.kind).toBe('slippage');
    expect(second!.breakthrough?.evalBefore).toBe(0);
    expect(second!.breakthrough?.evalAfter).toBe(-200);
    expect(second!.solution[0]).toBe('g1f3');
    expect(isLegalSolution(second!.fen, second!.solution)).toBe(true);
  });

  it('uses engine lines from the puzzle position, not stored moves for later game positions', async () => {
    // In the real game White played 2.Ng1. Stored bestMoves[3] is for the actual
    // game position after 2.Ng1, but it is also a legal Black move after 2.e4 in
    // the puzzle position. It must never become part of the puzzle continuation.
    const g = game({
      id: 'wrong-continuation',
      moves: backtrackMoves,
      initialClock: 300,
      clocks: [295, 294, 235, 293],
      opening: 'Retreat Opening',
      url: 'https://lichess.org/stuck',
    });
    g.analysis = analysis({
      bestMoves: ['g1f3', 'g8f6', 'e2e4', 'a7a6', ''],
      topMoves: [['g1f3'], ['g8f6'], ['e2e4', 'd2d4'], ['a7a6'], []],
      assessments: {
        w: [
          assessment({
            ply: 2,
            uci: 'f3g1',
            san: 'Ng1',
            cpl: 160,
            cls: 'blunder',
            evalBefore: 20,
            evalAfter: -80,
          }),
        ],
        b: [],
      },
    });
    const puzzles = puzzlesOf(account([g]));
    expect(puzzles).toHaveLength(1);
    const puzzle = puzzles[0];
    expect(puzzle.fen).toBe(replayMoves(backtrackMoves).positions[2]);
    expect(puzzle.solution).toEqual(['e2e4']);
    expect(puzzle.solution).not.toContain('a7a6');

    const seenFens: string[] = [];
    const [verified] = await verifyBreakthroughLines([puzzle], async (fen) => {
      seenFens.push(fen);
      return ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'e1g1'];
    });
    expect(seenFens).toEqual([puzzle.fen]);
    expect(verified.solution).toEqual(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'e1g1']);
    expect(verified.san).toEqual(['e4', 'e5', 'Bc4', 'Nc6', 'O-O']);
    expect(verified.solution).not.toContain('a7a6');
    expect(isLegalSolution(verified.fen, verified.solution)).toBe(true);

    // A line stops before its first illegal move, even if the engine returns one.
    const [prefix] = await verifyBreakthroughLines([puzzle], async () => ['e2e4', 'a7a6', 'g1f3', 'e2e4']);
    expect(prefix.solution).toEqual(['e2e4', 'a7a6']);
    expect(prefix.san).toEqual(['e4', 'a6']);

    // Bad or failed engine output keeps the single move verified from the puzzle position.
    const [illegalFirst] = await verifyBreakthroughLines([puzzle], async () => ['e7e5', 'e2e4']);
    expect(illegalFirst.solution).toEqual(['e2e4']);
    expect(illegalFirst.san).toEqual(['e4']);
    const [failed] = await verifyBreakthroughLines([puzzle], async () => {
      throw new Error('engine offline');
    });
    expect(failed.solution).toEqual(['e2e4']);
    expect(failed.san).toEqual(['e4']);
  });

  it('detects declining evaluation sequences and ignores unanalyzed or filtered games', () => {
    const g = game({
      id: 'decline',
      moves: scholarMoves,
      timeClass: 'rapid',
      analysis: undefined,
    });
    g.analysis = analysis({
      bestMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'g1f3', 'g8f6', 'h5f7', ''],
      topMoves: [['e2e4'], ['e7e5'], ['g1f3'], ['b8c6'], ['g1f3'], ['g8f6'], ['h5f7'], []],
      assessments: {
        w: [
          assessment({ ply: 2, uci: 'd1h5', san: 'Qh5', cpl: 70, cls: 'inaccuracy', evalBefore: 130, evalAfter: 60 }),
          assessment({ ply: 4, uci: 'f1c4', san: 'Bc4', cpl: 70, cls: 'inaccuracy', evalBefore: 60, evalAfter: -20 }),
        ],
        b: [],
      },
    });
    const unanalyzed = game({ id: 'no-analysis', moves: backtrackMoves });
    const blitzOnly = puzzlesOf(account([g, unanalyzed]), filter({ timeClasses: ['blitz'] }));
    expect(blitzOnly).toHaveLength(0);

    const result = analyzeBreakthroughPositions(account([g, unanalyzed]), filter({ timeClasses: ['rapid'] }));
    expect(result.analyzedGames).toBe(1);
    expect(result.puzzles.length).toBe(1);
    const puzzle = result.puzzles[0];
    expect(puzzle.breakthrough?.kind).toBe('slippage');
    expect(puzzle.breakthrough?.patterns).toContain('Declining evaluation');
    expect(puzzle.breakthrough?.explanation).toContain('2 consecutive moves');
    expect(puzzle.fen).toBe(replayMoves(scholarMoves).positions[2]);
    expect(isLegalSolution(puzzle.fen, puzzle.solution)).toBe(true);
  });

  it('returns no puzzles when no game has engine analysis and deduplicates repeated positions', () => {
    expect(puzzlesOf(account([game({ id: 'plain' })]))).toEqual([]);
    expect(MAX_BREAKTHROUGH_PUZZLES).toBeGreaterThan(0);

    // The same starting board appears in 20 games. It must become one puzzle.
    const games: StoredGame[] = [];
    for (let i = 0; i < 20; i++) {
      const g = game({
        id: `cap-${i}`,
        moves: ['e4'],
        initialClock: 300,
        clocks: [295],
      });
      g.analysis = analysis({
        bestMoves: ['d2d4', 'e7e5', 'g1f3'],
        topMoves: [['d2d4'], ['e7e5'], ['g1f3']],
        assessments: {
          w: [
            assessment({
              ply: 0,
              uci: 'e2e4',
              san: 'e4',
              cpl: 150 + i,
              cls: 'blunder',
              evalBefore: 0,
              evalAfter: -150 - i,
            }),
          ],
          b: [],
        },
      });
      games.push(g);
    }
    const all = puzzlesOf(account(games), filter(), 3);
    expect(all).toHaveLength(1);
    expect(all[0].breakthrough?.frequency).toBe(20);
    expect(new Set(all.map((p: TrainerPuzzle) => p.id)).size).toBe(all.length);
    expect(all.every((p) => p.source === 'breakthrough')).toBe(true);
    expect(analyzeBreakthroughPositions(account(games), filter(), 0).puzzles).toEqual([]);
  });

  it('does not count a direct slip twice when it starts a declining sequence', () => {
    const g = game({ id: 'direct-and-decline', moves: scholarMoves });
    g.analysis = analysis({
      bestMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'g1f3', 'g8f6', 'h5f7', ''],
      topMoves: [['e2e4'], ['e7e5'], ['g1f3'], ['b8c6'], ['g1f3'], ['g8f6'], ['h5f7'], []],
      assessments: {
        w: [
          assessment({ ply: 2, uci: 'd1h5', san: 'Qh5', cpl: 210, cls: 'mistake', evalBefore: 250, evalAfter: 40 }),
          assessment({ ply: 4, uci: 'f1c4', san: 'Bc4', cpl: 200, cls: 'blunder', evalBefore: 0, evalAfter: -200 }),
        ],
        b: [],
      },
    });
    const puzzles = puzzlesOf(account([g]));
    expect(puzzles).toHaveLength(2);
    for (const puzzle of puzzles) {
      expect(puzzle.breakthrough?.frequency).toBe(1);
      expect(puzzle.breakthrough?.patterns).not.toContain('Declining evaluation');
    }
    expect(puzzles.map((p) => p.breakthrough?.patterns[0]).sort()).toEqual(['Draw to loss', 'Win to draw']);
  });
});
