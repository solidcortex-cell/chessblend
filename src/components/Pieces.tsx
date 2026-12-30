import type { PieceSymbol } from 'chess.js';
import type { Color } from '../types';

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

export function Piece({ type, color }: { type: PieceSymbol; color: Color }) {
  const source = PIECES[color][type];
  return (
    <svg
      viewBox={source.viewBox}
      preserveAspectRatio="xMidYMid meet"
      fillRule="evenodd"
      clipRule="evenodd"
      className={`cb-piece-svg cb-piece-${type}`}
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: source.body }}
    />
  );
}

export function PieceIcon({
  type,
  color,
  size = 32,
}: {
  type: PieceSymbol;
  color: Color;
  size?: number;
}) {
  return (
    <span className="piece-icon" style={{ width: size, height: size }}>
      <Piece type={type} color={color} />
    </span>
  );
}
