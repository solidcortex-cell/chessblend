import { describe, expect, it } from 'vitest';
import { buildChessWrapped, wrappedGamesFor, wrappedMoveLabel } from '../src/lib/wrapped';
import type { GameAnalysis, GameFilter, MoveAssessment, PlayerAccount, StoredGame } from '../src/types';
import { EMPTY_FILTER, TIME_CLASSES } from '../src/types';

const filter: GameFilter = { ...EMPTY_FILTER, timeClasses: [...TIME_CLASSES] };

function summary() {
  return {
    moves: 2,
    acpl: 30,
    accuracy: 82,
    estElo: 1500,
    blunders: 1,
    mistakes: 0,
    inaccuracies: 0,
    brilliants: 0,
    bestMoves: 1,
  };
}

function makeGame(overrides: Partial<StoredGame> = {}): StoredGame {
  return {
    id: 'g1',
    recordId: 'r1',
    accountId: 'a1',
    platform: 'chesscom',
    opponent: 'Opponent',
    playerColor: 'w',
    result: 'win',
    date: Date.UTC(2025, 0, 10),
    timeControl: '300',
    timeClass: 'blitz',
    termination: 'checkmate',
    moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7#'],
    importedAt: 1,
    opening: 'Italian Game',
    eco: 'C50',
    opponentRating: 1700,
    playerRating: 1400,
    ...overrides,
  };
}

function makeAnalysis(
  playerColor: 'w' | 'b',
  evals: number[],
  assessments: MoveAssessment[],
  accuracy = 82,
  acpl = 30,
): GameAnalysis {
  const custom = { ...summary(), accuracy, acpl };
  return {
    version: 1,
    depth: 8,
    analyzedAt: 1,
    evals,
    bestMoves: evals.map(() => ''),
    assessments: {
      w: playerColor === 'w' ? assessments : [],
      b: playerColor === 'b' ? assessments : [],
    },
    summary: {
      w: playerColor === 'w' ? custom : summary(),
      b: playerColor === 'b' ? custom : summary(),
    },
  };
}

function makeAccount(games: StoredGame[]): PlayerAccount {
  return {
    id: 'a1',
    platform: 'chesscom',
    username: 'tester',
    displayName: 'Tester',
    importedAt: 1,
    updatedAt: 1,
    games,
    counts: { imported: games.length, skipped: 0, duplicates: 0, variantsSkipped: 0 },
  };
}

describe('Chess Wrapped report', () => {
  it('formats wrapped move labels from 0-based plies', () => {
    expect(wrappedMoveLabel(0, 'e4')).toBe('1. e4');
    expect(wrappedMoveLabel(21, 'Qxb2')).toBe('11... Qxb2');
    expect(wrappedMoveLabel(20, 'Qxh7+')).toBe('11. Qxh7+');
  });

  it('finds the comeback, upset, nemesis, costliest mistake and performance metric', () => {
    const blunder: MoveAssessment = {
      ply: 2,
      uci: 'd1h5',
      san: 'Qh5',
      cpl: 450,
      cls: 'blunder',
      evalBefore: 150,
      evalAfter: -300,
      sacrifice: false,
    };
    const goodMove: MoveAssessment = {
      ply: 0,
      uci: 'e2e4',
      san: 'e4',
      cpl: 0,
      cls: 'best',
      evalBefore: 20,
      evalAfter: 20,
      sacrifice: false,
    };
    // White POV at position 1 is -300 (evals[1] is from Black's view, +300).
    const giant = makeGame({
      id: 'g1',
      recordId: 'r1',
      opponent: 'Giant',
      opponentRating: 1700,
      playerRating: 1400,
      result: 'win',
      opening: 'Italian Game',
      analysis: makeAnalysis('w', [20, 300, 150, -100, -50, -10000], [goodMove, blunder]),
    });
    const nemesis1 = makeGame({
      id: 'g2',
      recordId: 'r2',
      opponent: 'Nemesis',
      opponentRating: 1650,
      playerRating: 1500,
      playerColor: 'b',
      result: 'loss',
      opening: 'Sicilian Defense',
      date: Date.UTC(2025, 1, 10),
    });
    const nemesis2 = makeGame({
      id: 'g3',
      recordId: 'r3',
      opponent: 'Nemesis',
      opponentRating: 1650,
      playerRating: 1500,
      playerColor: 'b',
      result: 'loss',
      opening: 'Sicilian Defense',
      date: Date.UTC(2025, 2, 10),
    });
    const report = buildChessWrapped(makeAccount([giant, nemesis1, nemesis2]), filter);

    expect(report.playerName).toBe('Tester');
    expect(report.gameCount).toBe(3);
    expect(report.wins).toBe(1);
    expect(report.losses).toBe(2);
    expect(report.firstDate).toBeLessThan(report.lastDate!);
    expect(report.topTimeClass).toBe('blitz');

    // Personality and identity.
    expect(report.personality.archetype.name.length).toBeGreaterThan(3);
    expect(report.personality.evidence).toHaveLength(3);
    expect(report.identity.title.length).toBeGreaterThan(4);
    expect(report.identity.summary).toMatch(/You are/);
    expect(report.identity.traits.length).toBeGreaterThanOrEqual(3);

    // Comeback: 300 cp down against Giant, still won.
    expect(report.comeback).not.toBeNull();
    expect(report.comeback!.opponent).toBe('Giant');
    expect(report.comeback!.deficitCp).toBe(300);
    expect(report.comeback!.result).toBe('win');

    // Upset: beat a player rated 300 points higher.
    expect(report.upset).not.toBeNull();
    expect(report.upset!.opponent).toBe('Giant');
    expect(report.upset!.ratingGap).toBe(300);
    expect(report.upset!.playerRating).toBe(1400);
    expect(report.upset!.opponentRating).toBe(1700);

    // Nemesis: opponent with two losses and the worst-scoring opening.
    expect(report.nemesis.opponent).not.toBeNull();
    expect(report.nemesis.opponent!.opponent).toBe('Nemesis');
    expect(report.nemesis.opponent!.games).toBe(2);
    expect(report.nemesis.opponent!.scorePct).toBe(0);
    expect(report.nemesis.opening).not.toBeNull();
    expect(report.nemesis.opening!.name).toMatch(/Sicilian/);
    expect(report.nemesis.opening!.games).toBe(2);

    // Most expensive mistake: the 450 cp blunder in the Giant game.
    expect(report.mistake).not.toBeNull();
    expect(report.mistake!.opponent).toBe('Giant');
    expect(report.mistake!.san).toBe('Qh5');
    expect(report.mistake!.moveLabel).toBe('2. Qh5');
    expect(report.mistake!.cls).toBe('blunder');
    expect(report.mistake!.cpl).toBe(450);
    expect(report.mistake!.evalBefore).toBe(150);
    expect(report.mistake!.evalAfter).toBe(-300);

    // Performance metric uses the analyzed parts and stays in 0..100.
    expect(report.performance.usedAnalysis).toBe(true);
    expect(report.performance.score).toBeGreaterThanOrEqual(0);
    expect(report.performance.score).toBeLessThanOrEqual(100);
    expect(report.performance.grade.length).toBeGreaterThan(0);
    expect(report.performance.title.length).toBeGreaterThan(0);
    expect(report.performance.summary).toMatch(/weighted score from 6 parts/);
    // White/Black accuracy splits: only the White game is analyzed in this sample.
    expect(report.performance.white.accuracy).toBe(82);
    expect(report.performance.white.analyzedGames).toBe(1);
    expect(report.performance.white.acpl).toBe(30);
    expect(report.performance.black.games).toBe(2);
    expect(report.performance.black.analyzedGames).toBe(0);
    expect(report.performance.black.accuracy).toBeNull();
    expect(report.performance.accuracy).toBe(82);
    expect(report.performance.acpl).toBe(30);
    expect(report.performance.analyzedGames).toBe(1);
    expect(report.performance.analyzedMoves).toBe(2);
    expect(report.performance.bestMoveRate).toBe(50);
    expect(report.performance.estElo).toBe(1500);
    // Detailed breakdown: only White is analyzed, so White carries the full 20% colour weight.
    expect(report.performance.components).toHaveLength(6);
    expect(report.performance.components.reduce((sum, c) => sum + c.weightPct, 0)).toBe(100);
    const whitePart = report.performance.components.find((c) => c.key === 'white-accuracy');
    expect(whitePart?.value).toBe('82%');
    expect(whitePart?.weightPct).toBe(20);
    expect(report.performance.components.find((c) => c.key === 'black-accuracy')).toBeUndefined();
    const pointsSum = report.performance.components.reduce((sum, c) => sum + c.points, 0);
    expect(Math.abs(pointsSum - report.performance.score)).toBeLessThanOrEqual(1);
    expect(report.performance.highlights.length).toBeGreaterThanOrEqual(2);
    expect(report.performance.methodology.length).toBeGreaterThanOrEqual(5);
  });

  it('reports separate average accuracy for White and Black games', () => {
    const whiteGame = makeGame({
      id: 'w1',
      recordId: 'rw1',
      playerColor: 'w',
      opponent: 'White Opponent',
      result: 'win',
      analysis: makeAnalysis('w', [20, 20, 10], [], 80, 20),
    });
    const blackGame = makeGame({
      id: 'b1',
      recordId: 'rb1',
      playerColor: 'b',
      opponent: 'Black Opponent',
      result: 'loss',
      date: Date.UTC(2025, 3, 10),
      analysis: makeAnalysis('b', [20, 20, 10], [], 60, 40),
    });
    const report = buildChessWrapped(makeAccount([whiteGame, blackGame]), filter);
    const p = report.performance;
    expect(p.white.accuracy).toBe(80);
    expect(p.white.acpl).toBe(20);
    expect(p.black.accuracy).toBe(60);
    expect(p.black.acpl).toBe(40);
    expect(p.accuracy).toBe(70);
    expect(p.acpl).toBe(30);
    expect(p.analyzedGames).toBe(2);
    expect(p.white.games).toBe(1);
    expect(p.black.games).toBe(1);
    expect(p.white.scorePct).toBe(100);
    expect(p.black.scorePct).toBe(0);
    expect(p.components).toHaveLength(7);
    expect(p.components.reduce((sum, c) => sum + c.weightPct, 0)).toBe(100);
    expect(p.components.find((c) => c.key === 'white-accuracy')?.value).toBe('80%');
    expect(p.components.find((c) => c.key === 'black-accuracy')?.value).toBe('60%');
    expect(p.components.find((c) => c.key === 'white-accuracy')?.weightPct).toBe(10);
    expect(p.components.find((c) => c.key === 'black-accuracy')?.weightPct).toBe(10);
    expect(p.highlights.some((line) => /sharper with White/.test(line))).toBe(true);
  });

  it('filters Wrapped games by time control and by the most recent game count', () => {
    const games = [
      makeGame({ id: 'old', recordId: 'old', timeClass: 'rapid', date: Date.UTC(2025, 0, 1) }),
      makeGame({ id: 'new', recordId: 'new', timeClass: 'blitz', date: Date.UTC(2025, 5, 1) }),
      makeGame({ id: 'mid', recordId: 'mid', timeClass: 'bullet', date: Date.UTC(2025, 2, 1) }),
    ];
    const account = makeAccount(games);

    const rapid = wrappedGamesFor(account, filter, { timeControl: 'rapid' });
    expect(rapid.map((g) => g.recordId)).toEqual(['old']);

    const latestTwo = wrappedGamesFor(account, filter, { gameLimit: 2 });
    expect(latestTwo.map((g) => g.recordId)).toEqual(['new', 'mid']);

    const combined = wrappedGamesFor(account, filter, { timeControl: 'blitz', gameLimit: 1 });
    expect(combined.map((g) => g.recordId)).toEqual(['new']);

    const report = buildChessWrapped(account, filter, { timeControl: 'rapid', gameLimit: 10 });
    expect(report.gameCount).toBe(1);
    expect(report.topTimeClass).toBe('rapid');
  });

  it('does not name a nemesis when repeated rivals and openings never troubled the player', () => {
    const win1 = makeGame({ id: 'w1', recordId: 'rw1', opponent: 'Rival', result: 'win', opening: 'Italian Game' });
    const win2 = makeGame({
      id: 'w2',
      recordId: 'rw2',
      opponent: 'Rival',
      result: 'win',
      opening: 'Italian Game',
      date: Date.UTC(2025, 3, 10),
    });
    const report = buildChessWrapped(makeAccount([win1, win2]), filter);
    expect(report.nemesis.opponent).toBeNull();
    expect(report.nemesis.opening).toBeNull();
  });

  it('uses a results-only metric and returns empty moments when data is missing', () => {
    const win = makeGame({ id: 'g1', recordId: 'r1', opponent: 'Equal', opponentRating: 1500, playerRating: 1500, result: 'win' });
    const loss = makeGame({ id: 'g2', recordId: 'r2', opponent: 'Equal', opponentRating: 1500, playerRating: 1500, result: 'loss' });
    const report = buildChessWrapped(makeAccount([win, loss]), filter);

    expect(report.comeback).toBeNull();
    expect(report.mistake).toBeNull();
    expect(report.upset).toBeNull();
    expect(report.performance.usedAnalysis).toBe(false);
    expect(report.performance.summary).toMatch(/results-only/i);
    expect(report.performance.components).toHaveLength(3);
    expect(report.performance.components.reduce((sum, c) => sum + c.weightPct, 0)).toBe(100);
    expect(report.performance.components.some((c) => c.key === 'accuracy')).toBe(false);
    expect(report.performance.accuracy).toBeNull();
    expect(report.performance.acpl).toBeNull();
    expect(report.performance.white.accuracy).toBeNull();
    expect(report.performance.black.accuracy).toBeNull();
    expect(report.performance.score).toBeGreaterThanOrEqual(0);
    expect(report.performance.score).toBeLessThanOrEqual(100);
  });
});
