import { describe, expect, it } from 'vitest';
import { replayMoves } from '../src/lib/chess';
import { buildDeepReview, deepErrorClassFor } from '../src/lib/review';
import type { GameAnalysis, MoveAssessment, MoveClass } from '../src/types';

const SHUFFLE = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
const MOVES = Array.from({ length: 6 }, () => SHUFFLE).flat();

function makeAnalysis(): GameAnalysis {
  const replay = replayMoves(MOVES);
  const whitePlies = replay.moves.map((move, index) => (move.color === 'w' ? index : -1)).filter((index) => index >= 0);
  const w: MoveAssessment[] = whitePlies.map((ply) => {
    const move = replay.moves[ply];
    const uci = `${move.from}${move.to}`;
    if (ply === 16) {
      return { ply, uci, san: move.san, cpl: 320, cls: 'blunder', evalBefore: 20, evalAfter: -300, sacrifice: false };
    }
    if (ply === 22) {
      return { ply, uci, san: move.san, cpl: 80, cls: 'inaccuracy', evalBefore: 20, evalAfter: -60, sacrifice: false };
    }
    return { ply, uci, san: move.san, cpl: 0, cls: 'best', evalBefore: 20, evalAfter: 20, sacrifice: false };
  });
  const bestMoves = Array.from({ length: MOVES.length }, () => '');
  bestMoves[16] = 'd2d4';
  bestMoves[20] = 'g1f3';
  bestMoves[22] = 'e2e4';
  const topMoves: string[][] = Array.from({ length: MOVES.length }, () => []);
  // 12. Ng1 lost 0.8 pawns, but the existing review classifier lists it in the
  // engine top 5. The Deep Review must still keep it out of the strong points.
  topMoves[22] = ['f3g1', 'e2e4', 'd2d4', 'b1c3', 'c2c4'];
  return {
    version: 2,
    depth: 10,
    analyzedAt: 1,
    evals: [],
    bestMoves,
    topMoves,
    assessments: { w, b: [] },
    summary: {
      w: { moves: w.length, acpl: 32, accuracy: 90, estElo: 1800, blunders: 1, mistakes: 0, inaccuracies: 0, brilliants: 0, bestMoves: 11 },
      b: { moves: 0, acpl: 0, accuracy: 0, estElo: 400, blunders: 0, mistakes: 0, inaccuracies: 0, brilliants: 0, bestMoves: 0 },
    },
  };
}

describe('deep review error grading', () => {
  const make = (cpl: number, evalBefore: number, evalAfter: number, cls: MoveClass = 'good'): MoveAssessment => ({
    ply: 0,
    uci: 'e2e4',
    san: 'e4',
    cpl,
    cls,
    evalBefore,
    evalAfter,
    sacrifice: false,
  });

  it('grades blunders, mistakes, misses and inaccuracies from the raw engine loss', () => {
    expect(deepErrorClassFor(make(320, 20, -300), 'mistake')).toBe('blunder');
    expect(deepErrorClassFor(make(260, 300, 40), 'blunder')).toBe('blunder');
    expect(deepErrorClassFor(make(240, 300, 40), 'mistake')).toBe('blunder');
    expect(deepErrorClassFor(make(200, 300, 40), 'mistake')).toBe('mistake');
    expect(deepErrorClassFor(make(120, 20, -100), 'mistake')).toBe('mistake');
    expect(deepErrorClassFor(make(120, 20, -100), 'miss')).toBe('miss');
    expect(deepErrorClassFor(make(80, 20, -60), 'miss')).toBe('miss');
    expect(deepErrorClassFor(make(80, 20, -60), 'excellent')).toBe('inaccuracy');
    expect(deepErrorClassFor(make(40, 20, -20), 'excellent')).toBeNull();
  });

  it('never counts the best move or a brilliancy as an error', () => {
    expect(deepErrorClassFor(make(500, 20, -480, 'best'), 'best')).toBeNull();
    expect(deepErrorClassFor(make(500, 20, -480, 'brilliant'), 'brilliant')).toBeNull();
  });
});

describe('deep review by phase', () => {
  it('splits the game into opening, middlegame and endgame with Elo, mistakes, improvements and strong points', () => {
    const review = buildDeepReview({
      analysis: makeAnalysis(),
      movesSan: MOVES,
      playerColor: 'w',
      botName: 'Club Blend',
      openingName: 'Knight Shuffle',
    });

    expect(review.phases.map((p) => p.phase)).toEqual(['opening', 'middlegame', 'endgame']);
    expect(review.phases.map((p) => p.label)).toEqual(['Opening', 'Middlegame', 'Endgame']);
    expect(review.moves).toBe(12);
    expect(review.elo).toBe(1800);
    expect(review.opening).toBe('Knight Shuffle');

    const [opening, middlegame, endgame] = review.phases;

    expect(opening.moves).toBe(10);
    expect(opening.elo).toBe(2100); // acplToElo(32)
    expect(opening.mistakes).toHaveLength(1);
    expect(opening.mistakes[0]).toMatchObject({ moveLabel: '9. Nf3', cls: 'blunder', bestSan: 'd4' });
    expect(opening.mistakes[0].note).toMatch(/3\.2 pawns/);
    expect(opening.improvements.join(' ')).toMatch(/Study move 9\. Nf3/);
    expect(opening.strengths.length).toBeGreaterThan(0);

    expect(middlegame.moves).toBe(2);
    expect(middlegame.elo).toBe(1950); // acplToElo(40)
    expect(middlegame.mistakes).toHaveLength(1);
    expect(middlegame.mistakes[0]).toMatchObject({ moveLabel: '12. Ng1', cls: 'inaccuracy', bestSan: 'e4' });
    expect(middlegame.mistakes[0].note).toMatch(/0\.8 pawns/);
    expect(middlegame.improvements.join(' ')).toMatch(/Study move 12\. Ng1/);
    expect(middlegame.strengths.length).toBeGreaterThan(0);
    expect(middlegame.strengths.join(' ')).not.toMatch(/No inaccuracies/);
    expect(middlegame.strengths.join(' ')).not.toMatch(/2 of your 2 moves/);

    expect(endgame.moves).toBe(0);
    expect(endgame.elo).toBeNull();
    expect(endgame.accuracy).toBeNull();
    expect(endgame.mistakes).toEqual([]);
    expect(endgame.strengths).toEqual([]);
    expect(endgame.improvements.join(' ')).toMatch(/No moves in this part/);
  });

  it('does not invent ratings when the player has no moves', () => {
    const analysis = makeAnalysis();
    const empty = buildDeepReview({
      analysis: {
        ...analysis,
        assessments: { w: [], b: [] },
        summary: {
          ...analysis.summary,
          w: { ...analysis.summary.w, moves: 0, estElo: 400, accuracy: 0, acpl: 0 },
        },
      },
      movesSan: [],
      playerColor: 'w',
      botName: 'Club Blend',
    });
    expect(empty.moves).toBe(0);
    expect(empty.elo).toBeNull();
    expect(empty.phases.every((p) => p.elo === null && p.mistakes.length === 0 && p.strengths.length === 0)).toBe(true);
  });
});
