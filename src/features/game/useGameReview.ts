import { useEffect, useMemo, useState } from 'react';
import type { Color, StoredGame } from '../../types';
import { analyzeGame, evalForWhite } from '../../lib/analysis';
import type { BlendBook } from '../../lib/blend';
import type { BotGameState } from '../../lib/botGame';
import { getStockfish } from '../../lib/engine';
import { errorText, isAbort } from '../../lib/labels';
import { classifyOpening } from '../../lib/openings';
import { buildGameReview, type GameReview } from '../../lib/review';

const DEPTH = 8;
const LINES = 5;

interface ReviewState {
  review: GameReview | null;
  /** Score after each half-move, from White's side, in centipawns. */
  scores: number[];
  progress: { done: number; total: number };
  error: string | null;
}

const EMPTY: ReviewState = { review: null, scores: [], progress: { done: 0, total: 0 }, error: null };

interface Options {
  game: BotGameState;
  playerColor: Color;
  botName: string;
  book: BlendBook;
}

/** Checks the whole game once it is over. Undoing the ending cancels it. */
export function useGameReview({ game, playerColor, botName, book }: Options) {
  const [state, setState] = useState<ReviewState>(EMPTY);
  const { result, moves } = game;

  useEffect(() => {
    setState(EMPTY);
    if (!result || !moves.length) return;
    const controller = new AbortController();
    const san = moves.map((m) => m.san);
    const now = Date.now();
    const record: StoredGame = {
      id: 'review', recordId: 'review', accountId: 'review', platform: 'pgn', opponent: botName, playerColor,
      result: result.outcome, date: now, timeControl: 'untimed', timeClass: 'other', termination: result.termination, moves: san, importedAt: now,
    };
    const evaluate = async (fen: string, depth: number) => {
      const found = await getStockfish().analyze(fen, { depth, multipv: LINES, signal: controller.signal });
      const best = found.bestMove === '(none)' ? '' : found.bestMove;
      const top = [...new Set([best, ...found.lines.map((line) => line.pv[0])].filter(Boolean))].slice(0, LINES);
      return { cp: found.lines[0]?.cp ?? 0, bestMove: best, topMoves: top };
    };
    analyzeGame(record, DEPTH, evaluate, {
      signal: controller.signal,
      onProgress: (progress) => { if (!controller.signal.aborted) setState((prev) => ({ ...prev, progress })); },
    })
      .then((analysis) => {
        if (controller.signal.aborted) return;
        const review = buildGameReview({
          analysis, movesSan: san, playerColor, botName, book,
          resultTitle: result.title, resultReason: result.reason, openingName: classifyOpening(san)?.name ?? null,
        });
        const scores = analysis.evals.map((cp, i) => evalForWhite(cp, i % 2 === 0 ? 'w' : 'b'));
        setState((prev) => ({ ...prev, review, scores }));
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || isAbort(err)) return;
        setState((prev) => ({ ...prev, error: errorText(err, 'The engine stopped before the end.') }));
      });
    return () => controller.abort();
    // A finished game no longer changes, so its result identifies it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  /** The class of every half-move, by 1-based number. */
  const classes = useMemo(() => new Map(state.review?.groups.flatMap((g) => g.items.map((item) => [item.ply, item.cls] as const)) ?? []), [state.review]);

  return { ...state, classes };
}

export type ReviewData = ReturnType<typeof useGameReview>;
