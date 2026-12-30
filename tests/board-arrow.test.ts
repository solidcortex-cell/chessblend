import { describe, expect, it } from 'vitest';
import { buildArrowGeometry } from '../src/lib/boardArrow';

describe('board arrow geometry', () => {
  it('keeps ordinary arrows straight', () => {
    const arrow = buildArrowGeometry({ file: 4, rank: 6 }, { file: 4, rank: 4 });
    expect(arrow.linePoints).toHaveLength(2);
  });

  it('routes a vertical knight L through a right-angle corner', () => {
    const arrow = buildArrowGeometry({ file: 6, rank: 7 }, { file: 5, rank: 5 });
    expect(arrow.linePoints).toHaveLength(3);
    expect(arrow.linePoints[0].x).toBeCloseTo(6.5);
    expect(arrow.linePoints[1]).toEqual({ x: 6.5, y: 5.5 });
  });

  it('routes a horizontal knight L through a right-angle corner', () => {
    const arrow = buildArrowGeometry({ file: 3, rank: 4 }, { file: 5, rank: 3 });
    expect(arrow.linePoints).toHaveLength(3);
    expect(arrow.linePoints[0].y).toBeCloseTo(4.5);
    expect(arrow.linePoints[1]).toEqual({ x: 5.5, y: 4.5 });
  });

  it('keeps diagonal non-knight arrows straight', () => {
    const arrow = buildArrowGeometry({ file: 0, rank: 7 }, { file: 3, rank: 4 });
    expect(arrow.linePoints).toHaveLength(2);
  });
});
