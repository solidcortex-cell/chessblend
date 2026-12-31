import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { START_FEN, replayUcis } from '../src/lib/chess';
import { explainMove, principleForMove } from '../src/lib/explain';
import { LEGENDS } from '../src/data/legends';
import { getLegendVoice } from '../src/lib/legendVoice';
import { buildGameReview } from '../src/lib/review';
import type { GameAnalysis, MoveAssessment, MoveClass } from '../src/types';
import type { PositionEval } from '../src/lib/analysis';

function fakeEvaluator(cp: number, bestMove = ''): (fen: string, depth: number) => Promise<PositionEval> {
  return async () => ({ cp, bestMove });
}

describe('move explanations', () => {
  it('tags principles from the board without an engine search', () => {
    expect(principleForMove(START_FEN, 'e2e4', 1)).toBe('centre-control');
    expect(principleForMove(START_FEN, 'g1f3', 1)).toBe('development');
    // A piece left en prise without an engine check is not called a sacrifice.
    const hangingKnight = replayUcis(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']).finalFen;
    expect(principleForMove(hangingKnight, 'f3e5', 7)).not.toBe('sacrifice');
    expect(principleForMove('not a fen', 'e2e4', 1)).toBeNull();
  });

  it('explains a centre pawn move in short, plain sentences', async () => {
    const exp = await explainMove({
      fenBefore: START_FEN,
      san: 'e4',
      uci: 'e2e4',
      ply: 1,
      openingName: 'King Pawn Game',
      depth: 8,
      evaluate: async (fen) =>
        fen === START_FEN ? { cp: 30, bestMove: 'e2e4' } : { cp: -25, bestMove: 'e7e5' },
    });
    expect(exp.moveLabel).toBe('1. e4');
    expect(exp.surface).toBe('Moves the pawn to e4. It controls d5 and f5.');
    expect(exp.deeper).toMatch(/takes space in the centre/);
    expect(exp.deeper).toMatch(/best move/);
    expect(exp.deeper).toMatch(/roughly equal/);
    expect(exp.deeper).not.toMatch(/King Pawn Game plan|Pawn plan|Study tip|Philidor|soul of chess/);
    expect(exp.deeper.split(/[.!?]/).filter((s) => s.trim()).length).toBeLessThanOrEqual(4);
    expect(exp.evalAfter).toBe(25);
    expect(exp.cpl).toBe(5);
    expect(exp.cls).toBe('best');
    expect(exp.principle).toBe('centre-control');
    expect(exp.bestSan).toBe('e4');
  });

  it('names the danger and the better move for a blunder', async () => {
    const start = replayUcis(['f2f3', 'e7e5']).finalFen;
    const exp = await explainMove({
      fenBefore: start,
      san: 'g4',
      uci: 'g2g4',
      ply: 3,
      depth: 8,
      evaluate: async (fen) => (fen === start ? { cp: 0, bestMove: 'd2d4' } : { cp: 500, bestMove: 'd8h4' }),
    });
    expect(exp.surface).toBe('Moves the pawn to g4. It controls f5 and h5.');
    expect(exp.cls).toBe('blunder');
    expect(exp.cpl).toBe(500);
    expect(exp.bestSan).toBe('d4');
    expect(exp.deeper).toMatch(/^This is a blunder\./);
    expect(exp.deeper).toMatch(/allows Qh4#/);
    // A forced mate is not measured as a pawn cost.
    expect(exp.deeper).not.toMatch(/costs about/);
    expect(exp.deeper).toMatch(/The better move was d4\./);
    expect(exp.deeper).toMatch(/claims space in the centre/);
  });

  it('describes castling as king safety', async () => {
    const before = replayUcis(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']).finalFen;
    const exp = await explainMove({
      fenBefore: before,
      san: 'O-O',
      uci: 'e1g1',
      ply: 7,
      depth: 8,
      evaluate: async (fen) => (fen === before ? { cp: 20, bestMove: 'e1g1' } : { cp: -15, bestMove: 'g8f6' }),
    });
    expect(exp.surface).toBe('Castles kingside. The king moves to g1, and the rook moves to f1.');
    expect(exp.deeper).toMatch(/king moves away from the centre, and the rook joins the game/);
    expect(exp.deeper).toMatch(/best move/);
    expect(exp.deeper).not.toMatch(/Steinitz|Tarrasch/);
    expect(exp.principle).toBe('king-safety');
    expect(exp.cls).toBe('best');
  });

  it('explains a bot move plainly when no teaching voice is chosen', async () => {
    const exp = await explainMove({
      fenBefore: START_FEN,
      san: 'e4',
      uci: 'e2e4',
      ply: 1,
      mover: 'bot',
      moverName: 'Mikhail Tal',
      depth: 8,
      evaluate: async (fen) =>
        fen === START_FEN ? { cp: 30, bestMove: 'e2e4' } : { cp: -25, bestMove: 'e7e5' },
    });
    expect(exp.surface).toBe('Moves the pawn to e4. It controls d5 and f5.');
    expect(exp.deeper).toMatch(/takes space in the centre/);
    expect(exp.deeper).toMatch(/best move/);
    expect(exp.deeper).not.toMatch(/Philidor|Mikhail Tal/);
  });

  it('keeps the legend teaching voice but uses the short explanation', async () => {
    const exp = await explainMove({
      fenBefore: START_FEN,
      san: 'e4',
      uci: 'e2e4',
      ply: 1,
      mover: 'bot',
      moverName: 'Mikhail Tal',
      voiceId: 'tal',
      depth: 8,
      evaluate: async (fen) =>
        fen === START_FEN ? { cp: 30, bestMove: 'e2e4' } : { cp: -25, bestMove: 'e7e5' },
    });
    expect(exp.surface).toBe('Look at the fire! Moves the pawn to e4. It controls d5 and f5.');
    expect(exp.deeper).toMatch(/welcome to the attack/);
    expect(exp.deeper).toMatch(/music/);
    expect(exp.deeper).toMatch(/takes space in the centre/);
    expect(exp.deeper).toMatch(/best move/);
    expect(exp.deeper).not.toMatch(/Mikhail Tal takes/);
  });

  it('keeps the legend voice from praising a blunder', async () => {
    const start = replayUcis(['f2f3', 'e7e5']).finalFen;
    const exp = await explainMove({
      fenBefore: start,
      san: 'g4',
      uci: 'g2g4',
      ply: 3,
      mover: 'bot',
      moverName: 'Mikhail Tal',
      voiceId: 'tal',
      depth: 8,
      evaluate: async (fen) => (fen === start ? { cp: 0, bestMove: 'd2d4' } : { cp: 500, bestMove: 'd8h4' }),
    });
    expect(exp.cls).toBe('blunder');
    expect(exp.surface).not.toMatch(/Look at the fire/);
    expect(exp.deeper).not.toMatch(/music|welcome/);
    expect(exp.deeper).toMatch(/^This is a blunder\./);
    expect(exp.deeper).toMatch(/allows Qh4#/);
    expect(exp.deeper).toMatch(/better move was d4/);
  });

  it('gives every legend and Coach Fen a complete teaching voice', () => {
    for (const legend of LEGENDS) {
      const voice = getLegendVoice(legend.id);
      expect(voice, legend.id).toBeTruthy();
      for (const line of [voice!.greeting, voice!.attack, voice!.quiet]) {
        expect(line.length).toBeGreaterThan(10);
      }
      expect(voice!.cue.length).toBeGreaterThan(2);
    }
    expect(getLegendVoice('coach-fen')?.quiet).toMatch(/Good habits/);
    expect(getLegendVoice('unknown')).toBeUndefined();
  });

  it('explains a bot mating move with a short attacking idea', async () => {
    const before = replayUcis(['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6']).finalFen;
    const exp = await explainMove({
      fenBefore: before,
      san: 'Qxf7#',
      uci: 'h5f7',
      ply: 7,
      mover: 'bot',
      moverName: 'Mikhail Tal',
      voiceId: 'tal',
      depth: 8,
      evaluate: async () => ({ cp: 300, bestMove: 'h5f7' }),
    });
    expect(exp.surface).toMatch(/Checkmate/);
    expect(exp.principle).toBe('mating-attack');
    expect(exp.deeper).toMatch(/Every escape square is covered\./);
    expect(exp.deeper).not.toMatch(/Bobby Fischer/);
    expect(exp.deeper).toMatch(/Why count pawns/);
    expect(exp.deeper).toMatch(/best move/);
    expect(exp.cls).toBe('best');
  });

  it('explains development and threats in plain words', async () => {
    const develop = await explainMove({
      fenBefore: START_FEN,
      san: 'Nf3',
      uci: 'g1f3',
      ply: 1,
      depth: 8,
      evaluate: async (fen) => (fen === START_FEN ? { cp: 20, bestMove: 'g1f3' } : { cp: -20, bestMove: 'g8f6' }),
    });
    expect(develop.surface).toBe('Develops the knight to f3, near the centre.');
    expect(develop.deeper).toMatch(/brings a piece into play and keeps castling available/);
    expect(develop.deeper).not.toMatch(/Morphy|Opera Game/);
    const shuffle = replayUcis([
      'e2e4', 'e7e5', 'g1f3', 'b8c6', 'b1c3', 'g8f6',
      'f3g1', 'c6b8', 'g1f3', 'b8c6',
      'f3g1', 'c6b8', 'g1f3', 'b8c6',
      'f3g1', 'c6b8', 'g1f3', 'b8c6',
      'f3g1', 'c6b8',
    ]);
    const threat = await explainMove({
      fenBefore: shuffle.finalFen,
      san: 'Nb5',
      uci: 'c3b5',
      ply: 21,
      depth: 8,
      evaluate: async () => ({ cp: 20, bestMove: 'c3b5' }),
    });
    expect(threat.surface).toBe('Moves the knight to b5.');
    expect(threat.deeper).toMatch(/attacks the pawn on a7/);
    expect(threat.deeper).toMatch(/best move/);
    expect(threat.deeper).not.toMatch(/Tarrasch/);
  });

  it('rejects a bad square lookup safely and still returns two text layers', async () => {
    const exp = await explainMove({
      fenBefore: new Chess().fen(),
      san: 'Nf3',
      uci: 'g1f3',
      ply: 1,
      depth: 6,
      evaluate: fakeEvaluator(10, 'g1f3'),
    });
    expect(exp.surface.length).toBeGreaterThan(10);
    expect(exp.deeper.length).toBeGreaterThan(10);
  });
});

function assessment(ply: number, san: string, cls: MoveClass, cpl: number): MoveAssessment {
  return {
    ply,
    uci: '',
    san,
    cpl,
    cls,
    evalBefore: 50,
    evalAfter: 50 - cpl,
    sacrifice: cls === 'brilliant',
  };
}

describe('post-game review', () => {
  it('builds overview, strengths, weaknesses, crucial moments, blunders and brilliancies from the analysis', () => {
    const analysis: GameAnalysis = {
      version: 2,
      depth: 8,
      analyzedAt: 1,
      evals: [30, -20, -300, -25, 10, -20, 9000, -9000],
      bestMoves: ['', '', '', '', '', '', '', ''],
      assessments: {
        w: [
          assessment(0, 'e4', 'best', 0),
          assessment(2, 'Qh5', 'blunder', 320),
          assessment(4, 'Bc4', 'excellent', 10),
          assessment(6, 'Qxf7#', 'brilliant', 0),
        ],
        b: [assessment(1, 'e5', 'best', 0), assessment(3, 'Nc6', 'inaccuracy', 70), assessment(5, 'Nf6', 'mistake', 160)],
      },
      summary: {
        w: { moves: 4, acpl: 82.5, accuracy: 71, estElo: 1250, blunders: 1, mistakes: 0, inaccuracies: 0, brilliants: 1, bestMoves: 1 },
        b: { moves: 3, acpl: 76.7, accuracy: 68, estElo: 1200, blunders: 0, mistakes: 1, inaccuracies: 1, brilliants: 0, bestMoves: 1 },
      },
    };
    const review = buildGameReview({
      analysis,
      movesSan: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
      playerColor: 'w',
      botName: 'Mikhail Tal',
      resultTitle: 'You win',
      resultReason: 'Checkmate',
      openingName: "Scholar's Mate",
    });
    expect(review.overview).toMatch(/You win/);
    expect(review.overview).toMatch(/Mikhail Tal/);
    expect(review.overview).toMatch(/brilliancy/i);
    expect(review.strengths.length).toBeGreaterThan(0);
    expect(review.strengths.join(' ')).toMatch(/You converted|win/i);
    expect(review.weaknesses.join(' ')).toMatch(/blunder/i);
    expect(review.blunders).toHaveLength(1);
    expect(review.blunders[0].moveLabel).toBe('2. Qh5');
    expect(review.blunders[0].note).toMatch(/3\.2 pawns/);
    expect(review.brilliancies).toHaveLength(1);
    expect(review.brilliancies[0].moveLabel).toBe('4. Qxf7#');
    expect(review.crucial.length).toBeGreaterThan(0);
    expect(review.crucial[0].moveLabel).toBe('2. Qh5');
    expect(review.crucial[0].side).toBe('player');
    expect(review.crucial.some((i) => i.side === 'bot')).toBe(true);
    expect(review.counts.blunder).toBe(1);
    expect(review.counts.brilliant).toBe(1);
  });

  it('handles a game with no player moves without inventing errors', () => {
    const analysis: GameAnalysis = {
      version: 2,
      depth: 8,
      analyzedAt: 1,
      evals: [30],
      bestMoves: [''],
      assessments: { w: [], b: [] },
      summary: {
        w: { moves: 0, acpl: 0, accuracy: 0, estElo: 400, blunders: 0, mistakes: 0, inaccuracies: 0, brilliants: 0, bestMoves: 0 },
        b: { moves: 0, acpl: 0, accuracy: 0, estElo: 400, blunders: 0, mistakes: 0, inaccuracies: 0, brilliants: 0, bestMoves: 0 },
      },
    };
    const review = buildGameReview({
      analysis,
      movesSan: [],
      playerColor: 'w',
      botName: 'Mikhail Tal',
      resultTitle: 'You resigned',
      resultReason: 'You resigned the game',
    });
    expect(review.overview).toMatch(/did not get to make a move/);
    expect(review.blunders).toEqual([]);
    expect(review.brilliancies).toEqual([]);
    expect(review.crucial).toEqual([]);
    expect(review.strengths.length).toBe(1);
    expect(review.weaknesses).toEqual([]);
  });
});
