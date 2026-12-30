import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { BoardArrow } from '../board';

type ShowArrows = (key: string, arrows: BoardArrow[] | null) => void;

/** Lets an open answer in the side panel draw its arrows on the board. */
export const OverlayContext = createContext<ShowArrows>(() => undefined);

export function useOverlayState() {
  const [layers, setLayers] = useState<Record<string, BoardArrow[]>>({});
  const show = useMemo<ShowArrows>(() => (key, arrows) => {
    setLayers((prev) => {
      const { [key]: _old, ...rest } = prev;
      return arrows?.length ? { ...rest, [key]: arrows } : rest;
    });
  }, []);
  const arrows = useMemo(() => Object.values(layers).flat(), [layers]);
  return { arrows, show };
}

/** Pass a memoised list, or the arrows are redrawn on every render. */
export function useBoardArrows(key: string, arrows: BoardArrow[] | undefined) {
  const show = useContext(OverlayContext);
  useEffect(() => {
    show(key, arrows ?? null);
    return () => show(key, null);
  }, [show, key, arrows]);
}
