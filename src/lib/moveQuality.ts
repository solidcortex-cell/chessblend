import type { MoveClass } from '../types';

/** All move-quality classes that can show a badge on the board. */
export type ReviewMarkerClass = MoveClass | 'book' | 'great' | 'tricky' | 'miss';

export interface QualityMarker {
  /** Short text or symbol shown inside the badge. */
  label: string;
  /** Badge background colour. */
  color: string;
  /** Plain English class name. */
  name: string;
  /** Draw the open-book badge on the board instead of a text label. */
  bookIcon?: boolean;
}

export const QUALITY_MARKERS: Record<ReviewMarkerClass, QualityMarker> = {
  book: { name: 'Book', label: '', color: '#a88865', bookIcon: true },
  brilliant: { name: 'Brilliant', label: '!!', color: '#1fb8a8' },
  great: { name: 'Great', label: '!', color: '#5b8fb9' },
  best: { name: 'Best', label: '★', color: '#81b64c' },
  tricky: { name: 'Tricky', label: '!?', color: '#b48cf2' },
  excellent: { name: 'Excellent', label: '✓', color: '#96bc4b' },
  good: { name: 'Good', label: '✓', color: '#7f9d7a' },
  inaccuracy: { name: 'Inaccuracy', label: '?!', color: '#e6b23c' },
  miss: { name: 'Miss', label: '✗', color: '#f0784a' },
  mistake: { name: 'Mistake', label: '?', color: '#e58f2a' },
  blunder: { name: 'Blunder', label: '??', color: '#e0524d' },
};

export function isReviewMarkerClass(value: string | undefined): value is ReviewMarkerClass {
  return !!value && value in QUALITY_MARKERS;
}

export function qualityMarkerFor(cls: string | null | undefined): QualityMarker | null {
  if (!cls) return null;
  return (QUALITY_MARKERS as Record<string, QualityMarker>)[cls] ?? null;
}

/** Refine a live engine grade into the icon shown above the moved piece. */
export function liveQualityClass(input: {
  cls: MoveClass;
  cpl: number;
  evalBefore: number;
  evalAfter: number;
  knownOpening: boolean;
}): ReviewMarkerClass {
  const { cls, cpl, evalBefore, evalAfter, knownOpening } = input;
  if (cpl <= 50 && knownOpening) return 'book';
  if (cls === 'best') {
    const swing = evalAfter - evalBefore;
    if (swing >= 120 || (evalBefore <= 50 && evalAfter >= 150)) return 'great';
  }
  return cls;
}
