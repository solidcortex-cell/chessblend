import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  NOTATION_SYMBOLS,
  annotationColor,
  annotationLabel,
  boardMarkersForAnnotations,
  pruneAnnotations,
  toggleAnnotation,
} from '../src/lib/annotations';
import { buildTacticalSequence, describeBrilliantMove } from '../src/lib/explain';

describe('notation annotation symbols', () => {
  it('has the requested 23 symbols in menu order with labels and colours', () => {
    expect(NOTATION_SYMBOLS.map((s) => s.symbol)).toEqual([
      '!!', '!', '!?', '?!',
      '?', '??', '□', '+-',
      '±', '⩲', '=', '⩱',
      '∓', '-+', '∞', '=/∞',
      'N', '⊙', '⊕',
      '↑↑', '↑', '→', '⇆',
    ]);
    expect(new Set(NOTATION_SYMBOLS.map((s) => s.symbol)).size).toBe(23);
    for (const item of NOTATION_SYMBOLS) {
      expect(item.label.length).toBeGreaterThan(2);
      expect(item.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(annotationColor('!!')).toBe('#22bfae');
    expect(annotationColor('??')).toBe('#fa412d');
    expect(annotationColor('?')).toBe('#ffa459');
    expect(annotationColor('?!')).toBe('#f7c631');
    expect(annotationLabel('+=unknown')).toBe('Annotation');
  });

  it('adds a symbol, replaces it, and removes it when the same symbol is picked again', () => {
    let map = toggleAnnotation({}, 1, '!');
    expect(map).toEqual({ 1: '!' });
    map = toggleAnnotation(map, 1, '!?');
    expect(map).toEqual({ 1: '!?' });
    map = toggleAnnotation(map, 3, '!!');
    expect(map).toEqual({ 1: '!?', 3: '!!' });
    map = toggleAnnotation(map, 1, '!?');
    expect(map).toEqual({ 3: '!!' });
  });

  it('prunes annotations after a new branch and keeps earlier moves', () => {
    const map = { 1: '!', 2: '?', 5: '!!' };
    expect(pruneAnnotations(map, 2)).toEqual({ 1: '!', 2: '?' });
    expect(pruneAnnotations(map, 0)).toEqual({});
    expect(pruneAnnotations(map, 9)).toEqual(map);
  });

  it('puts board markers on the destination squares of played annotated moves only', () => {
    const ucis = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
    const map = { 1: '!!', 2: '?', 4: '!?' };
    const atOne = boardMarkersForAnnotations(map, ucis, 1);
    expect(atOne).toEqual([{ square: 'e4', label: '!!', color: '#22bfae' }]);
    const atTwo = boardMarkersForAnnotations(map, ucis, 2);
    expect(atTwo.map((m) => m.square)).toEqual(['e4', 'e5']);
    expect(atTwo.map((m) => m.label)).toEqual(['!!', '?']);
    expect(atTwo.map((m) => m.color)).toEqual(['#22bfae', '#ffa459']);
    expect(boardMarkersForAnnotations(map, ucis, 4, true)).toEqual([]);
    expect(boardMarkersForAnnotations(map, ucis, 0)).toEqual([]);
    expect(boardMarkersForAnnotations({ 9: '!' }, ucis, 4)).toEqual([]);
  });
});

describe('brilliant move explanation', () => {
  it('explains the Fatal Attraction queen sacrifice as a sound sacrifice', () => {
    const line = ['d4', 'e6', 'Nf3', 'f5', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'Bxf6', 'Bxf6', 'e4', 'fxe4', 'Nxe4', 'b6', 'Ne5', 'O-O', 'Bd3', 'Bb7', 'Qh5', 'Qe7'];
    const chess = new Chess();
    for (const san of line) chess.move(san);
    const fenBefore = chess.fen();
    const move = chess.move('Qxh7+');
    const explanation = describeBrilliantMove({
      fenBefore,
      uci: `${move.from}${move.to}`,
      ply: 21,
      evalBefore: 200,
      evalAfter: 450,
      cpl: 0,
      depth: 8,
    });
    expect(explanation).not.toBeNull();
    expect(explanation!.moveLabel).toBe('11. Qxh7+!!');
    expect(explanation!.mover).toBe('w');
    expect(explanation!.surface).toMatch(/Captures the black pawn on h7/);
    expect(explanation!.surface).toMatch(/gives check/i);
    expect(explanation!.why).toMatch(/gives up about 8 pawns/);
    expect(explanation!.why).toMatch(/after the move, White is winning/);
    expect(explanation!.why).toMatch(/sacrifice is sound/);
    expect(explanation!.engine).toMatch(/Reckless \(depth 8\)/);
    expect(explanation!.engine).toMatch(/White is winning/);
    expect(explanation!.seeSacrifice).toBeGreaterThanOrEqual(1);
  });

  it('builds a clickable sequence from the brilliant move and the engine continuation', () => {
    const line = ['d4', 'e6', 'Nf3', 'f5', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'Bxf6', 'Bxf6', 'e4', 'fxe4', 'Nxe4', 'b6', 'Ne5', 'O-O', 'Bd3', 'Bb7', 'Qh5', 'Qe7'];
    const chess = new Chess();
    for (const san of line) chess.move(san);
    const fenBefore = chess.fen();
    const sequence = buildTacticalSequence({
      fenBefore,
      uci: 'h5h7',
      ply: 21,
      continuation: ['g8h7', 'invalid', 'd3h7'],
    });
    expect(sequence).not.toBeNull();
    expect(sequence!.map((step) => step.label)).toEqual(['11. Qxh7+', '11... Kxh7']);
    expect(sequence!.map((step) => step.san)).toEqual(['Qxh7+', 'Kxh7']);
    expect(sequence!.map((step) => step.ply)).toEqual([21, 22]);
    expect(sequence![0].fenBefore).toBe(fenBefore);
    expect(sequence![1].fenBefore).toBe(sequence![0].fenAfter);
    expect(sequence![1].fenAfter).not.toBe(sequence![0].fenAfter);
    expect(buildTacticalSequence({ fenBefore, uci: 'h5h8', ply: 21 })).toBeNull();
    expect(buildTacticalSequence({ fenBefore: 'bad fen', uci: 'h5h7', ply: 21 })).toBeNull();
  });

  it('still explains the sacrifice when no engine values are known and rejects bad input', () => {
    const chess = new Chess();
    const move = chess.move('e4');
    const explanation = describeBrilliantMove({ fenBefore: new Chess().fen(), uci: `${move.from}${move.to}`, ply: 1 });
    expect(explanation).not.toBeNull();
    expect(explanation!.why).toMatch(/puts material at risk|sacrifice is sound/);
    expect(explanation!.engine).toBe('');
    expect(describeBrilliantMove({ fenBefore: 'not a fen', uci: 'e2e4', ply: 1 })).toBeNull();
    expect(describeBrilliantMove({ fenBefore: new Chess().fen(), uci: 'e2e5', ply: 1 })).toBeNull();
  });
});
