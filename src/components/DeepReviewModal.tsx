import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Lightbulb,
  LoaderCircle,
  ScanSearch,
  Star,
  TriangleAlert,
} from 'lucide-react';
import type { StoredGame } from '../types';
import type { HistoryGame } from '../lib/gameHistory';
import { analyzeGame, type PositionEvaluator } from '../lib/analysis';
import { classifyOpening } from '../lib/openings';
import { getStockfish } from '../lib/engine';
import {
  buildDeepReview,
  type DeepReview,
  type DeepReviewErrorClass,
  type DeepReviewPhase,
} from '../lib/review';
import { Badge, Modal, ProgressBar } from './ui';

/** Stockfish depth for the Deep Review run. */
export const DEEP_REVIEW_DEPTH = 10;

const ERROR_LABEL: Record<DeepReviewErrorClass, string> = {
  inaccuracy: 'Inaccuracy',
  miss: 'Miss',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

const ERROR_TONE: Record<DeepReviewErrorClass, 'amber' | 'red'> = {
  inaccuracy: 'amber',
  miss: 'amber',
  mistake: 'red',
  blunder: 'red',
};

const deepReviewCache = new Map<string, DeepReview>();
const MAX_CACHED_DEEP_REVIEWS = 12;

function cacheDeepReview(key: string, review: DeepReview): void {
  deepReviewCache.set(key, review);
  while (deepReviewCache.size > MAX_CACHED_DEEP_REVIEWS) {
    const first = deepReviewCache.keys().next().value;
    if (first === undefined) break;
    deepReviewCache.delete(first);
  }
}

function PhaseCard({ phase }: { phase: DeepReviewPhase }) {
  return (
    <section className="deep-review-phase" aria-label={`${phase.label} review`}>
      <div className="deep-review-phase-head">
        <h3>{phase.label}</h3>
        <span>
          {phase.moves} move{phase.moves === 1 ? '' : 's'}
        </span>
      </div>

      <div className="deep-review-elo">
        <strong>{phase.elo !== null ? Math.round(phase.elo) : '—'}</strong>
        <div>
          <span>Estimated Elo</span>
          <small>
            {phase.moves === 0
              ? 'The game did not reach this part.'
              : `Accuracy ${phase.accuracy !== null ? `${phase.accuracy.toFixed(0)}%` : '—'} · average loss ${
                  phase.acpl !== null ? `${(phase.acpl / 100).toFixed(2)} pawns per move` : '—'
                }`}
          </small>
        </div>
      </div>

      <div className="deep-review-block is-mistakes">
        <h4>
          <TriangleAlert size={14} /> Mistakes
          {phase.mistakes.length > 0 && <em>{phase.mistakes.length}</em>}
        </h4>
        {phase.mistakes.length > 0 ? (
          <div className="deep-review-mistakes">
            {phase.mistakes.map((mistake) => (
              <div className="deep-review-mistake" key={mistake.ply}>
                <div className="deep-review-mistake-head">
                  <strong>{mistake.moveLabel}</strong>
                  <Badge tone={ERROR_TONE[mistake.cls]}>{ERROR_LABEL[mistake.cls]}</Badge>
                </div>
                <p className="deep-review-mistake-note">{mistake.note}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="review-empty">{phase.moves > 0 ? 'No mistakes in this part.' : 'No moves in this part.'}</p>
        )}
      </div>

      <div className="deep-review-block">
        <h4>
          <Lightbulb size={14} /> Improvements
        </h4>
        <ul className="deep-review-points">
          {phase.improvements.map((line, i) => (
            <li key={i}>
              <ArrowRight size={13} /> <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="deep-review-block">
        <h4>
          <Star size={14} /> Strong points
        </h4>
        {phase.strengths.length > 0 ? (
          <ul className="deep-review-points is-good">
            {phase.strengths.map((line, i) => (
              <li key={i}>
                <Check size={13} /> <span>{line}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="review-empty">No moves in this part.</p>
        )}
      </div>
    </section>
  );
}

export function DeepReviewModal({ game, onClose }: { game: HistoryGame; onClose: () => void }) {
  const movesSan = useMemo(() => game.moves.map((m) => m.san), [game]);
  const [review, setReview] = useState<DeepReview | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  useEffect(() => {
    const key = `${game.id}|${movesSan.length}`;
    const cached = deepReviewCache.get(key);
    setError(null);
    if (cached) {
      setReview(cached);
      setRunning(false);
      return;
    }
    setReview(null);
    if (movesSan.length === 0) {
      setRunning(false);
      setProgress({ done: 0, total: 0 });
      return;
    }
    const controller = new AbortController();
    setRunning(true);
    setProgress({ done: 0, total: movesSan.length + 1 });
    const stored: StoredGame = {
      id: `history:${game.id}`,
      recordId: `history:${game.id}`,
      accountId: 'history',
      platform: 'pgn',
      opponent: game.botName,
      playerColor: game.playerColor,
      result: game.result,
      date: game.playedAt,
      timeControl: 'untimed',
      timeClass: 'other',
      termination: game.termination,
      moves: movesSan,
      importedAt: game.playedAt,
    };
    const evaluate: PositionEvaluator = async (fen, depth) => {
      const res = await getStockfish().analyze(fen, { depth, multipv: 5 });
      const first = res.lines[0];
      const topMoves = res.lines.map((line) => line.pv[0]).filter(Boolean);
      const best = res.bestMove === '(none)' ? '' : res.bestMove;
      if (best && !topMoves.includes(best)) topMoves.unshift(best);
      return { cp: first ? first.cp : 0, bestMove: best, topMoves: topMoves.slice(0, 5) };
    };
    analyzeGame(stored, DEEP_REVIEW_DEPTH, evaluate, {
      signal: controller.signal,
      onProgress: (p) => {
        if (!controller.signal.aborted) setProgress(p);
      },
    })
      .then((analysis) => {
        if (controller.signal.aborted) return;
        const built = buildDeepReview({
          analysis,
          movesSan,
          playerColor: game.playerColor,
          botName: game.botName,
          openingName: classifyOpening(movesSan)?.name ?? null,
        });
        cacheDeepReview(key, built);
        setReview(built);
        setRunning(false);
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError' || controller.signal.aborted) return;
        setError((err as Error).message || 'The engine stopped.');
        setRunning(false);
      });
    return () => controller.abort();
  }, [game, movesSan]);

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title="Deep Review"
      subtitle={
        <span>
          {game.botName} · {game.title} · You played {game.playerColor === 'w' ? 'White' : 'Black'}
          {review?.opening ? ` · ${review.opening}` : ''}
          {review ? ` · Stockfish depth ${review.depth}` : ''}
        </span>
      }
    >
      <div className="deep-review">
        <p className="deep-review-intro">
          <ScanSearch size={14} /> The game is split into three parts: opening, middlegame and endgame. Each part gets an
          estimated Elo from your moves in that part, plus its mistakes, improvements and strong points. This is a training
          guide from the engine check, not a rating.
        </p>

        {running && (
          <div className="deep-review-running" role="status">
            <LoaderCircle size={16} className="spin" />
            <div>
              <strong>Stockfish is checking every position…</strong>
              <span>
                {progress.total > 0 ? `${progress.done} of ${progress.total} positions checked` : 'Starting the engine…'}
              </span>
            </div>
            <ProgressBar value={progress.done} max={Math.max(1, progress.total)} tone="green" />
          </div>
        )}

        {error && !running && (
          <p className="review-error">
            <TriangleAlert size={15} /> The deep review could not finish: {error}
          </p>
        )}

        {!running && !error && !review && movesSan.length === 0 && (
          <p className="review-empty">No moves were played in this game, so there is nothing to review.</p>
        )}

        {review && (
          <>
            <div className="review-kpis">
              <div>
                <span>Estimated Elo</span>
                <strong>{review.elo !== null ? Math.round(review.elo) : '—'}</strong>
              </div>
              <div>
                <span>Accuracy</span>
                <strong>{review.accuracy !== null ? `${review.accuracy.toFixed(0)}%` : '—'}</strong>
              </div>
              <div>
                <span>Average loss per move</span>
                <strong>{review.acpl !== null ? `${(review.acpl / 100).toFixed(2)} pawns` : '—'}</strong>
              </div>
            </div>

            <div className="deep-review-phases">
              {review.phases.map((phase) => (
                <PhaseCard phase={phase} key={phase.phase} />
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
