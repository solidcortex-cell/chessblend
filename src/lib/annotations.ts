/**
 * Move annotation symbols for the right-click menu of the analysis move list.
 * The colours follow the chess.com palette: teal for brilliant, green for
 * good, yellow for dubious, orange for mistake and red for blunder.
 */
export interface AnnotationSymbol {
  symbol: string;
  label: string;
  color: string;
}

export const NOTATION_SYMBOLS: AnnotationSymbol[] = [
  { symbol: '!!', label: 'Brilliant move', color: '#22bfae' },
  { symbol: '!', label: 'Good move', color: '#81b64c' },
  { symbol: '!?', label: 'Interesting move', color: '#81b64c' },
  { symbol: '?!', label: 'Dubious move', color: '#f7c631' },
  { symbol: '?', label: 'Mistake', color: '#ffa459' },
  { symbol: '??', label: 'Blunder', color: '#fa412d' },
  { symbol: '□', label: 'Only move', color: '#e8e6e3' },
  { symbol: '+-', label: 'White is winning', color: '#e8e6e3' },
  { symbol: '±', label: 'White is better', color: '#e8e6e3' },
  { symbol: '⩲', label: 'White is slightly better', color: '#c9c6c2' },
  { symbol: '=', label: 'Equal position', color: '#e8e6e3' },
  { symbol: '⩱', label: 'Black is slightly better', color: '#c9c6c2' },
  { symbol: '∓', label: 'Black is better', color: '#e8e6e3' },
  { symbol: '-+', label: 'Black is winning', color: '#e8e6e3' },
  { symbol: '∞', label: 'Unclear position', color: '#e8e6e3' },
  { symbol: '=/∞', label: 'With compensation', color: '#e8e6e3' },
  { symbol: 'N', label: 'Novelty', color: '#8ab4f8' },
  { symbol: '⊙', label: 'Zugzwang', color: '#e8e6e3' },
  { symbol: '⊕', label: 'Time trouble', color: '#e8e6e3' },
  { symbol: '↑↑', label: 'White has a powerful attack', color: '#e8e6e3' },
  { symbol: '↑', label: 'White has the initiative', color: '#e8e6e3' },
  { symbol: '→', label: 'White has the attack', color: '#e8e6e3' },
  { symbol: '⇆', label: 'Counterplay', color: '#e8e6e3' },
];

export type AnnotationMap = Record<number, string>;

/** Put a symbol on a move, or take it off when the same symbol is selected again. */
export function toggleAnnotation(map: AnnotationMap, ply: number, symbol: string): AnnotationMap {
  const next: AnnotationMap = { ...map };
  if (next[ply] === symbol) delete next[ply];
  else next[ply] = symbol;
  return next;
}

/** Keep only annotations on plies up to and including keepThroughPly. */
export function pruneAnnotations(map: AnnotationMap, keepThroughPly: number): AnnotationMap {
  const next: AnnotationMap = {};
  for (const key of Object.keys(map)) {
    const ply = Number(key);
    if (Number.isFinite(ply) && ply > 0 && ply <= keepThroughPly) next[ply] = map[ply];
  }
  return next;
}

export function annotationColor(symbol: string): string {
  return NOTATION_SYMBOLS.find((s) => s.symbol === symbol)?.color ?? '#e8e6e3';
}

export function annotationLabel(symbol: string): string {
  return NOTATION_SYMBOLS.find((s) => s.symbol === symbol)?.label ?? 'Annotation';
}

export interface AnalysisBoardMarker {
  square: string;
  label: string;
  color: string;
}

/**
 * Board markers for the annotations that are already on the board. Each marker
 * sits on the destination square of its move, and only moves up to throughPly
 * are shown. Hidden annotations return an empty list.
 */
export function boardMarkersForAnnotations(
  annotations: AnnotationMap,
  ucis: string[],
  throughPly: number,
  hidden = false,
): AnalysisBoardMarker[] {
  if (hidden) return [];
  const found: { ply: number; marker: AnalysisBoardMarker }[] = [];
  for (const key of Object.keys(annotations)) {
    const ply = Number(key);
    if (!Number.isFinite(ply) || !Number.isInteger(ply) || ply < 1) continue;
    if (ply > throughPly || ply > ucis.length) continue;
    const symbol = annotations[ply];
    const uci = ucis[ply - 1];
    if (!symbol || typeof uci !== 'string' || uci.length < 4) continue;
    found.push({
      ply,
      marker: { square: uci.slice(2, 4), label: symbol, color: annotationColor(symbol) },
    });
  }
  return found.sort((a, b) => a.ply - b.ply).map((item) => item.marker);
}
