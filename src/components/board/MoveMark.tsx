import { qualityMarkerFor, type ReviewMarkerClass } from '../../lib/moveQuality';
import type { BoardMarker } from './Board';
import { inkOn } from './geometry';

/** Marked in lists. Ordinary good moves stay plain there, so the interesting ones stand out. */
const NOTABLE: ReviewMarkerClass[] = ['brilliant', 'great', 'inaccuracy', 'miss', 'mistake', 'blunder'];

/** The symbol for a move's quality, next to the move in a list. */
export function MoveMark({ quality }: { quality: string | undefined }) {
  const marker = NOTABLE.some((q) => q === quality) ? qualityMarkerFor(quality) : null;
  return marker && <b className="mark" title={marker.name} translate="no" style={{ background: marker.color, color: inkOn(marker.color) }}>{marker.label}</b>;
}

/** The same symbol over the piece that just moved. Every quality shows on the board. */
export function qualityMarkers(quality: string | undefined, square: string | undefined): BoardMarker[] {
  const marker = qualityMarkerFor(quality);
  return marker && square ? [{ square, label: marker.label, color: marker.color }] : [];
}
