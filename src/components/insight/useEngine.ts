import { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import type { Color } from '../../types';
import { evalForWhite } from '../../lib/analysis';
import { describeGameOver } from '../../lib/chess';
import { getStockfish, type StockfishResult } from '../../lib/engine';
import { errorText, isAbort } from '../../lib/labels';

/** Wait for the board to settle before searching, so stepping through a game stays smooth. */
const SETTLE_MS = 150;

export function sideToMove(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/** Why the game is over in this position, or null while it goes on. */
export function gameOverReason(fen: string): string | null {
  try {
    const info = describeGameOver(new Chess(fen));
    return info.over ? info.reason || 'The game is over' : null;
  } catch {
    return 'This position is not valid';
  }
}

export interface EngineLines {
  result: StockfishResult | null;
  error: string | null;
  loading: boolean;
}

/** The best lines for a position. A new position cancels the previous search. */
export function useEngineLines(fen: string, { depth = 12, multipv = 3, enabled = true } = {}): EngineLines {
  const key = `${fen}|${depth}|${multipv}`;
  const [state, setState] = useState<{ key: string; result: StockfishResult | null; error: string | null }>({ key: '', result: null, error: null });
  const active = enabled && gameOverReason(fen) === null;
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      getStockfish()
        .analyze(fen, { depth, multipv, signal: controller.signal })
        .then((result) => setState({ key, result, error: null }))
        .catch((err: unknown) => {
          if (!isAbort(err)) setState({ key, result: null, error: errorText(err, 'The engine could not read this position.') });
        });
    }, SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, key, fen, depth, multipv]);
  if (!active) return { result: null, error: null, loading: false };
  const current = state.key === key;
  return { result: current ? state.result : null, error: current ? state.error : null, loading: !current };
}

/** Who is ahead, in centipawns from White's side. Null until the engine answers. */
export function whiteScore(fen: string, result: StockfishResult | null): number | null {
  try {
    const chess = new Chess(fen);
    if (chess.isCheckmate()) return chess.turn() === 'b' ? 10000 : -10000;
    if (chess.isGameOver()) return 0;
  } catch {
    return null;
  }
  const top = result?.lines[0];
  return top ? evalForWhite(top.cp, sideToMove(fen)) : null;
}
