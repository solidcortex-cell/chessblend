import { describe, expect, it } from 'vitest';
import pool from '../src/data/puzzlePool.json';
import { engineVerdictText, explainPuzzle, formatSanLine } from '../src/lib/puzzleExplain';
import type { StockfishResult } from '../src/lib/engine';

type PoolPuzzle = { id: string; tier: string; rating: number; fen: string; solution: string[]; san: string[]; themes: string[] };
const pools = pool as unknown as Record<string, PoolPuzzle[]>;

function allPuzzles(): PoolPuzzle[] {
  return [...pools.beginner, ...pools.hard, ...pools.grandmaster];
}

function byId(id: string): PoolPuzzle {
  const found = allPuzzles().find((puzzle) => puzzle.id === id);
  if (!found) throw new Error(`missing puzzle ${id}`);
  return found;
}

function explain(id: string) {
  const p = byId(id);
  return explainPuzzle({ fen: p.fen, solution: p.solution, san: p.san, themes: p.themes });
}

describe('puzzle explanation', () => {
  it('formats numbered answer lines for either side to move', () => {
    expect(formatSanLine('4r2k/pb4p1/1pp4p/5B2/3q1b2/7P/PP2RPP1/4R1K1 w - - 0 26', ['Rxe8#'])).toBe('26. Rxe8#');
    expect(formatSanLine('8/8/p4k2/2np3p/P4K1P/2P5/5B2/8 b - - 2 47', ['Nd3+', 'Ke3', 'Nxf2'])).toBe(
      '47... Nd3+ 48. Ke3 Nxf2',
    );
    expect(formatSanLine('8/1PB5/p3k3/4P3/6p1/5p1n/6rP/5R1K b - - 0 44', ['Rg1+', 'Rxg1', 'Nf2#'])).toBe(
      '44... Rg1+ 45. Rxg1 Nf2#',
    );
  });

  it('explains every bundled puzzle with a key move, reasons and the full line', () => {
    for (const p of allPuzzles()) {
      const explanation = explainPuzzle({ fen: p.fen, solution: p.solution, san: p.san, themes: p.themes });
      expect(explanation, p.id).not.toBeNull();
      expect(explanation!.keyMove, p.id).toBe(p.san[0]);
      expect(explanation!.summary, p.id).toContain(p.san[0]);
      expect(explanation!.points.length, p.id).toBeGreaterThan(0);
      for (const point of explanation!.points) expect(point.length, p.id).toBeGreaterThan(10);
      for (const san of p.san) expect(explanation!.line, p.id).toContain(san);
      expect(explanation!.line, p.id).toBe(formatSanLine(p.fen, p.san));
    }
  });

  it('describes a checkmate and why the king has no escape square', () => {
    const explanation = explain('04tL4')!;
    expect(explanation.summary).toBe('Rxe8# is checkmate.');
    const text = explanation.points.join(' ');
    expect(text).toContain('taking the rook on e8');
    expect(text).toContain('g7 is blocked by its own pawn');
    expect(text).toContain('g8 is covered by the rook on e8');
    expect(text).toContain('h7 is covered by the bishop on f5');
    // The defending pieces are named correctly: a bug once blamed the enemy king.
    const other = explain('0G8TI')!;
    const otherText = other.points.join(' ');
    expect(otherText).toContain('e2 is covered by the queen on f2');
    expect(otherText).toContain('f2 is covered by the knight on d3');
    expect(otherText).toContain('g1 is covered by the queen on f2');
    expect(otherText).not.toContain('by the king on g8');
  });

  it('explains a fork with check and the material it wins', () => {
    const explanation = explain('01U73')!;
    expect(explanation.summary).toBe('Nd3+ creates a fork.');
    expect(explanation.line).toBe('47... Nd3+ 48. Ke3 Nxf2');
    const text = explanation.points.join(' ');
    expect(text).toContain('It also attacks the bishop on f2: a fork with check.');
    expect(text).toContain('wins 3 pawns of material for Black');
  });

  it('describes a rook sacrifice that leads to mate and a material win', () => {
    const sac = explain('0C5Ns')!;
    expect(sac.summary).toBe('Rg1+ starts a forced checkmate in 2 moves.');
    const sacText = sac.points.join(' ');
    expect(sacText).toContain('offers the rook on g1 as a sacrifice');
    expect(sacText).toContain('ends in checkmate in 2 moves');

    const win = explain('09vkI')!;
    expect(win.points.join(' ')).toContain('threatens Bxa5, winning the queen');
    expect(win.points.join(' ')).toMatch(/line wins \d+(\.\d)? pawns of material for White/);
  });

  it('explains a quiet move with its principle instead of inventing a tactic', () => {
    const quiet = explain('08Ip7')!;
    expect(quiet.summary).toBe('g5 is the best move in this position.');
    expect(quiet.line).toBe('39. g5 Rxd3+ 40. Kxd3 Kc6 41. Kc4');
    expect(quiet.points.join(' ')).toContain('It moves the pawn to g5.');
    expect(quiet.points.join(' ')).toContain('simple principle: endgame technique');
  });
});

describe('Stockfish best-move check for puzzles', () => {
  const fork = byId('01U73');
  const puzzle = { fen: fork.fen, solution: fork.solution, san: fork.san };

  it('confirms the best move and compares it with the next best move', () => {
    const result: StockfishResult = {
      bestMove: 'c5d3',
      lines: [
        { multipv: 1, depth: 12, cp: 400, mate: null, pv: ['c5d3', 'f4e3', 'd3f2'] },
        { multipv: 2, depth: 12, cp: 150, mate: null, pv: ['f6e6'] },
      ],
    };
    expect(engineVerdictText(puzzle, result, 12)).toBe(
      'Stockfish (depth 12) agrees: Nd3+ is the best move (+4.00 for Black). The next best move, Ke6, is rated +1.50 for Black.',
    );
  });

  it('reports a forced mate when the best line is mate', () => {
    const mate = byId('04tL4');
    const result: StockfishResult = {
      bestMove: 'e2e8',
      lines: [{ multipv: 1, depth: 12, cp: 9990, mate: 1, pv: ['e2e8'] }],
    };
    expect(engineVerdictText({ fen: mate.fen, solution: mate.solution, san: mate.san }, result, 12)).toBe(
      'Stockfish (depth 12) agrees: Rxe8# is the best move (a forced mate in 1).',
    );
  });

  it('does not claim first place when the puzzle move is a later top move', () => {
    const result: StockfishResult = {
      bestMove: 'f6e6',
      lines: [
        { multipv: 1, depth: 12, cp: 420, mate: null, pv: ['f6e6'] },
        { multipv: 2, depth: 12, cp: 380, mate: null, pv: ['c5d3'] },
      ],
    };
    expect(engineVerdictText(puzzle, result, 12)).toBe(
      'Stockfish (depth 12) also puts Nd3+ among the top moves (+3.80 for Black).',
    );
  });

  it('returns null when the engine lines do not include the puzzle move', () => {
    const result: StockfishResult = {
      bestMove: 'f6e6',
      lines: [{ multipv: 1, depth: 12, cp: 420, mate: null, pv: ['f6e6'] }],
    };
    expect(engineVerdictText(puzzle, result, 12)).toBeNull();
  });
});
