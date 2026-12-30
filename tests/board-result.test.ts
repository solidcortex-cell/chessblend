import { describe, expect, it } from 'vitest';
import { resultPillPlacement } from '../src/lib/boardResult';

describe('checkmate and winner board pills', () => {
  it('keeps every pill anchor inside the board', () => {
    for (let rank = 0; rank < 8; rank++) {
      for (let file = 0; file < 8; file++) {
        const placement = resultPillPlacement(file, rank);
        expect(placement.left).toBeGreaterThanOrEqual(0);
        expect(placement.left).toBeLessThanOrEqual(100);
        expect(placement.top).toBeGreaterThanOrEqual(0);
        expect(placement.top).toBeLessThanOrEqual(100);
      }
    }
  });

  it('anchors the left half to the left and the right half to the right', () => {
    expect(resultPillPlacement(0, 0).align).toBe('left');
    expect(resultPillPlacement(3, 7).align).toBe('left');
    expect(resultPillPlacement(4, 0).align).toBe('right');
    expect(resultPillPlacement(7, 7).align).toBe('right');
  });

  it('keeps the top row and right edge inside the board', () => {
    const topLeft = resultPillPlacement(0, 0);
    const topRight = resultPillPlacement(7, 0);
    const bottomLeft = resultPillPlacement(0, 7);
    expect(topLeft.left).toBeGreaterThan(0);
    expect(topLeft.top).toBeGreaterThan(0);
    expect(topRight.left).toBeLessThan(100);
    expect(bottomLeft.top).toBeLessThan(100);
  });

  it('clamps out-of-range coordinates to the board edges', () => {
    expect(resultPillPlacement(-2, -2).align).toBe('left');
    expect(resultPillPlacement(12, 12).align).toBe('right');
    expect(resultPillPlacement(12, 12).left).toBeLessThanOrEqual(100);
  });
});
