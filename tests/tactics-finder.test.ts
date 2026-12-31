import { describe, expect, it } from 'vitest';
import { replayUcis } from '../src/lib/chess';
import type { StockfishResult } from '../src/lib/engine';
import { buildTacticsFinder } from '../src/lib/tacticsFinder';

function analysis(fenTurn: 'w' | 'b', moves: string[]): StockfishResult {
  const line = {
    multipv: 1,
    depth: 12,
    cp: fenTurn === 'w' ? 120 : -120,
    mate: null,
    pv: moves,
  };
  return {
    bestMove: moves[0],
    lines: [
      line,
      { ...line, multipv: 2, cp: fenTurn === 'w' ? 60 : -60, pv: moves },
      { ...line, multipv: 3, cp: fenTurn === 'w' ? 25 : -25, pv: moves },
    ],
  };
}

describe('tactics finder', () => {
  it('finds mate in one and explains the best candidate in detail', () => {
    // White rook on a1 can play Ra8# against the boxed-in king on g8.
    const fen = '6k1/5ppp/8/8/8/8/8/R6K w - - 0 1';
    const report = buildTacticsFinder({
      fen,
      movesSan: [],
      depth: 12,
      analysis: analysis('w', ['a1a8']),
    });
    expect(report.terminalReason).toBeNull();
    expect(report.sideToMove).toBe('w');
    const mate = report.motifs.find((m) => m.kind === 'mate');
    expect(mate).toBeDefined();
    expect(mate!.detail).toMatch(/Ra8#/);
    expect(report.candidates.length).toBeGreaterThan(0);
    expect(report.candidates[0].san).toBe('Ra8#');
    expect(report.candidates[0].tags).toContain('Checkmate');
    expect(report.candidates[0].explanation).toMatch(/Main line:/);
    expect(report.candidates[0].explanation).toMatch(/Tactical notes:/);
    expect(report.arrows[0]).toMatchObject({ from: 'a1', to: 'a8' });
  });

  it('finds a fork and a loose piece in a simple position', () => {
    // White knight on f5? Use a position where Nd6+ forks the king and queen.
    // Black king e8, black queen d8? Nd6 from f5 attacks e8? A knight on d6 attacks e8 and f7/f5/e4/c4/b5/b7/c8.
    // Put the black queen on c8 so Nd6+ forks king e8 and queen c8? d6 attacks c8 and e8.
    const fen = '2q1k3/6r1/8/5N2/8/8/8/4K3 w - - 0 1';
    const report = buildTacticsFinder({
      fen,
      movesSan: [],
      depth: 10,
      analysis: analysis('w', ['f5d6']),
    });
    const fork = report.motifs.find((m) => m.kind === 'fork');
    expect(fork).toBeDefined();
    expect(fork!.detail).toMatch(/Nd6\+/);
    const queen = report.motifs.find((m) => m.kind === 'loose');
    expect(queen).toBeDefined();
    expect(queen!.detail).toMatch(/rook on g7/);
    expect(report.candidates[0].tags.join(' ')).toMatch(/Fork/);
  });

  it('describes a skewer as a valuable front piece that exposes a less valuable piece', () => {
    // White rook a1 attacks the black queen on a7; if the queen moves, the rook on a8 is exposed.
    const fen = 'r6k/q7/8/8/8/8/8/R6K w - - 0 1';
    const report = buildTacticsFinder({
      fen,
      movesSan: [],
      depth: 12,
      analysis: analysis('w', ['a1a7']),
    });
    const skewer = report.motifs.find((m) => m.kind === 'skewer');
    expect(skewer).toBeDefined();
    expect(skewer!.detail).toMatch(/less valuable piece behind it/);
    expect(skewer!.detail).not.toMatch(/more valuable piece behind it/);
  });

  it('uses the last move and side to move in the summary', () => {
    const before = replayUcis(['e2e4', 'e7e5', 'g1f3', 'b8c6']).finalFen;
    const report = buildTacticsFinder({
      fen: before,
      movesSan: ['e4', 'e5', 'Nf3', 'Nc6'],
      lastMoveSan: 'Nc6',
      depth: 12,
      analysis: analysis('w', ['f1c4']),
    });
    expect(report.sideName).toBe('White');
    expect(report.summary).toMatch(/After Nc6, White to move/);
    expect(report.summary).toMatch(/Bc4/);
    expect(report.ideas.length).toBeGreaterThan(0);
    expect(report.opening.name).toBeTruthy();
  });

  it('reports a finished game safely', () => {
    const fool = replayUcis(['f2f3', 'e7e5', 'g2g4', 'd8h4']).finalFen;
    const report = buildTacticsFinder({
      fen: fool,
      movesSan: ['f3', 'e5', 'g4', 'Qh4#'],
      lastMoveSan: 'Qh4#',
      depth: 12,
      analysis: null,
    });
    expect(report.terminalReason).toBe('Checkmate');
    expect(report.candidates).toEqual([]);
    expect(report.motifs).toEqual([]);
    expect(report.summary).toMatch(/game is over/i);
  });
});
