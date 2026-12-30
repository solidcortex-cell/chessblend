import { useEffect, useMemo, useRef, useState } from 'react';
import { getStockfish } from '../../lib/engine';
import { errorText, isAbort } from '../../lib/labels';
import { ARROW } from '../../components/board';
import { buildHint, type TopHint } from '../../lib/topMoves';

const DEPTH = 12;

/** The first press points at the piece. The second shows where it goes. */
export function useHint(fen: string, onError: (message: string) => void) {
  const [hint, setHint] = useState<{ fen: string; found: TopHint; full: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const search = useRef<AbortController | null>(null);

  useEffect(() => () => {
    search.current?.abort();
    setBusy(false);
  }, [fen]);

  const current = hint?.fen === fen ? hint : null;
  const ask = async () => {
    if (current) {
      setHint({ ...current, full: true });
      return;
    }
    const controller = new AbortController();
    search.current = controller;
    setBusy(true);
    try {
      const result = await getStockfish().analyze(fen, { depth: DEPTH, multipv: 1, signal: controller.signal });
      const found = buildHint(fen, result.lines[0]?.pv[0] ?? result.bestMove);
      if (found) setHint({ fen, found, full: false });
      setBusy(false);
    } catch (err) {
      if (isAbort(err)) return;
      setBusy(false);
      onError(errorText(err, 'The engine could not find a hint.'));
    }
  };
  const arrows = useMemo(() => (current?.full ? [{ from: current.found.from, to: current.found.to, color: ARROW.hint }] : []), [current]);
  return { busy, ask, square: current?.found.from ?? null, arrows, text: current ? (current.full ? `Play ${current.found.san}` : `Move the ${current.found.piece} on ${current.found.from}`) : null };
}
