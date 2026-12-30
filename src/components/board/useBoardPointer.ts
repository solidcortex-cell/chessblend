import { useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react';
import type { Color } from '../../types';
import { targetsFor, type PlacedPiece } from './geometry';

export type BoardTool = 'move' | 'arrow' | 'highlight';

interface Options {
  rootRef: RefObject<HTMLDivElement | null>;
  fen: string;
  pieces: PlacedPiece[];
  /** The colour that may be picked up, for a move or a premove. */
  handColor: Color | null;
  enabled: boolean;
  tool: BoardTool;
  onMove: (from: string, to: string, dragged: boolean) => void;
  onDraw: (from: string, to: string) => void;
  onTouch: () => void;
}

export interface Ghost {
  piece: PlacedPiece;
  x: number;
  y: number;
  size: number;
}

interface Press {
  kind: 'piece' | 'draw';
  square: string;
  pointerId: number;
  x: number;
  y: number;
  dragging: boolean;
}

const DRAG_START_PX = 5;

function squareAt(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-board] [data-square]');
  return el?.dataset.square ?? null;
}

/** Click to move, drag to move, and drawing. One press is tracked at a time. */
export function useBoardPointer({ rootRef, fen, pieces, handColor, enabled, tool, onMove, onDraw, onTouch }: Options) {
  const [selected, setSelected] = useState<string | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [preview, setPreview] = useState<{ from: string; to: string } | null>(null);
  const press = useRef<Press | null>(null);
  const targets = useMemo(() => targetsFor(fen, handColor), [fen, handColor]);
  const selectedTargets = selected ? targets[selected] ?? [] : [];

  const reset = () => {
    press.current = null;
    setGhost(null);
    setPreview(null);
  };

  useEffect(() => {
    reset();
    setSelected(null);
  }, [fen, handColor]);

  const tryMove = (from: string, to: string, dragged: boolean) => {
    setSelected(null);
    if (from !== to && targets[from]?.includes(to)) onMove(from, to, dragged);
  };

  const begin = (e: PointerEvent, kind: Press['kind'], square: string) => {
    press.current = { kind, square, pointerId: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
    rootRef.current?.setPointerCapture(e.pointerId);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!enabled || press.current) return;
    const square = squareAt(e.clientX, e.clientY);
    if (!square) return;
    const drawing = e.button === 2 || (e.button === 0 && tool !== 'move');
    if (drawing) {
      e.preventDefault();
      begin(e, 'draw', square);
      return;
    }
    if (e.button !== 0) return;
    onTouch();
    if (selected && selectedTargets.includes(square)) {
      tryMove(selected, square, false);
      return;
    }
    const piece = pieces.find((p) => p.square === square);
    if (!piece || piece.color !== handColor) {
      setSelected(null);
      return;
    }
    setSelected(square === selected ? null : square);
    begin(e, 'piece', square);
  };

  const onPointerMove = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    if (p.kind === 'draw') {
      const to = squareAt(e.clientX, e.clientY) ?? p.square;
      if (tool !== 'highlight' || e.buttons === 2) setPreview({ from: p.square, to });
      return;
    }
    if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_START_PX) return;
    press.current = { ...p, dragging: true };
    const piece = pieces.find((item) => item.square === p.square);
    const width = rootRef.current?.getBoundingClientRect().width ?? 0;
    if (!piece) return;
    setSelected(p.square);
    setGhost({ piece, x: e.clientX, y: e.clientY, size: width / 8 });
  };

  const onPointerUp = (e: PointerEvent) => {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    reset();
    const to = squareAt(e.clientX, e.clientY);
    if (!to) return;
    if (p.kind === 'draw') onDraw(p.square, tool === 'highlight' && e.button === 0 ? p.square : to);
    else if (p.dragging) tryMove(p.square, to, true);
  };

  return { selected, selectedTargets, ghost, preview, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: reset } };
}
