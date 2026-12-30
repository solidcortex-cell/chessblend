import { useEffect, useMemo, useRef, useState } from 'react';
import type { Color } from '../../types';
import { moveAccuracy } from '../../lib/analysis';
import type { PlayedMove } from '../../lib/botGame';
import { getStockfish } from '../../lib/engine';
import { explainMove, type MoveExplanation } from '../../lib/explain';
import { errorText } from '../../lib/labels';
import { classifyOpening } from '../../lib/openings';

const DEPTH = 9;
const OPENING_PLIES = 24;

type Entry = MoveExplanation | { failed: string };

/** A move is known by the whole line that led to it, so undo never shows stale text. */
function keyFor(moves: PlayedMove[], ply: number): string {
  return moves.slice(0, ply).map((m) => m.uci).join(' ');
}

interface Options {
  moves: PlayedMove[];
  positions: string[];
  /** Explained first; the rest of the game follows. */
  ply: number;
  botColor: Color;
  botName: string;
  enabled: boolean;
}

/** Explains moves one at a time while the coach is open. */
export function useExplanations({ moves, positions, ply, botColor, botName, enabled }: Options) {
  const [entries, setEntries] = useState<ReadonlyMap<string, Entry>>(new Map());
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!enabled || busy.current) return;
    const order = [ply, ...moves.map((_, i) => moves.length - i)];
    const next = order.find((n) => n >= 1 && n <= moves.length && !entries.has(keyFor(moves, n)));
    if (!next) return;
    const move = moves[next - 1];
    const key = keyFor(moves, next);
    busy.current = true;
    const store = (entry: Entry) => {
      busy.current = false;
      if (mounted.current) setEntries((prev) => new Map([...prev, [key, entry]]));
    };
    explainMove({
      fenBefore: positions[next - 1],
      san: move.san,
      uci: move.uci,
      ply: next,
      openingName: classifyOpening(moves.slice(0, Math.min(next, OPENING_PLIES)).map((m) => m.san))?.name ?? null,
      mover: move.color === botColor ? 'bot' : 'player',
      moverName: botName,
      evaluate: (fen, depth) => getStockfish().evaluate(fen, depth),
      depth: DEPTH,
    }).then(store, (err: unknown) => store({ failed: errorText(err, 'The engine could not check this move.') }));
  }, [enabled, moves, positions, ply, entries, botColor, botName]);

  const current = ply > 0 ? entries.get(keyFor(moves, ply)) ?? null : null;

  /** Average accuracy per colour, once every move of the game has been checked. */
  const accuracy = useMemo(() => {
    const done = moves.map((_, i) => entries.get(keyFor(moves, i + 1)));
    const mean = (color: Color) => {
      const scores = done.flatMap((e) => (e && !('failed' in e) && e.turn === color ? [moveAccuracy(e.evalBefore, e.evalAfter)] : []));
      return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    };
    return done.length > 0 && done.every(Boolean) ? { w: mean('w'), b: mean('b') } : null;
  }, [entries, moves]);

  return { current, accuracy };
}
