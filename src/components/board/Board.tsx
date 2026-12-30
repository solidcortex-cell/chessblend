import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties } from 'react';
import type { BoardAppearance, Color } from '../../types';
import { boardCoordinates } from '../../lib/chess';
import { cx } from '../ui';
import { Arrows } from './Arrows';
import { Piece } from './Pieces';
import { castlingRook, inkOn, readPosition, squaresFor } from './geometry';
import { useBoardPointer, type BoardTool } from './useBoardPointer';
import { useDrawings, type BoardArrow } from './useDrawings';
import './board.css';

export interface BoardMarker {
  square: string;
  label: string;
  color: string;
}

interface BoardProps {
  fen: string;
  orientation: Color;
  appearance: BoardAppearance;
  lastMove?: { from: string; to: string } | null;
  /** The colour that can move now. */
  movable?: Color | null;
  /** The colour that can queue a move while the other side thinks. */
  premovable?: Color | null;
  premove?: { from: string; to: string } | null;
  onMove?: (from: string, to: string) => void;
  onPremove?: (from: string, to: string) => void;
  coordinates?: boolean;
  animations?: boolean;
  /** False for a picture of a position. */
  interactive?: boolean;
  tool?: BoardTool;
  arrows?: BoardArrow[];
  markers?: BoardMarker[];
  hintSquare?: string | null;
  /** The player's drawings disappear when this changes. */
  resetKey?: string | number;
}

const SLIDE_MS = 190;
const NONE: never[] = [];

export function Board({
  fen, orientation, appearance, lastMove = null, movable = null, premovable = null, premove = null, onMove, onPremove,
  coordinates = true, animations = true, interactive = true, tool = 'move', arrows = NONE, markers = NONE, hintSquare = null, resetKey,
}: BoardProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const position = useMemo(() => readPosition(fen), [fen]);
  const squares = useMemo(() => squaresFor(orientation), [orientation]);
  const drawings = useDrawings(resetKey);
  /** Set when a piece was dropped by hand, so it does not slide in a second time. */
  const droppedOn = useRef<string | null>(null);
  const pointer = useBoardPointer({
    rootRef,
    fen,
    pieces: position.pieces,
    handColor: movable ?? premovable,
    enabled: interactive,
    tool,
    onMove: (from, to, dragged) => {
      if (!movable) return onPremove?.(from, to);
      droppedOn.current = dragged ? to : null;
      onMove?.(from, to);
    },
    onDraw: drawings.draw,
    onTouch: drawings.clear,
  });
  const occupied = useMemo(() => new Set(position.pieces.map((p) => p.square)), [position]);

  // Slide the piece that just moved. A piece dropped by hand is already in place.
  const previousFen = useRef(fen);
  useEffect(() => {
    const changed = previousFen.current !== fen;
    previousFen.current = fen;
    if (!changed || !animations || !lastMove || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const slide = (move: { from: string; to: string }) => {
      const el = rootRef.current?.querySelector(`.board-piece[data-square="${move.to}"] svg`);
      const from = boardCoordinates(move.from, orientation);
      const to = boardCoordinates(move.to, orientation);
      el?.animate(
        [{ transform: `translate(${(from.file - to.file) * 100}%, ${(from.rank - to.rank) * 100}%)` }, { transform: 'none' }],
        { duration: SLIDE_MS, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
    };
    if (droppedOn.current !== lastMove.to) slide(lastMove);
    droppedOn.current = null;
    const rook = castlingRook(fen, lastMove);
    if (rook) slide(rook);
    // Only a new position should animate, not a flip or a settings change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen]);

  const place = (square: string): CSSProperties => {
    const at = boardCoordinates(square, orientation);
    return { left: `${at.file * 12.5}%`, top: `${at.rank * 12.5}%` };
  };
  const preview = pointer.preview && pointer.preview.from !== pointer.preview.to ? [pointer.preview] : NONE;
  const colors = { '--board-light': appearance.lightSquare, '--board-dark': appearance.darkSquare } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className={cx('board', interactive && 'is-live', interactive && tool !== 'move' && 'is-drawing')}
      data-board
      dir="ltr"
      translate="no"
      style={colors}
      {...pointer.handlers}
      onContextMenu={(e) => interactive && e.preventDefault()}
    >
      <div className="board-squares" aria-hidden="true">
        {squares.map(({ square, light }, index) => (
          <div
            key={square}
            data-square={square}
            className={cx(
              'sq', light ? 'is-light' : 'is-dark',
              (lastMove?.from === square || lastMove?.to === square) && 'is-last',
              pointer.selected === square && 'is-selected',
              (premove?.from === square || premove?.to === square) && 'is-premove',
              position.checkSquare === square && 'is-check',
              drawings.highlights.has(square) && 'is-drawn',
              hintSquare === square && 'is-hint',
            )}
          >
            {pointer.selectedTargets.includes(square) && <i className={occupied.has(square) ? 'take' : 'dot'} />}
            {coordinates && index % 8 === 0 && <span className="rank">{square[1]}</span>}
            {coordinates && index >= 56 && <span className="file">{square[0]}</span>}
          </div>
        ))}
      </div>
      {position.pieces.map((p) => (
        <div key={`${p.square}${p.color}${p.type}`} data-square={p.square} className={cx('board-piece', pointer.ghost?.piece.square === p.square && 'is-lifted')} style={place(p.square)}>
          <Piece type={p.type} color={p.color} theme={appearance.pieceTheme} />
        </div>
      ))}
      <Arrows arrows={[...arrows, ...drawings.arrows, ...preview]} orientation={orientation} />
      {markers.map((m) => (
        <div key={`${m.square}${m.label}`} className="board-marker" style={place(m.square)}><b style={{ background: m.color, color: inkOn(m.color) }}>{m.label}</b></div>
      ))}
      {pointer.ghost && createPortal(
        <div className="board-ghost" style={{ width: pointer.ghost.size, height: pointer.ghost.size, left: pointer.ghost.x, top: pointer.ghost.y }}>
          <Piece type={pointer.ghost.piece.type} color={pointer.ghost.piece.color} theme={appearance.pieceTheme} />
        </div>,
        document.body,
      )}
    </div>
  );
}
