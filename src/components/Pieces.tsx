import { useId, useMemo } from 'react';
import type { PieceSymbol } from 'chess.js';
import type { Color } from '../types';

import wK from '../assets/pieces/maestro_bw/wk.svg?raw';
import wQ from '../assets/pieces/maestro_bw/wq.svg?raw';
import wR from '../assets/pieces/maestro_bw/wr.svg?raw';
import wB from '../assets/pieces/maestro_bw/wb.svg?raw';
import wN from '../assets/pieces/maestro_bw/wn.svg?raw';
import wP from '../assets/pieces/maestro_bw/wp.svg?raw';
import bK from '../assets/pieces/maestro_bw/bk.svg?raw';
import bQ from '../assets/pieces/maestro_bw/bq.svg?raw';
import bR from '../assets/pieces/maestro_bw/br.svg?raw';
import bB from '../assets/pieces/maestro_bw/bb.svg?raw';
import bN from '../assets/pieces/maestro_bw/bn.svg?raw';
import bP from '../assets/pieces/maestro_bw/bp.svg?raw';

interface PieceSource {
  viewBox: string;
  body: string;
}

/** Keep each SVG's own viewBox and inline markup so source geometry stays intact. */
function parsePiece(raw: string): PieceSource {
  const viewBox = raw.match(/<svg[^>]*\bviewBox="([^"]+)"/)?.[1] ?? '0 0 50 50';
  const body = raw
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/xlink:href=/g, 'href=');
  return { viewBox, body };
}

/**
 * Prefix gradient and clip IDs with the SVG instance ID. The Maestro pieces
 * define gradients with short IDs (a, b, c), so inline copies must not collide.
 * Handles the double-quoted id, url(#id) and href="#id" forms in these files.
 */
function namespaceIds(body: string, prefix: string): string {
  const ids = Array.from(body.matchAll(/\bid="([^"]+)"/g), (match) => match[1]);
  if (ids.length === 0) return body;
  let out = body.replace(/\bid="([^"]+)"/g, (_, id: string) => `id="${prefix}${id}"`);
  for (const id of ids) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out
      .replace(new RegExp(`url\\(#${escaped}\\)`, 'g'), `url(#${prefix}${id})`)
      .replace(new RegExp(`href="#${escaped}"`, 'g'), `href="#${prefix}${id}"`);
  }
  return out;
}

const PIECES: Record<Color, Record<PieceSymbol, PieceSource>> = {
  w: { k: parsePiece(wK), q: parsePiece(wQ), r: parsePiece(wR), b: parsePiece(wB), n: parsePiece(wN), p: parsePiece(wP) },
  b: { k: parsePiece(bK), q: parsePiece(bQ), r: parsePiece(bR), b: parsePiece(bB), n: parsePiece(bN), p: parsePiece(bP) },
};

export function Piece({ type, color }: { type: PieceSymbol; color: Color }) {
  const source = PIECES[color][type];
  const prefix = `p${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-`;
  const body = useMemo(() => namespaceIds(source.body, prefix), [source, prefix]);
  return (
    <svg
      viewBox={source.viewBox}
      preserveAspectRatio="xMidYMid meet"
      fillRule="evenodd"
      clipRule="evenodd"
      className={`cb-piece-svg cb-piece-${type}`}
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: body }}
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
