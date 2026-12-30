import { describe, expect, it } from 'vitest';
import { QUALITY_MARKERS, isReviewMarkerClass, qualityMarkerFor } from '../src/lib/moveQuality';

describe('move quality board markers', () => {
  it('has a label or icon and colour for every move class', () => {
    for (const [cls, marker] of Object.entries(QUALITY_MARKERS)) {
      expect(isReviewMarkerClass(cls)).toBe(true);
      expect(marker.label.length > 0 || marker.bookIcon === true).toBe(true);
      expect(marker.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(QUALITY_MARKERS.book.bookIcon).toBe(true);
    expect(QUALITY_MARKERS.book.label).toBe('');
    expect(QUALITY_MARKERS.brilliant.label).toBe('!!');
    expect(QUALITY_MARKERS.blunder.label).toBe('??');
    expect(QUALITY_MARKERS.mistake.label).toBe('?');
    expect(QUALITY_MARKERS.inaccuracy.label).toBe('?!');
  });

  it('returns null for unknown classes', () => {
    expect(qualityMarkerFor('blunder')?.color).toBe('#e0524d');
    expect(qualityMarkerFor('unknown')).toBeNull();
    expect(qualityMarkerFor(null)).toBeNull();
    expect(isReviewMarkerClass(undefined)).toBe(false);
  });
});
