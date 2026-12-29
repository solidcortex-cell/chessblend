import { describe, expect, it } from 'vitest';
import { START_FEN } from '../src/lib/chess';
import { buildPositionFactors } from '../src/lib/positionFactors';

function factor(fen: string, key: string) {
  return buildPositionFactors(fen).factors.find((item) => item.key === key)!;
}

describe('position factors beside the evaluation bar', () => {
  it('lists the five factors in the requested order with valid verdicts', () => {
    const report = buildPositionFactors(START_FEN);
    expect(report.factors.map((item) => item.key)).toEqual([
      'material',
      'king-safety',
      'piece-activity',
      'centre-control',
      'pawn-structure',
    ]);
    expect(report.factors.map((item) => item.label)).toEqual([
      'Material',
      'King Safety',
      'Piece Activity',
      'Centre Control',
      'Pawn Structural Integrity',
    ]);
    for (const item of report.factors) {
      expect(['white', 'black', 'equal']).toContain(item.verdict);
      expect(item.verdict).toBe('equal');
    }
  });

  it('does not change the ranking when the FEN side to move changes', () => {
    const whiteToMove = buildPositionFactors(START_FEN).factors;
    const blackToMove = buildPositionFactors(START_FEN.replace(' w ', ' b ')).factors;
    expect(blackToMove.map((item) => item.verdict)).toEqual(whiteToMove.map((item) => item.verdict));
  });

  it('ranks material for the side with more pieces', () => {
    const whiteAhead = 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(factor(whiteAhead, 'material').verdict).toBe('white');
    const blackAhead = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1';
    expect(factor(blackAhead, 'material').verdict).toBe('black');
  });

  it('ranks centre control and activity after 1.e4', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(factor(afterE4, 'centre-control').verdict).toBe('white');
    expect(factor(afterE4, 'piece-activity').verdict).toBe('white');
    expect(factor(afterE4, 'material').verdict).toBe('equal');
  });

  it('ranks king safety higher for a castled king with a pawn shield', () => {
    const castled = '4k3/3ppp2/8/8/8/8/5PPP/6K1 w - - 0 1';
    expect(factor(castled, 'king-safety').verdict).toBe('white');
  });

  it('ranks pawn structure lower for doubled isolated pawns', () => {
    const broken = '4k3/p7/p7/8/8/8/PPPP4/4K3 w - - 0 1';
    expect(factor(broken, 'pawn-structure').verdict).toBe('white');
  });

  it('returns equal factors for an invalid FEN', () => {
    const report = buildPositionFactors('not a fen');
    expect(report.factors).toHaveLength(5);
    expect(report.factors.every((item) => item.verdict === 'equal')).toBe(true);
  });
});
