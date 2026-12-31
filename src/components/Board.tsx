import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../types';
import { boardCoordinates, kingSquare, START_FEN } from '../lib/chess';
import { resultPillPlacement } from '../lib/boardResult';
import { buildArrowGeometry } from '../lib/boardArrow';
import { isReviewMarkerClass, qualityMarkerFor, type ReviewMarkerClass } from '../lib/moveQuality';
import { Piece } from './Pieces';
import { BoardSpecialFx } from './BoardSpecialFx';
import type { SpecialAnimation } from '../lib/specialAnimations';

export interface BoardArrow {
  from: string;
  to: string;
  color?: string;
}

/** A small badge shown near the top-right corner of a square. */
export interface BoardMarker {
  square: string;
  label: string;
  /** Badge background colour. Defaults to the quality marker colour. */
  color?: string;
  /** Move-quality badge. It sits over the top-right corner of the moved piece. */
  tone?: ReviewMarkerClass;
}

/** Pick dark or white text for a marker background so the symbol stays readable. */
function markerTextColor(hex: string): string {
  const raw = hex.replace('#', '');
  if (raw.length !== 6) return '#ffffff';
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  if (![r, g, b].every(Number.isFinite)) return '#ffffff';
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#101410' : '#ffffff';
}

/** Open-book badge for book moves, matching the brown circle book quality icon. */
function BookMarkerIcon() {
  return (
    <svg className="book-marker-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M11.2 6.7C9.1 5.3 6.4 4.8 3.5 5.4v11.8c2.9-.6 5.6-.1 7.7 1.3 2.1-1.4 4.8-1.9 7.7-1.3V5.4c-2.9-.6-5.6-.1-7.7 1.3Z"
        fill="#fbf8f2"
        stroke="#5b4636"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      <path d="M12 6.7v11.8" stroke="#5b4636" strokeWidth="1.15" strokeLinecap="round" />
      <path
        d="M5.7 8.4c1.4-.2 2.7 0 3.9.6M5.7 10.8c1.4-.2 2.7 0 3.9.6M14.4 9c1.2-.6 2.5-.8 3.9-.6M14.4 11.4c1.2-.6 2.5-.8 3.9-.6"
        stroke="#b7a28c"
        strokeWidth="0.62"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export type AnnotationTool = 'move' | 'arrow' | 'highlight';

interface BoardProps {
  fen: string;
  orientation: Color;
  lastMove?: { from: string; to: string } | null;
  /** Color allowed to make a normal move. Null when it is not a normal turn. */
  movableColor?: Color | null;
  /** Color allowed to queue a premove when it is not their turn. */
  premoveColor?: Color | null;
  onMove?: (from: string, to: string) => void;
  onPremove?: (from: string, to: string) => void;
  premove?: { from: string; to: string } | null;
  coordinates?: boolean;
  animations?: boolean;
  interactive?: boolean;
  /** Active annotation tool. In 'arrow' or 'highlight' mode, left clicks and drags draw marks instead of moving pieces. */
  annotationTool?: AnnotationTool;
  size?: 'play' | 'viewer' | 'hero';
  arrows?: BoardArrow[];
  markers?: BoardMarker[];
  /** Square of a piece to highlight, for example a hint from the top engine move. */
  hintSquare?: string | null;
  /** Squares to highlight as threats, for example targets of the previous move. */
  threatSquares?: string[];
  /** Pieces on these squares are shown at 75% opacity, for example under a review icon. */
  dimmedSquares?: string[];
  resetKey?: string | number;
  /** 3D special move moment drawn over the board. */
  specialAnimation?: SpecialAnimation | null;
  /** Called with the number of arrows the user has drawn on the board. */
  onUserArrowsChange?: (count: number) => void;
  className?: string;
}

interface DragGhost {
  x: number;
  y: number;
  square: string;
  type: PieceSymbol;
  color: Color;
  size: number;
}

function pieceAt(fen: string, square: string): { type: PieceSymbol; color: Color } | null {
  try {
    const chess = new Chess(fen);
    const piece = chess.get(square as Square);
    return piece ? { type: piece.type, color: piece.color } : null;
  } catch {
    return null;
  }
}

function computeTargets(fen: string, color: Color | null): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  if (!color) return map;
  let chess: Chess;
  try {
    chess = new Chess(fen);
    if (chess.turn() !== color) {
      const parts = fen.split(' ');
      parts[1] = color;
      parts[3] = '-';
      chess = new Chess(parts.join(' '));
    }
  } catch {
    return map;
  }
  for (const move of chess.moves({ verbose: true })) {
    if (move.color !== color) continue;
    if (!map[move.from]) map[move.from] = [];
    if (!map[move.from].includes(move.to)) map[move.from].push(move.to);
  }
  return map;
}

function findSquareAt(x: number, y: number): string | null {
  if (typeof document === 'undefined') return null;
  const el = document.elementFromPoint(x, y);
  const squareEl = el?.closest?.('[data-board-root] [data-square]') as HTMLElement | null;
  return squareEl?.dataset.square ?? null;
}

export function Board({
  fen,
  orientation,
  lastMove,
  movableColor = null,
  premoveColor = null,
  onMove,
  onPremove,
  premove,
  coordinates = true,
  animations = true,
  interactive = true,
  annotationTool = 'move',
  size = 'play',
  arrows: externalArrows,
  markers,
  hintSquare = null,
  threatSquares,
  dimmedSquares,
  resetKey,
  specialAnimation = null,
  onUserArrowsChange,
  className = '',
}: BoardProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [ghost, setGhost] = useState<DragGhost | null>(null);
  const [dragSource, setDragSource] = useState<string | null>(null);
  const dragRef = useRef<{ square: string; x: number; y: number; dragging: boolean; pointerId: number } | null>(null);
  const rightRef = useRef<{ square: string; pointerId: number } | null>(null);
  const annotRef = useRef<{ square: string; pointerId: number; mode: 'arrow' | 'highlight' } | null>(null);
  const freeAnnotRef = useRef<{ square: string; pointerId: number } | null>(null);
  const [rightPreview, setRightPreview] = useState<{ from: string; to: string } | null>(null);
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [highlights, setHighlights] = useState<Record<string, true>>({});
  const [externalHidden, setExternalHidden] = useState(false);
  const previousFen = useRef(fen);
  useEffect(() => {
    onUserArrowsChange?.(userArrows.length);
  }, [onUserArrowsChange, userArrows.length]);

  const hintColor: Color | null = movableColor ?? premoveColor;
  const targets = useMemo(() => (selected ? computeTargets(fen, hintColor) : {}), [fen, hintColor, selected]);
  const selectedTargets = selected ? targets[selected] ?? [] : [];

  const board = useMemo(() => {
    let chess: Chess;
    try {
      chess = new Chess(fen);
    } catch {
      chess = new Chess();
    }
    const pieces: { square: string; type: PieceSymbol; color: Color }[] = [];
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell) pieces.push({ square: cell.square, type: cell.type, color: cell.color });
      }
    }
    let checkSq: string | null = null;
    let checkmateSq: string | null = null;
    let winnerSq: string | null = null;
    try {
      if (chess.inCheck()) checkSq = kingSquare(fen, chess.turn());
      if (chess.isCheckmate()) {
        checkmateSq = kingSquare(fen, chess.turn());
        const winner: Color = chess.turn() === 'w' ? 'b' : 'w';
        winnerSq = kingSquare(fen, winner);
      }
    } catch {
      checkSq = null;
    }
    let lastMoveInfo: { from: string; to: string } | null = null;
    if (lastMove) {
      const moved = chess.get(lastMove.to as Square);
      if (moved?.type === 'k' && Math.abs(lastMove.from.charCodeAt(0) - lastMove.to.charCodeAt(0)) === 2) {
        const rank = lastMove.from[1];
        const kingSide = lastMove.to[0] === 'g';
        lastMoveInfo = {
          from: lastMove.from,
          to: lastMove.to,
          // extra fields are ignored by callers; castling rook is handled in animation below
          ...(kingSide ? { rookFrom: `h${rank}`, rookTo: `f${rank}` } : { rookFrom: `a${rank}`, rookTo: `d${rank}` }),
        } as any;
      }
    }
    return { pieces, checkSq, checkmateSq, winnerSq, lastMoveInfo, turn: chess.turn() };
  }, [fen, lastMove]);

  // Clear selection whenever the position changes or turns change.
  useEffect(() => {
    setSelected(null);
    setDragSource(null);
    setGhost(null);
    dragRef.current = null;
  }, [fen, movableColor, premoveColor]);

  useEffect(() => {
    setUserArrows([]);
    setHighlights({});
    setSelected(null);
    setExternalHidden(false);
  }, [resetKey]);

  // A right-click hides the engine arrows and markers until the position changes.
  useEffect(() => {
    setExternalHidden(false);
  }, [fen]);

  // Smooth slide for the last move. Square diffs are visual, so it works flipped.
  useEffect(() => {
    const prev = previousFen.current;
    previousFen.current = fen;
    if (prev === fen || !animations || !lastMove || !rootRef.current) return;
    if (typeof Element === 'undefined' || !(Element.prototype as any).animate) return;
    const root = rootRef.current;
    const animateSquare = (pieceSquare: string, fromSquare: string) => {
      const el = root.querySelector(`.piece-layer [data-square="${pieceSquare}"] .cb-piece-svg`) as HTMLElement | null;
      if (!el || !(el as any).animate) return;
      const from = boardCoordinates(fromSquare, orientation);
      const to = boardCoordinates(pieceSquare, orientation);
      const dx = (from.file - to.file) * 100;
      const dy = (from.rank - to.rank) * 100;
      el.animate(
        [{ transform: `translate(${dx}%, ${dy}%)` }, { transform: 'translate(0, 0)' }],
        { duration: 190, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
    };
    animateSquare(lastMove.to, lastMove.from);
    const info = board.lastMoveInfo as any;
    if (info?.rookFrom && info?.rookTo) animateSquare(info.rookTo, info.rookFrom);
    // We intentionally run only when the position changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen]);

  const clearAnnotations = useCallback(() => {
    setUserArrows([]);
    setHighlights({});
  }, []);

  const clearAllAnnotations = useCallback(() => {
    setUserArrows([]);
    setHighlights({});
    setRightPreview(null);
    setExternalHidden(true);
  }, []);

  const attemptMove = useCallback(
    (from: string, to: string) => {
      if (from === to) return;
      if (movableColor) {
        if (!selectedTargets.includes(to) && movableColor) {
          const map = computeTargets(fen, movableColor);
          if (!(map[from] ?? []).includes(to)) return;
        }
        onMove?.(from, to);
      } else if (premoveColor) {
        onPremove?.(from, to);
      }
      clearAnnotations();
      setSelected(null);
    },
    [fen, movableColor, premoveColor, onMove, onPremove, selectedTargets, clearAnnotations],
  );

  const toggleHighlight = (square: string) => {
    setHighlights((prev) => {
      const next = { ...prev };
      if (next[square]) delete next[square];
      else next[square] = true;
      return next;
    });
  };

  const toggleArrow = (from: string, to: string) => {
    setUserArrows((prev) => {
      const exists = prev.some((a) => a.from === from && a.to === to && !a.color);
      if (exists) return prev.filter((a) => !(a.from === from && a.to === to && !a.color));
      return [...prev.filter((a) => !(a.from === from && a.to === to && !a.color)), { from, to }];
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-promotion-modal]')) return;
    if (e.button === 2) {
      e.preventDefault();
      const square = findSquareAt(e.clientX, e.clientY);
      if (!square) {
        clearAllAnnotations();
        return;
      }
      try {
        rootRef.current?.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic or already-released pointer */
      }
      rightRef.current = { square, pointerId: e.pointerId };
      setRightPreview({ from: square, to: square });
      return;
    }
    if (e.button !== 0) return;
    if (interactive && annotationTool !== 'move') {
      const square = findSquareAt(e.clientX, e.clientY);
      if (!square) return;
      e.preventDefault();
      try {
        rootRef.current?.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic or already-released pointer */
      }
      annotRef.current = { square, pointerId: e.pointerId, mode: annotationTool };
      if (annotationTool === 'arrow') setRightPreview({ from: square, to: square });
      return;
    }
    const square = findSquareAt(e.clientX, e.clientY);
    if (!square) {
      if (interactive) setSelected(null);
      return;
    }
    if (interactive) {
      // Complete a click-to-move if a piece is selected.
      if (selected && selectedTargets.includes(square)) {
        attemptMove(selected, square);
        return;
      }
      const piece = pieceAt(fen, square);
      if (piece && hintColor && piece.color === hintColor) {
        setSelected(square);
        try {
          rootRef.current?.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic or already-released pointer */
        }
        dragRef.current = { square, x: e.clientX, y: e.clientY, dragging: false, pointerId: e.pointerId };
        return;
      }
      if (selected) {
        setSelected(null);
        return;
      }
    }
    // Arrows and highlights work by default on every board: click a square to
    // highlight it, or drag from one square to another to draw an arrow.
    e.preventDefault();
    try {
      rootRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic or already-released pointer */
    }
    freeAnnotRef.current = { square, pointerId: e.pointerId };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (freeAnnotRef.current) {
      const target = findSquareAt(e.clientX, e.clientY);
      setRightPreview(
        target && target !== freeAnnotRef.current.square
          ? { from: freeAnnotRef.current.square, to: target }
          : null,
      );
      return;
    }
    if (annotRef.current) {
      if (annotRef.current.mode === 'arrow') {
        const target = findSquareAt(e.clientX, e.clientY);
        setRightPreview({ from: annotRef.current.square, to: target ?? annotRef.current.square });
      }
      return;
    }
    if (rightRef.current) {
      const target = findSquareAt(e.clientX, e.clientY);
      setRightPreview({ from: rightRef.current.square, to: target ?? rightRef.current.square });
      return;
    }
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dist = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
    if (!drag.dragging && dist < 5) return;
    if (!drag.dragging) {
      drag.dragging = true;
      setDragSource(drag.square);
    }
    const piece = pieceAt(fen, drag.square);
    const root = rootRef.current;
    const rect = root?.getBoundingClientRect();
    if (!piece || !rect) return;
    // The ghost must match a square inside the wooden frame, not the full board.
    const fieldWidth = root?.querySelector('.board-field')?.getBoundingClientRect().width ?? rect.width;
    setGhost({ x: e.clientX, y: e.clientY, square: drag.square, type: piece.type, color: piece.color, size: fieldWidth / 8 });
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (freeAnnotRef.current) {
      const { square: from } = freeAnnotRef.current;
      freeAnnotRef.current = null;
      setRightPreview(null);
      const to = findSquareAt(e.clientX, e.clientY);
      if (to && to !== from) toggleArrow(from, to);
      else if (to === from) toggleHighlight(from);
      return;
    }
    if (annotRef.current) {
      const { square: from, mode } = annotRef.current;
      annotRef.current = null;
      setRightPreview(null);
      const to = findSquareAt(e.clientX, e.clientY);
      if (mode === 'highlight') {
        if (to) toggleHighlight(from);
      } else if (to && to !== from) {
        toggleArrow(from, to);
      }
      return;
    }
    if (rightRef.current) {
      const { square: from } = rightRef.current;
      const to = findSquareAt(e.clientX, e.clientY);
      setRightPreview(null);
      rightRef.current = null;
      if (to && to !== from) {
        toggleArrow(from, to);
      } else {
        // A plain right-click clears every arrow and marker.
        clearAllAnnotations();
      }
      return;
    }
    const drag = dragRef.current;
    if (!drag) return;
    const wasDragging = drag.dragging;
    const from = drag.square;
    dragRef.current = null;
    setGhost(null);
    setDragSource(null);
    if (!wasDragging) return; // a click: keep the piece selected
    const to = findSquareAt(e.clientX, e.clientY);
    if (to && to !== from) attemptMove(from, to);
    else setSelected(null);
  };

  const cancelPointer = () => {
    rightRef.current = null;
    annotRef.current = null;
    freeAnnotRef.current = null;
    setRightPreview(null);
    dragRef.current = null;
    setGhost(null);
    setDragSource(null);
  };

  const orientationWhite = orientation === 'w';
  const files = orientationWhite ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] : ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'];
  const ranks = orientationWhite ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const squares: { square: string; light: boolean }[] = [];
  for (const rank of ranks) {
    for (const file of files) {
      const fileIdx = file.charCodeAt(0) - 97;
      squares.push({ square: `${file}${rank}`, light: (fileIdx + rank) % 2 === 0 });
    }
  }

  const threatSet = useMemo(() => new Set(threatSquares ?? []), [threatSquares]);
  const dimmedSet = useMemo(() => new Set(dimmedSquares ?? []), [dimmedSquares]);
  const allArrows: BoardArrow[] = [...(externalHidden ? [] : (externalArrows ?? [])), ...userArrows];
  if (rightPreview && rightPreview.from !== rightPreview.to) allArrows.push({ from: rightPreview.from, to: rightPreview.to, color: '#f7d36b' });

  return (
    <div className={`cb-board-wrap cb-board-${size} ${className}`}>
      <div
        ref={rootRef}
        className={`cb-board ${interactive ? 'is-interactive' : 'is-static'} ${annotationTool !== 'move' ? 'is-annotating' : ''} ${
          specialAnimation ? `is-special is-special-${specialAnimation.kind}` : ''
        }`}
        data-board-root
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={cancelPointer}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
      >
        <div className="board-field">
        <div className="board-grid" aria-hidden="true">
          {squares.map(({ square, light }) => {
            const isSelected = selected === square || premove?.from === square;
            const isTarget = selectedTargets.includes(square);
            const isLast = lastMove?.from === square || lastMove?.to === square;
            const isPremoveTo = premove?.to === square;
            const isCheckmateSquare = board.checkmateSq === square;
            const isWinnerSquare = board.winnerSq === square;
            const isCheck = board.checkSq === square && !isCheckmateSquare;
            const hl = highlights[square] === true;
            const isHint = hintSquare === square;
            const isThreat = threatSet.has(square);
            return (
              <div
                key={square}
                data-square={square}
                className={[
                  'board-square',
                  light ? 'is-light' : 'is-dark',
                  isLast ? 'is-last' : '',
                  isSelected ? 'is-selected' : '',
                  isCheck ? 'is-check' : '',
                  isCheckmateSquare ? 'is-checkmate' : '',
                  isWinnerSquare ? 'is-winner-square' : '',
                  isPremoveTo ? 'is-premove' : '',
                  hl ? 'is-hl-red' : '',
                  isHint ? 'is-hint' : '',
                  isThreat ? 'is-threat' : '',
                ].join(' ')}
              >
                {isTarget && <span className={`move-hint ${pieceAt(fen, square) ? 'is-capture' : ''}`} />}
              </div>
            );
          })}
        </div>

        <div className="piece-layer" aria-hidden="true">
          {board.pieces.map((p) => {
            const pos = boardCoordinates(p.square, orientation);
            const dragged = dragSource === p.square;
            const isHint = hintSquare === p.square;
            const isThreat = threatSet.has(p.square);
            const isDimmed = dimmedSet.has(p.square);
            const isCheckmatedPiece = p.square === board.checkmateSq;
            const isWinnerKing = p.square === board.winnerSq;
            return (
              <div
                key={`${p.square}-${p.color}${p.type}`}
                data-square={p.square}
                className={`board-piece ${dragged ? 'is-dragging-source' : ''} ${isHint ? 'is-hint' : ''} ${isThreat ? 'is-threat' : ''} ${isDimmed ? 'is-review-dimmed' : ''} ${isCheckmatedPiece ? 'is-checkmated' : ''} ${isWinnerKing ? 'is-winner-king' : ''}`}
                style={{ left: `${pos.file * 12.5}%`, top: `${pos.rank * 12.5}%` }}
              >
                <Piece type={p.type} color={p.color} />
              </div>
            );
          })}
        </div>

        {board.checkmateSq && (() => {
          const matePos = boardCoordinates(board.checkmateSq, orientation);
          const winnerPos = board.winnerSq ? boardCoordinates(board.winnerSq, orientation) : null;
          const matePill = resultPillPlacement(matePos.file, matePos.rank);
          const winnerPill = winnerPos ? resultPillPlacement(winnerPos.file, winnerPos.rank) : null;
          return (
            <div className="board-result-labels">
              <span
                className={`board-result-pill is-checkmate is-${matePill.align}`}
                style={{ left: `${matePill.left}%`, top: `${matePill.top}%` }}
              >
                Checkmate
              </span>
              {winnerPill && (
                <span
                  className={`board-result-pill is-winner is-${winnerPill.align}`}
                  style={{ left: `${winnerPill.left}%`, top: `${winnerPill.top}%` }}
                >
                  Winner
                </span>
              )}
            </div>
          );
        })()}

        {!externalHidden && markers && markers.length > 0 && (
          <div className="board-markers" aria-hidden="true" translate="no">
            {markers.map((marker, idx) => {
              const pos = boardCoordinates(marker.square, orientation);
              const isReview = isReviewMarkerClass(marker.tone);
              const reviewInfo = isReview ? qualityMarkerFor(marker.tone) : null;
              const isBook = isReview && (reviewInfo?.bookIcon === true || marker.tone === 'book');
              const background = marker.color ?? reviewInfo?.color ?? '#22bfae';
              const long = marker.label.length > 2;
              return (
                <span
                  key={`${marker.square}-${idx}`}
                  className={`board-marker ${isReview ? `is-review is-${marker.tone}` : ''}`}
                  style={{
                    left: `${(pos.file + (isReview ? 0.79 : long ? 0.76 : 0.82)) * 12.5}%`,
                    top: `${(pos.rank + (isReview ? 0.21 : 0.18)) * 12.5}%`,
                    background,
                    color: markerTextColor(background),
                    ...(isReview && reviewInfo
                      ? {
                          boxShadow: isBook
                            ? '0 0 0 1px rgba(255, 255, 255, 0.6), 0 3px 8px rgba(0, 0, 0, 0.5)'
                            : `0 0 12px ${reviewInfo.color}cc, 0 3px 8px rgba(0, 0, 0, 0.55)`,
                        }
                      : null),
                  }}
                >
                  {isBook ? <BookMarkerIcon /> : marker.label}
                </span>
              );
            })}
          </div>
        )}

        <svg className="board-arrows" viewBox="0 0 8 8" preserveAspectRatio="none" aria-hidden="true">
          {allArrows.map((arrow, idx) => {
            const a = boardCoordinates(arrow.from, orientation);
            const b = boardCoordinates(arrow.to, orientation);
            const geometry = buildArrowGeometry(a, b);
            const color = arrow.color ?? '#8be36b';
            const linePoints = geometry.linePoints.map((point) => `${point.x},${point.y}`).join(' ');
            return (
              <g key={`${arrow.from}-${arrow.to}-${idx}`} opacity="0.92">
                <polyline
                  points={linePoints}
                  fill="none"
                  stroke={color}
                  strokeWidth="0.13"
                  strokeLinecap="round"
                  strokeLinejoin="miter"
                />
                <polygon
                  points={`${geometry.tip.x},${geometry.tip.y} ${geometry.headLeft.x},${geometry.headLeft.y} ${geometry.headRight.x},${geometry.headRight.y}`}
                  fill={color}
                />
              </g>
            );
          })}
        </svg>

        {premove && (
          <span className="premove-tag" aria-hidden="true">
            PREMOVE
          </span>
        )}

          {specialAnimation && <BoardSpecialFx animation={specialAnimation} orientation={orientation} />}
        </div>

        {coordinates && (
          <div className="board-coords" aria-hidden="true">
            <div className="board-coords-files is-top">
              {files.map((file) => <span key={`top-${file}`}>{file}</span>)}
            </div>
            <div className="board-coords-files is-bottom">
              {files.map((file) => <span key={`bottom-${file}`}>{file}</span>)}
            </div>
            <div className="board-coords-ranks is-left">
              {ranks.map((rank) => <span key={`left-${rank}`}>{rank}</span>)}
            </div>
            <div className="board-coords-ranks is-right">
              {ranks.map((rank) => <span key={`right-${rank}`}>{rank}</span>)}
            </div>
          </div>
        )}
      </div>

      {ghost &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="drag-ghost"
            style={{ left: ghost.x - ghost.size / 2, top: ghost.y - ghost.size / 2, width: ghost.size, height: ghost.size }}
          >
            <Piece type={ghost.type} color={ghost.color} />
          </div>,
          document.body,
        )}
    </div>
  );
}

/** Build a tiny board position from a SAN line for decorative previews. */
export function fenFromLine(moves: string[]): string {
  try {
    const chess = new Chess(START_FEN);
    for (const m of moves as string[]) chess.move(m);
    return chess.fen();
  } catch {
    return START_FEN;
  }
}

export type { Move };
