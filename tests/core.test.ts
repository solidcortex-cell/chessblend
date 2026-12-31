import { describe, expect, it } from 'vitest';
import {
  acplToElo,
  assessFromEvaluations,
  classifyMove,
  evalBarWhitePercent,
  evalForWhite,
  moveAccuracy,
  summarizeGameElo,
  summarizeWeightedElo,
  winPercentFromCp,
} from '../src/lib/analysis';
import { materialBalance, parseClock, parseTimeControl, phaseForPly, replayMoves, seeGain, timeClassFromSeconds } from '../src/lib/chess';
import type { ColorAnalysis, GameAnalysis, StoredGame } from '../src/types';

function colorSummary(estElo: number, moves = 30): ColorAnalysis {
  return { moves, acpl: 60, accuracy: 80, estElo, blunders: 2, mistakes: 3, inaccuracies: 4, brilliants: 0, bestMoves: 18 };
}

function analyzedGame(
  id: string,
  whiteElo: number,
  blackElo: number,
  overrides: Partial<StoredGame> = {},
): StoredGame {
  const analysis = {
    version: 2,
    depth: 8,
    analyzedAt: 1,
    evals: [0, 0],
    bestMoves: ['', ''],
    assessments: { w: [], b: [] },
    summary: { w: colorSummary(whiteElo), b: colorSummary(blackElo) },
  } as unknown as GameAnalysis;
  return {
    id,
    recordId: `acct::${id}`,
    accountId: 'acct',
    platform: 'pgn',
    opponent: 'Opponent ' + id,
    playerColor: 'w',
    playerRating: 1000,
    opponentRating: 1000,
    result: 'win',
    date: 0,
    timeControl: '300+0',
    timeClass: 'blitz',
    termination: 'resignation',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'],
    ucis: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'],
    importedAt: 1,
    analysis,
    ...overrides,
  };
}

describe('acplToElo', () => {
  it('maps average centipawn loss to a rounded Elo estimate', () => {
    expect(acplToElo(0)).toBe(2900);
    expect(acplToElo(50)).toBe(1750); // 2900 * e^-0.5 = 1759.0 -> nearest 50
    expect(acplToElo(100)).toBe(1050); // 2900 * e^-1 = 1067.0 -> nearest 50
    expect(acplToElo(200)).toBe(400);
    expect(acplToElo(500)).toBe(400); // floor
    expect(acplToElo(-25)).toBe(2900); // negative input clamps to 0
  });

  it('is monotonic non-increasing across the range', () => {
    let previous = Infinity;
    for (let acpl = 0; acpl <= 500; acpl += 5) {
      const elo = acplToElo(acpl);
      expect(elo).toBeLessThanOrEqual(previous);
      expect(elo).toBeGreaterThanOrEqual(400);
      expect(elo).toBeLessThanOrEqual(2900);
      expect(elo % 50).toBe(0);
      previous = elo;
    }
  });
});

describe('move accuracy and classification', () => {
  it('gives 100% accuracy for no win-percent drop and 0% for a huge drop', () => {
    expect(winPercentFromCp(0)).toBeCloseTo(50, 6);
    expect(moveAccuracy(50, 50)).toBeCloseTo(100, 3);
    expect(moveAccuracy(500, -900)).toBeGreaterThanOrEqual(0);
    expect(moveAccuracy(500, -900)).toBeLessThan(5);
    expect(moveAccuracy(100, 0)).toBeGreaterThan(moveAccuracy(100, -300));
  });

  it('converts side-to-move evaluations to White and shows both colours on the bar', () => {
    expect(evalForWhite(45, 'w')).toBe(45);
    expect(evalForWhite(-45, 'b')).toBe(45);
    expect(evalForWhite(80, 'b')).toBe(-80);
    expect(evalBarWhitePercent(0)).toBeCloseTo(50, 6);
    expect(evalBarWhitePercent(100)).toBeGreaterThan(50);
    expect(evalBarWhitePercent(-100)).toBeLessThan(50);
    expect(evalBarWhitePercent(100) + evalBarWhitePercent(-100)).toBeCloseTo(100, 6);
  });

  it('credits accuracy to Black first when a game starts from a Black-to-move FEN', () => {
    const startFen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1';
    const replay = replayMoves(['Kd7', 'Kf2'], startFen);
    const { assessments } = assessFromEvaluations(replay, [0, 0, 0], ['', '', '']);
    expect(assessments.b.map((a) => a.san)).toEqual(['Kd7']);
    expect(assessments.w.map((a) => a.san)).toEqual(['Kf2']);
  });

  it('classifies moves by centipawn loss with best override', () => {
    expect(classifyMove(0, true)).toBe('best');
    expect(classifyMove(0, false)).toBe('excellent');
    expect(classifyMove(20, false)).toBe('excellent');
    expect(classifyMove(21, false)).toBe('good');
    expect(classifyMove(50, false)).toBe('good');
    expect(classifyMove(100, false)).toBe('inaccuracy');
    expect(classifyMove(200, false)).toBe('mistake');
    expect(classifyMove(201, false)).toBe('blunder');
  });
});

describe('estimated Elo from engine analysis only', () => {
  it('averages each analyzed game equally and ignores ratings and dates', () => {
    const games = [
      analyzedGame('a', 1000, 2900, { playerRating: 2900, opponentRating: 2900, date: Date.UTC(2010, 0, 1) }),
      analyzedGame('b', 1000, 2000, { playerRating: 500, opponentRating: 900, date: Date.UTC(2015, 0, 1), playerColor: 'b' }),
      analyzedGame('c', 1500, 1400, { playerRating: 1200, opponentRating: 2500, date: Date.UTC(2026, 0, 1) }),
      analyzedGame('unanalyzed', 2900, 2900, { analysis: undefined }),
    ];
    const summary = summarizeGameElo(games);
    expect(summary).not.toBeNull();
    expect(summary!.games).toBe(3);
    expect(summary!.elo).toBeCloseTo(1500, 10); // equal average of 1000, 2000, 1500

    // Changing account/opponent ratings and game dates must not move the estimate.
    const altered = games.map((g) => ({ ...g, playerRating: 42, opponentRating: 2999, date: 0 }));
    expect(summarizeGameElo(altered)!.elo).toBeCloseTo(summary!.elo, 12);
    expect(summarizeGameElo(altered)!.acpl).toBeCloseTo(summary!.acpl, 12);

    // Color filter uses the selected games only.
    expect(summarizeGameElo(games, 'w')!.games).toBe(2);
    expect(summarizeGameElo(games, 'w')!.elo).toBeCloseTo(1250, 10);
    expect(summarizeGameElo(games, 'b')!.games).toBe(1);
    expect(summarizeGameElo(games, 'b')!.elo).toBeCloseTo(2000, 10);
    expect(summarizeGameElo(games.filter((g) => g.analysis === undefined))).toBeNull();
  });

  it('estimates opening, middlegame and endgame Elo from moves in each phase only', () => {
    const game = analyzedGame('phased', 1500, 1500);
    game.analysis = {
      ...game.analysis!,
      phases: {
        w: {
          opening: { moves: 4, acpl: 20, accuracy: 95, estElo: 2300 },
          middlegame: { moves: 6, acpl: 60, accuracy: 82, estElo: 1650 },
          endgame: { moves: 0, acpl: 0, accuracy: 0, estElo: null },
        },
        b: {
          opening: { moves: 4, acpl: 30, accuracy: 90, estElo: 2000 },
          middlegame: { moves: 6, acpl: 70, accuracy: 80, estElo: 1500 },
          endgame: { moves: 0, acpl: 0, accuracy: 0, estElo: null },
        },
      },
    };
    const summary = summarizeGameElo([game])!;
    expect(summary.elo).toBeCloseTo(1500, 10);
    expect(summary.phases.opening.elo).toBe(2300);
    expect(summary.phases.opening.moves).toBe(4);
    expect(summary.phases.opening.games).toBe(1);
    expect(summary.phases.middlegame.elo).toBe(1650);
    expect(summary.phases.endgame.elo).toBeNull();
    // White gets White's phase values and Black gets Black's.
    expect(summarizeGameElo([{ ...game, playerColor: 'b' }])!.phases.opening.elo).toBe(2000);
    // Site ratings still do not move any phase estimate.
    const altered = { ...game, playerRating: 2900, opponentRating: 100 };
    expect(summarizeGameElo([altered])!.phases.opening.elo).toBe(2300);
  });

  it('rebuilds phase Elo for stored analyses that predate phase summaries', () => {
    const game = analyzedGame('legacy', 1500, 1500);
    const assessment = (ply: number, san: string, uci: string) => ({
      ply, uci, san, cpl: 0, cls: 'best' as const, evalBefore: 20, evalAfter: 20, sacrifice: false,
    });
    game.analysis = {
      ...game.analysis!,
      phases: undefined,
      assessments: {
        w: [assessment(0, 'e4', 'e2e4'), assessment(2, 'Nf3', 'g1f3'), assessment(4, 'Bb5', 'f1b5')],
        b: [assessment(1, 'e5', 'e7e5'), assessment(3, 'Nc6', 'b8c6'), assessment(5, 'a6', 'a7a6')],
      },
    };
    const summary = summarizeGameElo([game])!;
    expect(summary.phases.opening.moves).toBe(3);
    expect(summary.phases.opening.elo).toBe(2900);
    expect(summary.phases.middlegame.elo).toBeNull();
    expect(summary.phases.endgame.elo).toBeNull();
  });

  it('weighted average uses blend weights and skips zero-weight games', () => {
    const a = analyzedGame('a', 1000, 1000);
    const b = analyzedGame('b', 2000, 2000);
    const c = analyzedGame('c', 1600, 1600);
    const weighted = summarizeWeightedElo([
      { game: a, weight: 0.5 },
      { game: b, weight: 0.25 },
      { game: c, weight: 0.25 },
      { game: a, weight: 0 },
    ]);
    expect(weighted!.games).toBe(3);
    expect(weighted!.weight).toBeCloseTo(1, 12);
    expect(weighted!.elo).toBeCloseTo(1400, 10); // 500 + 500 + 400
    expect(summarizeWeightedElo([{ game: a, weight: 0 }])).toBeNull();
  });
});

describe('chess helpers used for evaluation and upside checks', () => {
  it('computes static exchange gain in pawn units for free and defended targets', () => {
    // White pawn on e4 can take a hanging black knight on d5: 3 pawns.
    expect(seeGain('4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1', 'd5')).toBe(3);
    // Same knight is defended by c6 pawn: N for P, then P recaptures = 3 - 1.
    expect(seeGain('4k3/8/2p5/3n4/2P5/8/8/4K3 w - - 0 1', 'd5')).toBe(2);
    // A pawn defended by a pawn cannot be won profitably by a pawn.
    expect(seeGain('4k3/8/2p5/3p4/4P3/8/8/4K3 w - - 0 1', 'd5')).toBe(0);
  });

  it('marks a sound material sacrifice as a brilliant move only when evaluation and loss qualify', () => {
    // 1.e4 e5 2.Nf3 Nc6 3.Nxe5?! gives up the knight for a pawn (seeGain = 3 pawns for Black).
    const replay = replayMoves(['e4', 'e5', 'Nf3', 'Nc6', 'Nxe5']);
    // Evals are from the side-to-move's point of view: white is +50 before 3.Nxe5,
    // and Black to move is -150 after it, so White's post-move view is +150 with 0 CPL.
    const { assessments } = assessFromEvaluations(replay, [0, 0, 0, 0, 50, -150], ['', '', '', '', '', '']);
    const sac = assessments.w.find((a) => a.san === 'Nxe5')!;
    expect(sac).toBeTruthy();
    expect(sac.sacrifice).toBe(true);
    expect(sac.cpl).toBe(0);
    expect(sac.evalAfter).toBe(150);
    expect(sac.cls).toBe('brilliant');

    // The same move with a losing evaluation is not brilliant (still counted as a sacrifice).
    const bad = assessFromEvaluations(replay, [0, 0, 0, 0, 50, 100], ['', '', '', '', '', '']);
    const badSac = bad.assessments.w.find((a) => a.san === 'Nxe5')!;
    expect(badSac.sacrifice).toBe(true);
    expect(badSac.cpl).toBe(150); // 50 cp before minus (-100 cp) after
    expect(badSac.evalAfter).toBe(-100);
    expect(badSac.cls).toBe('mistake');
    expect(badSac.cls).not.toBe('brilliant');

    // A quiet non-sacrifice with 0 CPL is never labelled brilliant.
    const quiet = assessFromEvaluations(replayMoves(['e4', 'e5', 'Nf3', 'Nc6']), [0, 0, 0, 0, 50], ['', '', '', '', '']);
    expect(quiet.assessments.w.every((a) => a.cls !== 'brilliant')).toBe(true);
    expect(quiet.assessments.w.every((a) => a.sacrifice === false)).toBe(true);
  });

  it('parses clocks and time controls', () => {
    expect(parseClock('0:04:37')).toBe(277);
    expect(parseClock('00:00:12.4')).toBeCloseTo(12.4, 5);
    expect(parseClock('nonsense')).toBeNull();
    expect(parseTimeControl('300+3')).toMatchObject({ initial: 300, increment: 3, timeClass: 'blitz' });
    expect(parseTimeControl('600+0').timeClass).toBe('rapid');
    expect(timeClassFromSeconds(60, 0)).toBe('bullet');
    expect(timeClassFromSeconds(300, 3)).toBe('blitz');
  });

  it('uses material to classify phase boundaries', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(phaseForPly(start, 0)).toBe('opening');
    expect(materialBalance(start)).toBe(0);
    const endgame = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    expect(phaseForPly(endgame, 30)).toBe('endgame');
  });
});
