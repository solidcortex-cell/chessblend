import openingData from '../data/openings.json';
import { Chess } from 'chess.js';
import { normalizeFenKey } from './chess';

export interface OpeningInfo {
  eco: string;
  name: string;
}

const lookup = new Map<string, OpeningInfo>();
for (const [key, value] of Object.entries(openingData.positions as unknown as Record<string, string[]>)) {
  lookup.set(key, { eco: value[0], name: value[1] });
}

const cache = new Map<string, OpeningInfo | null>();

export const OPENING_SOURCE = openingData.source;

/** True when the position after the given FEN is in the bundled opening table. */
export function isKnownOpeningPosition(fen: string): boolean {
  try {
    return lookupPosition(fen) !== null;
  } catch {
    return false;
  }
}

/**
 * Lichess opening FENs mostly omit the en-passant square while chess.js always
 * records it after a double pawn push. Try the exact position first, then the
 * same position with the en-passant field cleared.
 */
function lookupPosition(fen: string): OpeningInfo | null {
  const key = normalizeFenKey(fen);
  const exact = lookup.get(key);
  if (exact) return exact;
  const parts = key.split(' ');
  if (parts[3] !== '-') {
    parts[3] = '-';
    return lookup.get(parts.join(' ')) ?? null;
  }
  return null;
}

/**
 * Classify an opening from the game's SAN moves. We walk forward and keep the
 * deepest named position, which is the most specific line the game reached.
 */
export function classifyOpening(movesSan: string[], startFen?: string): OpeningInfo | null {
  if (!movesSan.length) return null;
  const cacheKey = `${startFen ?? ''}|${movesSan.slice(0, 36).join(' ')}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey) ?? null;
  let chess: Chess;
  try {
    chess = new Chess(startFen || undefined);
  } catch {
    return null;
  }
  let found: OpeningInfo | null = null;
  for (let i = 0; i < movesSan.length && i < 36; i++) {
    try {
      chess.move(movesSan[i]);
    } catch {
      break;
    }
    const hit = lookupPosition(chess.fen());
    if (hit) found = hit;
  }
  cache.set(cacheKey, found);
  return found;
}

export function openingFamily(name: string | undefined | null): string {
  if (!name) return 'Unclassified';
  const family = name.split(':')[0].trim();
  return family || 'Unclassified';
}

export function openingVariation(name: string | undefined | null): string {
  if (!name) return 'Unclassified';
  const idx = name.indexOf(':');
  return idx >= 0 ? name.slice(idx + 1).trim() || name : name;
}

export function isGambitName(name: string | undefined | null): boolean {
  if (!name || !/gambit/i.test(name)) return false;
  // "Queen's Gambit" lines and declined/refused gambits are ordinary openings, not pawn sacrifices.
  if (/queen['’]s gambit/i.test(name)) return false;
  if (/gambit\s+(declined|refused)|(declined|refused)\s+gambit/i.test(name)) return false;
  return true;
}

export function isTrapName(name: string | undefined | null): boolean {
  if (!name) return false;
  if (/(trap|poisoned|fried liver|legal|englund|halloween)/i.test(name)) return true;
  // Gambit lines count as trap-like openings, except ordinary Queen's Gambit and declined/refused lines.
  return isGambitName(name);
}

/** Fill ECO/opening from the bundled CC0 opening table when headers did not provide them. */
export function resolveOpening(
  movesSan: string[],
  startFen: string | undefined,
  ecoHeader?: string,
  openingHeader?: string,
): { eco?: string; opening?: string } {
  if (openingHeader) {
    const found = classifyOpening(movesSan, startFen);
    return { eco: ecoHeader || found?.eco, opening: openingHeader };
  }
  const found = classifyOpening(movesSan, startFen);
  if (found) return { eco: ecoHeader || found.eco, opening: found.name };
  if (ecoHeader) return { eco: ecoHeader };
  return {};
}
