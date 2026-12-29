import { Check, Lightbulb, LoaderCircle, Sparkles, TrendingDown, TriangleAlert } from 'lucide-react';
import type { GameReview, ReviewItem } from '../lib/review';
import { MOVE_CLASS_LABEL } from '../lib/explain';
import type { MoveClass } from '../types';
import { Avatar, Badge, ProgressBar } from './ui';

const CLASS_TONE: Record<MoveClass, 'green' | 'blue' | 'neutral' | 'amber' | 'red' | 'purple'> = {
  brilliant: 'purple',
  best: 'green',
  excellent: 'green',
  good: 'blue',
  inaccuracy: 'amber',
  mistake: 'red',
  blunder: 'red',
};

function ReviewMoveList({
  items,
  empty,
  botName,
  onSelectPly,
}: {
  items: ReviewItem[];
  empty: string;
  botName: string;
  onSelectPly: (ply: number) => void;
}) {
  if (!items.length) return <p className="review-empty">{empty}</p>;
  return (
    <div className="review-list">
      {items.map((item) => (
        <button
          type="button"
          key={`${item.side}-${item.ply}`}
          className="review-move"
          onClick={() => onSelectPly(item.ply)}
          title="Show this move on the board and explain it"
        >
          <span className="review-move-head">
            <strong>{item.moveLabel}</strong>
            <Badge tone={CLASS_TONE[item.cls]}>{MOVE_CLASS_LABEL[item.cls]}</Badge>
            <span className="review-move-side">{item.side === 'player' ? 'You' : botName}</span>
          </span>
          <span className="review-move-note">{item.note}</span>
        </button>
      ))}
    </div>
  );
}

export function GameReviewPanel({
  review,
  running,
  error,
  progress,
  botName,
  accent,
  image,
  onSelectPly,
}: {
  review: GameReview | null;
  running: boolean;
  error: string | null;
  progress: { done: number; total: number };
  botName: string;
  accent?: string;
  image?: string;
  onSelectPly: (ply: number) => void;
}) {
  return (
    <div className="review-panel">
      <div className="review-head">
        <Avatar name={botName} size={40} tone={accent} image={image} />
        <div className="review-head-text">
          <span className="eyebrow">Post-game review</span>
          <strong>{botName} reviews your game</strong>
          <small>
            Every move checked with Stockfish 19{review ? ` at depth ${review.depth}` : ''}. The notes come from the engine
            check, not from invented history.
          </small>
        </div>
      </div>

      {running && (
        <div className="review-running" role="status">
          <LoaderCircle size={16} className="spin" />
          <div>
            <strong>{botName} is looking over the game…</strong>
            <span>
              {progress.total > 0 ? `${progress.done} of ${progress.total} positions checked` : 'Starting the engine…'}
            </span>
          </div>
          <ProgressBar value={progress.done} max={Math.max(1, progress.total)} tone="green" />
        </div>
      )}

      {error && !running && (
        <p className="review-error">
          <TriangleAlert size={15} /> The review could not finish: {error}
        </p>
      )}

      {review && (
        <>
          <p className="review-overview">{review.overview}</p>

          <div className="review-kpis">
            <div>
              <span>Your accuracy</span>
              <strong>{review.accuracy.toFixed(0)}%</strong>
            </div>
            <div>
              <span>Your ACPL</span>
              <strong>{review.acpl.toFixed(0)} cp</strong>
            </div>
            <div>
              <span>Best moves</span>
              <strong>
                {review.bestMoves} / {review.moves}
              </strong>
            </div>
            <div>
              <span>Blunders</span>
              <strong>{review.counts.blunder}</strong>
            </div>
            <div>
              <span>Brilliancies</span>
              <strong>{review.counts.brilliant}</strong>
            </div>
            <div>
              <span>{review.botName} accuracy</span>
              <strong>{review.botAccuracy.toFixed(0)}%</strong>
            </div>
          </div>

          <div className="review-grid">
            <section className="review-section">
              <h4>
                <Sparkles size={15} /> Strengths
              </h4>
              <ul className="review-points is-good">
                {review.strengths.map((line, i) => (
                  <li key={i}>
                    <Check size={14} /> <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="review-section">
              <h4>
                <TrendingDown size={15} /> Weaknesses
              </h4>
              <ul className="review-points is-bad">
                {review.weaknesses.map((line, i) => (
                  <li key={i}>
                    <TriangleAlert size={14} /> <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="review-section">
            <h4>
              <Lightbulb size={15} /> Crucial moments
            </h4>
            <ReviewMoveList
              items={review.crucial}
              empty="No big swings: the evaluation stayed fairly steady."
              botName={review.botName}
              onSelectPly={onSelectPly}
            />
          </section>

          <section className="review-section">
            <h4>
              <TriangleAlert size={15} /> Blunders
            </h4>
            <ReviewMoveList
              items={review.blunders}
              empty="No blunders. You kept the game within reach."
              botName={review.botName}
              onSelectPly={onSelectPly}
            />
          </section>

          <section className="review-section">
            <h4>
              <Sparkles size={15} /> Brilliants
            </h4>
            <ReviewMoveList
              items={review.brilliancies}
              empty="No brilliancies this game."
              botName={review.botName}
              onSelectPly={onSelectPly}
            />
          </section>
        </>
      )}
    </div>
  );
}
