import type { PieceSymbol } from 'chess.js';
import type { Color, BoardAppearance } from '../types';

import wK from '../assets/pieces/staunty/wk.svg?raw';
import wQ from '../assets/pieces/staunty/wq.svg?raw';
import wR from '../assets/pieces/staunty/wr.svg?raw';
import wB from '../assets/pieces/staunty/wb.svg?raw';
import wN from '../assets/pieces/staunty/wn.svg?raw';
import wP from '../assets/pieces/staunty/wp.svg?raw';
import bK from '../assets/pieces/staunty/bk.svg?raw';
import bQ from '../assets/pieces/staunty/bq.svg?raw';
import bR from '../assets/pieces/staunty/br.svg?raw';
import bB from '../assets/pieces/staunty/bb.svg?raw';
import bN from '../assets/pieces/staunty/bn.svg?raw';
import bP from '../assets/pieces/staunty/bp.svg?raw';

type PieceTheme = BoardAppearance['pieceTheme'];

interface Palette {
  lightTop: string;
  lightStroke: string;
  darkTop: string;
  darkStroke: string;
}

export const PIECE_THEMES: Record<PieceTheme, { label: string; palette: Palette }> = {
  // Default set: Staunty pieces by sadsnake1 (from Lichess, CC BY-NC-SA 4.0).
  // White pieces are white with dark grey outlines; black pieces are charcoal grey.
  neo: {
    label: 'Staunty',
    palette: {
      lightTop: '#ffffff',
      lightStroke: '#3a3a3a',
      darkTop: '#4b4b4b',
      darkStroke: '#141414',
    },
  },
  classic: {
    label: 'Classic',
    palette: {
      lightTop: '#fff6df',
      lightStroke: '#5b371d',
      darkTop: '#6c4a2f',
      darkStroke: '#120804',
    },
  },
  flat: {
    label: 'Flat',
    palette: {
      lightTop: '#f4f6f2',
      lightStroke: '#1a2320',
      darkTop: '#1c2522',
      darkStroke: '#eef5f0',
    },
  },
  ocean: {
    label: 'Ocean',
    palette: {
      lightTop: '#f0feff',
      lightStroke: '#0d4654',
      darkTop: '#1f566d',
      darkStroke: '#031019',
    },
  },
  royal: {
    label: 'Royal',
    palette: {
      lightTop: '#fff9e6',
      lightStroke: '#4d3107',
      darkTop: '#573069',
      darkStroke: '#0c0512',
    },
  },
};

interface PieceSource {
  viewBox: string;
  body: string;
}

/** Keep each SVG's own viewBox and inline markup so source geometry stays intact. */
function parsePiece(raw: string): PieceSource {
  const viewBox = raw.match(/<svg[^>]*\bviewBox="([^"]+)"/)?.[1] ?? '0 0 50 50';
  const body = raw.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return { viewBox, body };
}

const PIECES: Record<Color, Record<PieceSymbol, PieceSource>> = {
  w: { k: parsePiece(wK), q: parsePiece(wQ), r: parsePiece(wR), b: parsePiece(wB), n: parsePiece(wN), p: parsePiece(wP) },
  b: { k: parsePiece(bK), q: parsePiece(bQ), r: parsePiece(bR), b: parsePiece(bB), n: parsePiece(bN), p: parsePiece(bP) },
};

const markupCache = new Map<string, string>();

function markupFor(color: Color, type: PieceSymbol, theme: PieceTheme): string {
  const key = `${theme}:${color}:${type}`;
  const cached = markupCache.get(key);
  if (cached) return cached;
  const p = PIECE_THEMES[theme]?.palette ?? PIECE_THEMES.neo.palette;
  let markup = PIECES[color][type].body;
  if (color === 'w') {
    markup = markup.replaceAll('#f0f0f0', p.lightTop).replaceAll('#3c3c3c', p.lightStroke);
  } else {
    markup = markup.replaceAll('#5f5955', p.darkTop).replaceAll('#1e1e1e', p.darkStroke);
  }
  markupCache.set(key, markup);
  return markup;
}

export function Piece({
  type,
  color,
  theme = 'neo',
  className = '',
  style,
}: {
  type: PieceSymbol;
  color: Color;
  theme?: PieceTheme;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox={PIECES[color][type].viewBox}
      preserveAspectRatio="xMidYMid meet"
      fillRule="evenodd"
      clipRule="evenodd"
      className={`cb-piece-svg cb-piece-${type} ${className}`}
      style={style}
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: markupFor(color, type, theme) }}
    />
  );
}

export function PieceIcon({
  type,
  color,
  theme = 'neo',
  size = 32,
}: {
  type: PieceSymbol;
  color: Color;
  theme?: PieceTheme;
  size?: number;
}) {
  return (
    <span className="piece-icon" style={{ width: size, height: size }}>
      <Piece type={type} color={color} theme={theme} />
    </span>
  );
}
