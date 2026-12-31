import { describe, expect, it } from 'vitest';
import { replayMoves } from '../src/lib/chess';
import { MOVE_CLASSIFICATION_GUIDE, MOVE_GRADE_THRESHOLDS } from '../src/lib/moveClassification';
import { buildEndgameStats, classifyEndgameType } from '../src/lib/scout/endgame';
import { buildPhaseReport } from '../src/lib/scout/phases';
import type { GameAnalysis, MoveAssessment, MoveClass, StoredGame } from '../src/types';

const SHUFFLE = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];

function movesFor(plies: number): string[] {
  return Array.from({ length: plies / 4 }, () => SHUFFLE).flat();
}

function makeGame(options: {
  id: string;
  playerColor: 'w' | 'b';
  plies: number;
  result: 'win' | 'draw' | 'loss';
  advantageFrom: number;
  analyzed?: boolean;
  oppMistakePly?: number;
}): StoredGame {
  const { id, playerColor, plies, result, advantageFrom, analyzed = true, oppMistakePly } = options;
  const moves = movesFor(plies);
  const replay = replayMoves(moves);
  const pov = Array.from({ length: plies + 1 }, (_, i) => (i >= advantageFrom ? 250 : 0));
  const evals = replay.positions.map((fen, i) => {
    const turn = fen.split(' ')[1];
    return turn === playerColor ? pov[i] : -pov[i];
  });
  const defaultAssessment = (ply: number): MoveAssessment => {
    const move = replay.moves[ply];
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    return {
      ply,
      uci,
      san: move.san,
      cpl: 0,
      cls: 'best' as MoveClass,
      evalBefore: 0,
      evalAfter: 0,
      sacrifice: false,
    };
  };
  const w: MoveAssessment[] = [];
  const b: MoveAssessment[] = [];
  for (let ply = 0; ply < plies; ply++) {
    const a = defaultAssessment(ply);
    if (ply === oppMistakePly) {
      a.cpl = 150;
      a.cls = 'mistake';
      a.evalBefore = 250;
      a.evalAfter = 350;
    }
    if (replay.moves[ply].color === 'w') w.push(a);
    else b.push(a);
  }
  const summary = {
    moves: 0,
    acpl: 0,
    accuracy: 100,
    estElo: 2000,
    blunders: 0,
    mistakes: 0,
    inaccuracies: 0,
    brilliants: 0,
    bestMoves: 0,
  };
  const analysis: GameAnalysis | undefined = analyzed
    ? {
        version: 2,
        depth: 8,
        analyzedAt: 1,
        evals,
        bestMoves: Array.from({ length: plies }, () => ''),
        assessments: { w, b },
        summary: { w: { ...summary }, b: { ...summary } },
      }
    : undefined;
  return {
    id,
    recordId: `acct::${id}`,
    accountId: 'acct',
    platform: 'pgn',
    opponent: 'Rival',
    playerColor,
    result,
    date: Date.UTC(2025, 0, 1),
    timeControl: '300+0',
    timeClass: 'blitz',
    termination: result === 'win' ? 'resignation' : 'draw',
    moves,
    importedAt: 1,
    opening: 'Italian Game',
    eco: 'C50',
    analysis,
  };
}

describe('phase report helpers', () => {
  it('uses shared move-grade thresholds and defines all seven modern grades', () => {
    expect(MOVE_GRADE_THRESHOLDS).toEqual({ inaccuracy: 50, mistake: 100, blunder: 200 });
    expect(MOVE_CLASSIFICATION_GUIDE.map((grade) => grade.key)).toEqual([
      'brilliant',
      'great',
      'best',
      'good',
      'inaccuracy',
      'mistake',
      'blunder',
    ]);
    const guide = Object.fromEntries(MOVE_CLASSIFICATION_GUIDE.map((grade) => [grade.key, grade]));
    expect(guide.brilliant.note).toMatch(/rating/i);
    expect(guide.great.conditions.join(' ')).toMatch(/No other move is equally good/);
    expect(guide.blunder.definition).toMatch(/more than 2\.00 pawns/);
    for (const grade of MOVE_CLASSIFICATION_GUIDE) {
      const text = `${grade.definition} ${grade.conditions.join(' ')} ${grade.note ?? ''}`;
      expect(text).not.toMatch(/\b(often|sometimes|usually|typically)\b/i);
    }
  });

  it('classifies the main endgame piece families', () => {
    expect(classifyEndgameType('8/8/8/4k3/8/8/4K3/7R w - - 0 1')).toBe('mixed'); // only one rook
    expect(classifyEndgameType('8/8/4k3/8/8/4K3/4P3/8 w - - 0 1')).toBe('pawn');
    expect(classifyEndgameType('8/8/4k3/8/8/4K3/4N3/4N3 w - - 0 1')).toBe('minor');
    expect(classifyEndgameType('8/8/4k3/8/8/4K3/4Q3/8 w - - 0 1')).toBe('queen');
    expect(classifyEndgameType('8/8/4k3/8/8/4K3/4R3/4N3 w - - 0 1')).toBe('mixed');
    expect(classifyEndgameType('8/8/4k3/8/8/4K3/4R3/4r3 w - - 0 1')).toBe('rook');
  });
});

describe('tactical blind spots', () => {
  it('flags a knight fork only when the player’s previous move was a mistake or blunder', () => {
    const moves = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nd4'];
    const replay = replayMoves(moves);
    const summary = {
      moves: 0,
      acpl: 0,
      accuracy: 100,
      estElo: 2000,
      blunders: 0,
      mistakes: 0,
      inaccuracies: 0,
      brilliants: 0,
      bestMoves: 0,
    };
    const assess = (ply: number, cpl: number, cls: MoveClass): MoveAssessment => {
      const move = replay.moves[ply];
      return {
        ply,
        uci: `${move.from}${move.to}${move.promotion ?? ''}`,
        san: move.san,
        cpl,
        cls,
        evalBefore: 20,
        evalAfter: 20 - cpl,
        sacrifice: false,
      };
    };
    const makeForkGame = (playerCpl: number, cls: MoveClass): StoredGame => ({
      id: 'fork',
      recordId: 'acct::fork',
      accountId: 'acct',
      platform: 'pgn',
      opponent: 'Rival',
      playerColor: 'w',
      result: 'win',
      date: Date.UTC(2025, 0, 1),
      timeControl: '300+0',
      timeClass: 'blitz',
      termination: 'resignation',
      moves,
      importedAt: 1,
      opening: 'Italian Game',
      eco: 'C50',
      analysis: {
        version: 2,
        depth: 8,
        analyzedAt: 1,
        evals: [],
        bestMoves: moves.map(() => ''),
        assessments: {
          w: [assess(0, 0, 'best'), assess(2, 0, 'best'), assess(4, playerCpl, cls)],
          b: [assess(1, 0, 'best'), assess(3, 0, 'best'), assess(5, 0, 'best')],
        },
        summary: { w: { ...summary }, b: { ...summary } },
      },
    });

    const withError = buildPhaseReport([makeForkGame(150, 'mistake')]);
    const opening = withError.phases.find((phase) => phase.phase === 'opening')!;
    const fork = opening.tactics.blindSpots.find((spot) => spot.key === 'knight-fork');
    expect(fork?.count).toBe(1);
    expect(fork?.examples[0]).toMatchObject({ moveLabel: '3. Bb5', evalBefore: 20, evalAfter: -130 });
    expect(fork?.examples[0].note).toMatch(/Allowed a knight fork: Mistake/);

    const withoutError = buildPhaseReport([makeForkGame(0, 'best')]);
    const cleanOpening = withoutError.phases.find((phase) => phase.phase === 'opening')!;
    expect(cleanOpening.tactics.blindSpots.some((spot) => spot.key === 'knight-fork')).toBe(false);
  });
});

describe('endgame conversion rate', () => {
  const games: StoredGame[] = [
    makeGame({ id: 'clean-white', playerColor: 'w', plies: 40, result: 'win', advantageFrom: 24 }),
    makeGame({
      id: 'short-white',
      playerColor: 'w',
      plies: 28,
      result: 'win',
      advantageFrom: 25,
      oppMistakePly: 25,
    }),
    makeGame({ id: 'clean-black', playerColor: 'b', plies: 40, result: 'win', advantageFrom: 24 }),
    makeGame({ id: 'failed-draw', playerColor: 'w', plies: 28, result: 'draw', advantageFrom: 25 }),
    makeGame({ id: 'unanalyzed', playerColor: 'w', plies: 40, result: 'win', advantageFrom: 24, analyzed: false }),
  ];
  const stats = buildEndgameStats(games);

  it('excludes unanalyzed games and splits conversion by colour', () => {
    expect(stats.analyzedGames).toBe(4);
    expect(stats.upGames).toBe(4);
    expect(stats.upWins).toBe(3);
    expect(stats.conversionPct).toBeCloseTo(75, 10);
    expect(stats.byColor.w.analyzedGames).toBe(3);
    expect(stats.byColor.w.winAdvGames).toBe(3);
    expect(stats.byColor.w.wins).toBe(2);
    expect(stats.byColor.w.conversionPct).toBeCloseTo((2 / 3) * 100, 10);
    expect(stats.byColor.b.analyzedGames).toBe(1);
    expect(stats.byColor.b.winAdvGames).toBe(1);
    expect(stats.byColor.b.wins).toBe(1);
    expect(stats.byColor.b.conversionPct).toBe(100);
  });

  it('separates clean conversions from short or interrupted wins and flags opponent collapses', () => {
    expect(stats.cleanWins).toBe(2);
    expect(stats.immediateWins).toBe(1);
    expect(stats.opponentAssistedWins).toBe(1);
    expect(stats.byColor.w.cleanWins).toBe(1);
    expect(stats.byColor.w.immediateWins).toBe(1);
    expect(stats.byColor.b.cleanWins).toBe(1);
    expect(stats.byColor.b.immediateWins).toBe(0);
  });

  it('counts failed conversions and names the failure type', () => {
    expect(stats.failedConversions).toBe(1);
    expect(stats.upDraws).toBe(1);
    expect(stats.failures).toHaveLength(1);
    expect(stats.failures[0]).toMatchObject({ key: 'technique', count: 1 });
    const cleanExample = stats.conversionExamples.find((example) => example.gameRecordId === 'acct::clean-white');
    expect(cleanExample?.reachedLabel).toBe('12... Ng8');
    expect(cleanExample?.note).toMatch(/Clean conversion: held at least \+2\.00 for 5 player moves/);
    const shortExample = stats.conversionExamples.find((example) => example.gameRecordId === 'acct::short-white');
    expect(shortExample?.note).toMatch(/Short conversion/);
    expect(shortExample?.note).toMatch(/opponent made a mistake or blunder/);
  });
});
