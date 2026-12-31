import { describe, expect, it } from 'vitest';
import { QUALITY_MARKERS, isReviewMarkerClass, liveQualityClass, qualityMarkerFor } from '../src/lib/moveQuality';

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

  it('marks sound opening moves as book moves', () => {
    expect(liveQualityClass({ cls: 'best', cpl: 20, evalBefore: 20, evalAfter: 25, knownOpening: true })).toBe('book');
    expect(liveQualityClass({ cls: 'best', cpl: 80, evalBefore: 20, evalAfter: 100, knownOpening: true })).toBe('best');
    expect(liveQualityClass({ cls: 'good', cpl: 20, evalBefore: 20, evalAfter: 25, knownOpening: false })).toBe('good');
  });

  it('upgrades a best move to great when it changes the position sharply', () => {
    expect(liveQualityClass({ cls: 'best', cpl: 0, evalBefore: 0, evalAfter: 130, knownOpening: false })).toBe('great');
    expect(liveQualityClass({ cls: 'best', cpl: 0, evalBefore: 40, evalAfter: 160, knownOpening: false })).toBe('great');
    expect(liveQualityClass({ cls: 'best', cpl: 0, evalBefore: 80, evalAfter: 150, knownOpening: false })).toBe('best');
    expect(liveQualityClass({ cls: 'blunder', cpl: 400, evalBefore: 0, evalAfter: -400, knownOpening: false })).toBe('blunder');
  });
});
