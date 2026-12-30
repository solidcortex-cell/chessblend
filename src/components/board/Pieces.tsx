import { memo, useId } from 'react';
import type { PieceSymbol } from 'chess.js';
import type { BoardAppearance, Color } from '../../types';
import { PIECE_SHAPES } from './pieceShapes';

type PieceTheme = BoardAppearance['pieceTheme'];

/** fill: the lit face. shade: the side away from the light. edge: the bold outline. mark: lines and eyes. */
interface Tones {
  fill: string;
  shade: string;
  edge: string;
  mark: string;
}

const INK = '#1a1918';

export const PIECE_THEMES: Record<PieceTheme, { label: string; w: Tones; b: Tones }> = {
  neo: { label: 'Classic', w: { fill: '#fbfaf6', shade: '#c9c5bb', edge: INK, mark: INK }, b: { fill: '#66625d', shade: '#2f2d2a', edge: INK, mark: '#d9d5cc' } },
  classic: { label: 'Wood', w: { fill: '#f8e0b8', shade: '#cf9f62', edge: '#3a2210', mark: '#3a2210' }, b: { fill: '#9a5f35', shade: '#542c12', edge: '#241005', mark: '#f0cfa0' } },
  flat: { label: 'Flat', w: { fill: '#ffffff', shade: '#ffffff', edge: INK, mark: INK }, b: { fill: '#454340', shade: '#454340', edge: INK, mark: '#ffffff' } },
  ocean: { label: 'Ocean', w: { fill: '#f4fbfd', shade: '#a9cbd8', edge: '#0f2c3a', mark: '#0f2c3a' }, b: { fill: '#3b85a6', shade: '#163f56', edge: '#081c27', mark: '#cdeaf5' } },
  royal: { label: 'Royal', w: { fill: '#fff4d2', shade: '#ddb552', edge: '#3b2805', mark: '#3b2805' }, b: { fill: '#8350a8', shade: '#3e1c58', edge: '#1a0828', mark: '#ecd6fb' } },
};

const OUTLINE = 8;
const RIM = 12;

/**
 * One piece: a bold outline behind the silhouette, then one soft light from the
 * top left across the whole shape. Black pieces also get a faint light rim, so
 * they never sink into a dark board.
 */
export const Piece = memo(function Piece({ type, color, theme = 'neo' }: { type: PieceSymbol; color: Color; theme?: PieceTheme }) {
  const id = useId();
  const { body, marks = [], dots = [] } = PIECE_SHAPES[type];
  const { fill, shade, edge, mark } = (PIECE_THEMES[theme] ?? PIECE_THEMES.neo)[color];
  const paths = body.map((d) => <path key={d} d={d} />);
  return (
    <svg viewBox="3 3 94 94" aria-hidden="true" focusable="false">
      <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="36" cy="34" r="66">
        <stop offset="0.35" stopColor={fill} />
        <stop offset="1" stopColor={shade} />
      </radialGradient>
      {color === 'b' && <g className="piece-rim" strokeWidth={RIM} strokeLinejoin="round">{paths}</g>}
      <g fill={edge} stroke={edge} strokeWidth={OUTLINE} strokeLinejoin="round">{paths}</g>
      <g fill={`url(#${id})`}>{paths}</g>
      {marks.map((d) => <path key={d} d={d} fill="none" stroke={mark} strokeWidth="4" strokeLinecap="round" />)}
      {dots.map((d) => <path key={d} d={d} fill={mark} />)}
    </svg>
  );
});

export function PieceIcon({ type, color, theme = 'neo', size = 32 }: { type: PieceSymbol; color: Color; theme?: PieceTheme; size?: number }) {
  return <span className="piece-icon" style={{ width: size, height: size }}><Piece type={type} color={color} theme={theme} /></span>;
}
