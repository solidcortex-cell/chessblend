import { useCallback, useEffect, useState } from 'react';

export interface BoardArrow {
  from: string;
  to: string;
  color?: string;
}

/** Arrows and highlighted squares drawn by the player. Cleared when resetKey changes. */
export function useDrawings(resetKey: string | number | undefined) {
  const [arrows, setArrows] = useState<BoardArrow[]>([]);
  const [highlights, setHighlights] = useState<ReadonlySet<string>>(new Set());

  const clear = useCallback(() => {
    setArrows((prev) => (prev.length ? [] : prev));
    setHighlights((prev) => (prev.size ? new Set() : prev));
  }, []);

  useEffect(clear, [resetKey, clear]);

  /** Same square twice toggles a highlight; two squares toggle an arrow. */
  const draw = useCallback((from: string, to: string) => {
    if (from === to) {
      setHighlights((prev) => (prev.has(from) ? new Set([...prev].filter((s) => s !== from)) : new Set([...prev, from])));
      return;
    }
    setArrows((prev) => (prev.some((a) => a.from === from && a.to === to) ? prev.filter((a) => a.from !== from || a.to !== to) : [...prev, { from, to }]));
  }, []);

  return { arrows, highlights, draw, clear };
}
