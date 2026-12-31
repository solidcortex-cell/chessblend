import { describe, expect, it } from 'vitest';
import { replayMoves, moveToUci } from '../src/lib/chess';
import type { GameAnalysis, MoveAssessment, MoveClass } from '../src/types';
import {
  REVIEW_CLASS_INFO,
  REVIEW_CLASS_ORDER,
  buildGameReview,
  classifyReviewMove,
  type ReviewClass,
} from '../src/lib/review';

function assessment(
  ply: number,
  uci: string,
  cls: MoveClass,
  cpl: number,
  evalBefore: number,
  evalAfter: number,
): MoveAssessment {
  const replay = replayMoves(SAFE_MOVES);
  void replay;
  return {
    ply,
    uci,
    san: '',
    cpl,
    cls,
    evalBefore,
    evalAfter,
    sacrifice: cls === 'brilliant',
  };
}

const SAFE_MOVES: string[] = [];

function makeAnalysis(
  assessments: { w: MoveAssessment[]; b: MoveAssessment[] },
  bestMoves: string[],
  topMoves?: string[][],
): GameAnalysis {
  const emptySummary = {
    moves: 0,
    acpl: 0,
    accuracy: 0,
    estElo: 400,
    blunders: 0,
    mistakes: 0,
    inaccuracies: 0,
    brilliants: 0,
    bestMoves: 0,
  };
  return {
    version: 2,
    depth: 8,
    analyzedAt: 1,
    evals: [],
    bestMoves,
    topMoves,
    assessments,
    summary: { w: { ...emptySummary }, b: { ...emptySummary } },
  };
}

function reviewFor(
  movesSan: string[],
  items: { ply: number; uci: string; san: string; cpl: number; cls: MoveClass; evalBefore: number; evalAfter: number }[],
  bestMoves: string[],
  topMoves?: string[][],
) {
  const replay = replayMoves(movesSan);
  const w = items
    .filter((item) => replay.moves[item.ply]?.color === 'w')
    .map((item) => ({ ...assessment(item.ply, item.uci, item.cls, item.cpl, item.evalBefore, item.evalAfter), san: item.san }));
  const b = items
    .filter((item) => replay.moves[item.ply]?.color === 'b')
    .map((item) => ({ ...assessment(item.ply, item.uci, item.cls, item.cpl, item.evalBefore, item.evalAfter), san: item.san }));
  return buildGameReview({
    analysis: makeAnalysis({ w, b }, bestMoves, topMoves),
    movesSan,
    playerColor: 'w',
    botName: 'Test Bot',
    resultTitle: 'You win',
    resultReason: 'Checkmate',
  });
}

function firstClassFor(review: ReturnType<typeof buildGameReview>, san: string): ReviewClass | undefined {
  return review.groups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.cls }))).find((item) => item.san === san)?.group;
}

describe('game review categories', () => {
  it('uses the requested priority order and descriptions', () => {
    expect(REVIEW_CLASS_ORDER).toEqual([
      'book',
      'brilliant',
      'great',
      'best',
      'tricky',
      'excellent',
      'inaccuracy',
      'miss',
      'mistake',
      'blunder',
    ]);
    expect(REVIEW_CLASS_INFO.book.label).toBe('Book moves');
    expect(REVIEW_CLASS_INFO.brilliant.label).toBe('Brilliant Moves');
    expect(REVIEW_CLASS_INFO.great.label).toBe('Great Moves');
    expect(REVIEW_CLASS_INFO.best.label).toBe('Best Moves');
    expect(REVIEW_CLASS_INFO.tricky.label).toBe('Tricky Moves');
    expect(REVIEW_CLASS_INFO.excellent.label).toBe('Excellent Moves');
    expect(REVIEW_CLASS_INFO.inaccuracy.label).toBe('Inaccuracy');
    expect(REVIEW_CLASS_INFO.miss.label).toBe('Miss');
    expect(REVIEW_CLASS_INFO.mistake.label).toBe('Mistakes');
    expect(REVIEW_CLASS_INFO.blunder.label).toBe('Blunders');
  });

  it('labels a sound opening move as a book move and puts it first', () => {
    const review = reviewFor(
      ['e4'],
      [{ ply: 0, uci: 'e2e4', san: 'e4', cpl: 0, cls: 'best', evalBefore: 20, evalAfter: 20 }],
      ['e2e4'],
      [['e2e4', 'd2d4', 'g1f3', 'c2c4', 'e2e3']],
    );
    expect(firstClassFor(review, 'e4')).toBe('book');
    expect(review.groups[0].cls).toBe('book');
    expect(review.groups.map((g) => g.cls)).toEqual(REVIEW_CLASS_ORDER);
    expect(review.groups[0].label).toBe('Book moves');
  });

  it('finds a great move when the top engine move swings the evaluation', () => {
    const moves = ['e4', 'e5', 'Ke2', 'Ke7', 'Ke1', 'Ke8', 'Nh3'];
    const bestMoves = ['', '', '', '', '', '', 'g1h3'];
    const review = reviewFor(
      moves,
      [{ ply: 6, uci: 'g1h3', san: 'Nh3', cpl: 0, cls: 'best', evalBefore: 0, evalAfter: 200 }],
      bestMoves,
      [['g1h3', 'd2d4', 'g1f3', 'c2c3', 'a2a3']],
    );
    expect(firstClassFor(review, 'Nh3')).toBe('great');
  });

  it('labels a move that creates a new trap as tricky', () => {
    const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4'];
    const review = reviewFor(
      moves,
      [{ ply: 4, uci: 'f1c4', san: 'Bc4', cpl: 60, cls: 'inaccuracy', evalBefore: 50, evalAfter: -10 }],
      ['', '', '', '', 'g1f3'],
      [['g1f3', 'd2d4', 'b1c3', 'f1b5', 'd2d3']],
    );
    expect(firstClassFor(review, 'Bc4')).toBe('tricky');
  });

  it('labels the right piece moved to the wrong square as an inaccuracy', () => {
    const moves = ['e4', 'e5', 'Ke2', 'Ke7', 'Ke1', 'Ke8', 'Nh3'];
    const review = reviewFor(
      moves,
      [{ ply: 6, uci: 'g1h3', san: 'Nh3', cpl: 60, cls: 'inaccuracy', evalBefore: 20, evalAfter: -40 }],
      ['', '', '', '', '', '', 'g1f3'],
      [['g1f3', 'd2d4', 'g1h3', 'a2a3', 'c2c3']],
    );
    // The top-5 list contains g1h3 in this mock, so use a list without it.
    const reviewWithout = reviewFor(
      moves,
      [{ ply: 6, uci: 'g1h3', san: 'Nh3', cpl: 60, cls: 'inaccuracy', evalBefore: 20, evalAfter: -40 }],
      ['', '', '', '', '', '', 'g1f3'],
      [['g1f3', 'd2d4', 'g1e2', 'a2a3', 'c2c3']],
    );
    void review;
    expect(firstClassFor(reviewWithout, 'Nh3')).toBe('inaccuracy');
  });

  it('labels a missed free pawn as a miss', () => {
    const moves = ['e4', 'e5', 'Nf3', 'Nf6', 'Nc3'];
    const review = reviewFor(
      moves,
      [{ ply: 4, uci: 'g1c3', san: 'Nc3', cpl: 80, cls: 'inaccuracy', evalBefore: 20, evalAfter: -60 }],
      ['', '', '', '', 'f3e5'],
      [['f3e5', 'd2d4', 'f1c4', 'b1c3', 'd2d3']],
    );
    expect(firstClassFor(review, 'Nc3')).toBe('miss');
  });

  it('uses one set of centipawn thresholds even when the best move starts on another square', () => {
    const moves = ['e4', 'e5', 'Ke2', 'Ke7', 'Ke1', 'Ke8', 'Nh3'];
    const replay = replayMoves(moves);
    const fenBefore = replay.positions[6];
    const fenAfter = replay.positions[7];
    const cases: [number, MoveClass, ReviewClass][] = [
      [30, 'good', 'excellent'],
      [50, 'good', 'excellent'],
      [51, 'inaccuracy', 'inaccuracy'],
      [100, 'inaccuracy', 'inaccuracy'],
      [101, 'mistake', 'mistake'],
      [200, 'mistake', 'mistake'],
      [201, 'blunder', 'blunder'],
      [260, 'blunder', 'blunder'],
    ];
    for (const [cpl, cls, expected] of cases) {
      const a: MoveAssessment = {
        ply: 6,
        uci: 'g1h3',
        san: 'Nh3',
        cpl,
        cls,
        evalBefore: 20,
        evalAfter: 20 - cpl,
        sacrifice: false,
      };
      expect(
        classifyReviewMove({
          a,
          move: replay.moves[6],
          fenBefore,
          fenAfter,
          bestUci: 'd2d4',
          topUci: [],
        }),
        `${cpl} cp`,
      ).toBe(expected);
    }
    // A best move from the same square does not change the grade either.
    const nearBest: MoveAssessment = {
      ply: 6,
      uci: 'g1h3',
      san: 'Nh3',
      cpl: 70,
      cls: 'inaccuracy',
      evalBefore: 20,
      evalAfter: -50,
      sacrifice: false,
    };
    expect(
      classifyReviewMove({
        a: nearBest,
        move: replay.moves[6],
        fenBefore,
        fenAfter,
        bestUci: 'g1f3',
        topUci: [],
      }),
    ).toBe('inaccuracy');
  });

  it('labels a lost advantage as a blunder and keeps lists sorted by ply', () => {
    const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
    const review = reviewFor(
      moves,
      [
        { ply: 2, uci: 'd1h5', san: 'Qh5', cpl: 320, cls: 'blunder', evalBefore: 50, evalAfter: -270 },
        { ply: 6, uci: 'h5f7', san: 'Qxf7#', cpl: 0, cls: 'brilliant', evalBefore: 50, evalAfter: 50 },
      ],
      ['', '', '', '', '', '', 'h5f7'],
      [],
    );
    expect(firstClassFor(review, 'Qh5')).toBe('blunder');
    expect(firstClassFor(review, 'Qxf7#')).toBe('brilliant');
    for (const group of review.groups) {
      const plies = group.items.map((item) => item.ply);
      expect(plies).toEqual([...plies].sort((a, b) => a - b));
    }
  });
});

// Keep the helper import used when the file is checked with noUnusedLocals.
void moveToUci;
