import { describe, expect, it } from 'vitest';
import { START_FEN, replayMoves, replayUcis } from '../src/lib/chess';
import type { StockfishResult } from '../src/lib/engine';
import {
  buildCandidateLines,
  buildRefutationReport,
  buildTacticsPlan,
  formatPvSan,
  openingPlanSideFor,
  openingPlansFor,
} from '../src/lib/analysisBoard';

function analysis(
  lines: { cp: number; pv: string[]; mate?: number | null }[],
  bestMove?: string,
): StockfishResult {
  return {
    bestMove: bestMove ?? lines[0]?.pv[0] ?? '',
    lines: lines.map((line, i) => ({
      multipv: i + 1,
      depth: 12,
      cp: line.cp,
      mate: line.mate ?? null,
      pv: line.pv,
    })),
  };
}

describe('analysis board helpers', () => {
  it('formats principal variations in SAN for White and for Black to move', () => {
    expect(formatPvSan(START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6'], 10)).toBe('1. e4 e5 2. Nf3 Nc6');
    const afterE4 = replayUcis(['e2e4']).finalFen;
    expect(formatPvSan(afterE4, ['e7e5', 'g1f3'], 10)).toBe('1... e5 2. Nf3');
    expect(formatPvSan(START_FEN, ['e2e4', 'notamove'], 10)).toBe('1. e4');
    expect(formatPvSan('not a fen', ['e2e4'])).toBe('');
  });

  it('lists candidate refutations of the last move with evaluations from White', () => {
    const fen = replayUcis(['e2e4', 'e7e5']).finalFen;
    const report = buildRefutationReport({
      fen,
      lastMoveSan: 'e5',
      depth: 12,
      analysis: analysis([
        { cp: 25, pv: ['g1f3', 'b8c6'] },
        { cp: 20, pv: ['f1c4'] },
      ]),
    });
    expect(report.sideToMove).toBe('w');
    expect(report.sideName).toBe('White');
    expect(report.lines).toHaveLength(2);
    expect(report.lines[0].label).toBe('2. Nf3');
    expect(report.lines[0].evalText).toBe('+0.25');
    expect(report.lines[0].pvSan).toBe('2. Nf3 Nc6');
    expect(report.lines[0].cpWhite).toBe(25);
    expect(report.summary).toMatch(/depth 12/);
    expect(report.summary).toMatch(/candidate refutations of e5/);
    expect(report.summary).toMatch(/2\. Nf3/);
    expect(report.summary).toMatch(/\+0\.25/);
  });

  it('converts a Black reply to White point of view and handles a missing last move', () => {
    const fen = replayUcis(['e2e4']).finalFen;
    const report = buildRefutationReport({
      fen,
      lastMoveSan: null,
      depth: 10,
      analysis: analysis([{ cp: 15, pv: ['e7e5', 'g1f3'] }]),
    });
    expect(report.sideName).toBe('Black');
    expect(report.lines[0].label).toBe('1... e5');
    expect(report.lines[0].cpWhite).toBe(-15);
    expect(report.lines[0].evalText).toBe('−0.15');
    expect(report.summary).toMatch(/no last move to refute/i);
    expect(report.summary).toMatch(/top choices for Black/);
  });

  it('stops at a finished game instead of inventing replies', () => {
    const fen = replayUcis(['f2f3', 'e7e5', 'g2g4', 'd8h4']).finalFen;
    const report = buildRefutationReport({ fen, lastMoveSan: 'Qh4#', depth: 12, analysis: null });
    expect(report.terminalReason).toBe('Checkmate');
    expect(report.lines).toEqual([]);
    expect(report.summary).toMatch(/game is over/i);
  });

  it('builds engine candidate lines with move ideas', () => {
    const fen = replayUcis(['e2e4', 'e7e5', 'b1c3', 'b8c6']).finalFen;
    const candidates = buildCandidateLines(fen, analysis([{ cp: 30, pv: ['g1f3', 'g8f6'] }]), 3);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].label).toBe('3. Nf3');
    expect(candidates[0].pvSan).toBe('3. Nf3 Nf6');
    expect(candidates[0].idea.length).toBeGreaterThan(8);
  });
});

describe('tactics planner', () => {
  it('recommends opening ideas and engine candidates for the Italian Game', () => {
    const moves = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];
    const fen = replayMoves(moves).finalFen;
    const plan = buildTacticsPlan({
      fen,
      movesSan: moves,
      depth: 12,
      analysis: analysis([{ cp: 30, pv: ['c2c3', 'd7d6'] }]),
    });
    expect(plan.opening.known).toBe(true);
    expect(plan.opening.name).toMatch(/Italian/i);
    expect(plan.opening.plans.length).toBeGreaterThan(0);
    expect(plan.opening.plans.join(' ')).toMatch(/Nf3|c4|castle/i);
    expect(plan.engineMoves[0].label).toBe('4. c3');
    expect(plan.summary).toMatch(/Italian/i);
    expect(plan.summary).toMatch(/4\. c3/);
    const titles = plan.positionIdeas.map((i) => i.title);
    expect(titles).toContain('Material');
    expect(titles).toContain('King safety');
    expect(titles).toContain('Development');
    expect(plan.sideToMove).toBe('w');
    expect(plan.phase).toBe('opening');
  });

  it('finds a mating tactic on the board and in the engine line', () => {
    const moves = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6'];
    const fen = replayMoves(moves).finalFen;
    const plan = buildTacticsPlan({
      fen,
      movesSan: moves,
      depth: 12,
      analysis: analysis([{ cp: 10000, mate: 1, pv: ['h5f7'] }]),
    });
    expect(plan.engineMoves[0].san).toBe('Qxf7#');
    expect(plan.engineMoves[0].idea).toMatch(/Checkmate/i);
    const mates = plan.positionIdeas.find((i) => i.title === 'Checkmates to look at');
    expect(mates?.detail).toMatch(/Qxf7#/);
    expect(mates?.detail).toMatch(/end the game at once/);
    // Ordinary checks stay in their own list, and a checkmate is not listed there.
    const checks = plan.positionIdeas.find((i) => i.title === 'Checks to look at');
    expect(checks?.detail ?? '').not.toMatch(/Qxf7#/);
    const captures = plan.positionIdeas.find((i) => i.title === 'Winning captures');
    expect(captures?.detail).toMatch(/Qxf7#/);
  });

  it('falls back to generic plans at the start and stops at a finished game', () => {
    const start = buildTacticsPlan({ fen: START_FEN, movesSan: [], depth: 10, analysis: null });
    expect(start.opening.known).toBe(false);
    expect(start.opening.name).toBe('No named opening yet');
    expect(start.opening.plans).toHaveLength(4);
    expect(start.engineMoves).toEqual([]);
    expect(start.positionIdeas.map((i) => i.title)).toContain('Development');
    expect(start.summary).toMatch(/No named opening yet/);

    const mates = ['f3', 'e5', 'g4', 'Qh4#'];
    const mateFen = replayMoves(mates).finalFen;
    const over = buildTacticsPlan({ fen: mateFen, movesSan: mates, depth: 10, analysis: null });
    expect(over.positionIdeas[0].title).toBe('Game over');
    expect(over.engineMoves).toEqual([]);
    expect(over.summary).toMatch(/game is over/i);

    expect(openingPlansFor('Sicilian Defense: Najdorf').join(' ')).toMatch(/d4/i);
    expect(openingPlansFor('Danish Gambit').join(' ')).toMatch(/Gambit idea/);
    expect(openingPlansFor('Unknown Line')).toHaveLength(4);
    expect(openingPlansFor('Polish Opening').join(' ')).toMatch(/a5 and c5/);
    expect(openingPlansFor('Polish Opening').join(' ')).not.toMatch(/control e4/);
    expect(openingPlansFor('French Defense').join(' ')).toMatch(/e6 pawn locks the light-squared bishop/);
    expect(openingPlansFor('Polish Opening')).not.toBe(openingPlansFor('Queen\'s Indian Defense'));
    expect(openingPlanSideFor("Queen's Gambit")).toBe('w');
    expect(openingPlanSideFor('Petrov Defense')).toBe('w');
    expect(openingPlanSideFor("Queen's Indian Defense")).toBe('b');
  });

  it('lists checkmates separately from checks', () => {
    const plan = buildTacticsPlan({
      fen: '6k1/5ppp/8/8/8/8/8/R6K w - - 0 1',
      movesSan: [],
      depth: 10,
      analysis: null,
    });
    const titles = plan.positionIdeas.map((idea) => idea.title);
    expect(titles).toContain('Checkmates to look at');
    expect(titles).not.toContain('Checks to look at');
  });
});
