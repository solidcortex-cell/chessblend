import { describe, expect, it } from 'vitest';
import { SPECIAL_PREVIEWS, pickSpecialAnimation } from '../src/lib/specialAnimations';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const QUEEN_FEN = '4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1';

describe('special move animations', () => {
  it('shows the brilliant animation for a brilliant quiet move', () => {
    expect(pickSpecialAnimation({ cls: 'brilliant', fenBefore: START_FEN, uci: 'e2e4' })).toMatchObject({
      kind: 'brilliant',
      from: 'e2',
      to: 'e4',
      color: 'w',
      piece: 'p',
      explanation: { headline: expect.any(String), body: expect.any(String) },
    });
  });

  it('shows the brilliant animation for a brilliant capture', () => {
    expect(pickSpecialAnimation({ cls: 'brilliant', fenBefore: QUEEN_FEN, uci: 'd1d5' })).toMatchObject({
      kind: 'brilliant',
      from: 'd1',
      to: 'd5',
      color: 'w',
    });
  });

  it('shows the blunder animation for a blunder', () => {
    const fx = pickSpecialAnimation({ cls: 'blunder', fenBefore: START_FEN, uci: 'f2f3', cpl: 320, evalAfter: -180, bestSan: 'e4' });
    expect(fx).toMatchObject({
      kind: 'blunder',
      from: 'f2',
      to: 'f3',
      color: 'w',
      explanation: { headline: expect.any(String), body: expect.stringMatching(/blunder/i) },
    });
    expect(fx?.explanation?.body).toContain('e4');
    expect(fx?.explanation?.body).toContain('3.2 pawns');
  });

  it('records the moved piece and the fork targets for a knight fork', () => {
    const fork = pickSpecialAnimation({
      cls: 'brilliant',
      fenBefore: '3r3k/5ppp/8/4N3/8/8/8/4K3 w - - 0 1',
      uci: 'e5f7',
    });
    expect(fork).toMatchObject({ kind: 'brilliant', from: 'e5', to: 'f7', piece: 'n' });
    expect(fork?.targets).toEqual(expect.arrayContaining(['h8', 'd8']));
    expect(fork?.targets).toHaveLength(2);
  });

  it('records the moved piece for a blunder', () => {
    const fx = pickSpecialAnimation({ cls: 'blunder', fenBefore: START_FEN, uci: 'f2f3' });
    expect(fx?.piece).toBe('p');
  });

  it('ignores every ordinary grade, including a queen capture and a great move', () => {
    for (const cls of ['great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake'] as const) {
      expect(pickSpecialAnimation({ cls, fenBefore: START_FEN, uci: 'e2e4' })).toBeNull();
    }
    expect(pickSpecialAnimation({ cls: 'best', fenBefore: QUEEN_FEN, uci: 'd1d5' })).toBeNull();
  });

  it('returns null for an illegal move or missing position', () => {
    expect(pickSpecialAnimation({ cls: 'brilliant', fenBefore: START_FEN, uci: 'e2e5' })).toBeNull();
    expect(pickSpecialAnimation({ cls: 'blunder', fenBefore: 'not a fen', uci: 'e2e4' })).toBeNull();
  });

  it('builds grandmaster-style reasons for a sacrifice and a dropped queen', () => {
    const sacrificeFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const sacrifice = pickSpecialAnimation({ cls: 'brilliant', fenBefore: sacrificeFen, uci: 'e2e4', evalAfter: 140, cpl: 0, bestSan: 'e4' });
    expect(sacrifice?.explanation?.body).toMatch(/brilliant|initiative|coordination/i);

    const queenFen = '4k3/8/8/3q4/8/8/4Q3/4K3 w - - 0 1';
    const queen = pickSpecialAnimation({ cls: 'blunder', fenBefore: queenFen, uci: 'e2d3', evalAfter: -420, cpl: 500, bestSan: 'Qf2' });
    expect(queen?.explanation?.body).toMatch(/queen|blunder|en prise|wins it/i);
  });

  it('offers one preview for a brilliant move and one for a blunder', () => {
    expect(SPECIAL_PREVIEWS.map((item) => item.kind)).toEqual(['brilliant', 'blunder']);
    expect(SPECIAL_PREVIEWS.map((item) => item.label)).toEqual(['Brilliant!!', 'Blunder!!']);
    expect(SPECIAL_PREVIEWS.map((item) => item.trigger.piece)).toEqual(['n', 'q']);
    expect(SPECIAL_PREVIEWS[0].trigger.targets).toEqual(['d4', 'h4']);
    expect(SPECIAL_PREVIEWS[1].trigger.targets).toEqual(['b5', 'f5']);
  });
});
