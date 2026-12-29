import { describe, expect, it } from 'vitest';
import { START_FEN } from '../src/lib/chess';
import { AnalysisInputError, parseAnalysisInput } from '../src/lib/analysisInput';

describe('analysis FEN and PGN input', () => {
  it('loads a FEN position', () => {
    const result = parseAnalysisInput('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(result).toEqual({
      kind: 'fen',
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    });
  });

  it('loads a PGN game with headers and moves', () => {
    const pgn = `[Event "Club game"]
[White "Player A"]
[Black "Player B"]
[Result "1-0"]
[Date "2026.12.29"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`;
    const result = parseAnalysisInput(pgn);
    expect(result.kind).toBe('pgn');
    if (result.kind !== 'pgn') return;
    expect(result.baseFen).toBe(START_FEN);
    expect(result.san).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(result.ucis).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6']);
    expect(result.white).toBe('Player A');
    expect(result.black).toBe('Player B');
    expect(result.event).toBe('Club game');
    expect(result.year).toBe(2026);
    expect(result.result).toBe('1-0');
  });

  it('loads PGN movetext without headers', () => {
    const result = parseAnalysisInput('1. d4 d5 2. c4 e6');
    expect(result.kind).toBe('pgn');
    if (result.kind !== 'pgn') return;
    expect(result.san).toEqual(['d4', 'd5', 'c4', 'e6']);
    expect(result.white).toBe('Unknown White');
    expect(result.black).toBe('Unknown Black');
  });

  it('uses the SetUp FEN from a PGN game', () => {
    const customFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const pgn = `[Event "Custom start"]
[SetUp "1"]
[FEN "${customFen}"]

1... e5 2. Nf3 *`;
    const result = parseAnalysisInput(pgn);
    expect(result.kind).toBe('pgn');
    if (result.kind !== 'pgn') return;
    expect(result.baseFen).toBe(customFen);
    expect(result.san).toEqual(['e5', 'Nf3']);
  });

  it('rejects a PGN with multiple games', () => {
    const pgn = `[Event "One"]
1. e4 e5 *

[Event "Two"]
1. d4 d5 *`;
    expect(() => parseAnalysisInput(pgn)).toThrow(AnalysisInputError);
    expect(() => parseAnalysisInput(pgn)).toThrow(/2 games/);
  });

  it('rejects invalid FEN and invalid PGN with clear errors', () => {
    expect(() => parseAnalysisInput('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow('That FEN is not a valid chess position.');
    expect(() => parseAnalysisInput('1. e4 e5 2. Qxf7')).toThrow(/not a valid FEN or PGN/);
    expect(() => parseAnalysisInput('   ')).toThrow(/Paste a FEN position or a PGN game/);
  });
});
