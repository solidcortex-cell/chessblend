import { BookOpen, Check, Lightbulb, LoaderCircle, Sparkles, Star, Target, TrendingDown, TriangleAlert } from 'lucide-react';
import type { GameReview, ReviewClass, ReviewItem } from '../lib/review';
import { Avatar, Badge, ProgressBar } from './ui';

const CLASS_TONE: Record<ReviewClass, 'green' | 'blue' | 'neutral' | 'amber' | 'red' | 'purple'> = {
  book: 'blue',
  brilliant: 'purple',
  great: 'green',
  best: 'green',
  tricky: 'amber',
  excellent: 'green',
  inaccuracy: 'amber',
  miss: 'amber',
  mistake: 'red',
  blunder: 'red',
};

const ITEM_LABEL: Record<ReviewClass, string> = {
  book: 'Book',
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  tricky: 'Tricky',
  excellent: 'Excellent',
  inaccuracy: 'Inaccuracy',
  miss: 'Miss',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

function GroupIcon({ cls }: { cls: ReviewClass }) {
  switch (cls) {
    case 'book':
      return <BookOpen size={15} />;
    case 'brilliant':
      return <Sparkles size={15} />;
    case 'great':
      return <Star size={15} />;
    case 'best':
      return <Target size={15} />;
    case 'tricky':
      return <Lightbulb size={15} />;
    case 'excellent':
      return <Check size={15} />;
    case 'inaccuracy':
    case 'miss':
      return <Target size={15} />;
    case 'mistake':
      return <TrendingDown size={15} />;
    default:
      return <TriangleAlert size={15} />;
  }
}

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
            <Badge tone={CLASS_TONE[item.cls]}>{ITEM_LABEL[item.cls]}</Badge>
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
            Every move is checked with Stockfish 19{review ? ` at depth ${review.depth}` : ''}. The notes use the board and
            the engine result, not memorised lines.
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
              <span title="Average centipawn loss: 100 centipawns = 1 pawn. Lower is better.">Average loss per move</span>
              <strong>{(review.acpl / 100).toFixed(2)} pawns</strong>
            </div>
            <div>
              <span>Stockfish top moves</span>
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

          <section className="review-section review-move-section">
            <h4>
              <Star size={15} /> Move review
            </h4>
            <p className="review-group-intro">
              Moves are grouped in priority order, from Book moves at the top down to Blunders at the bottom. Click a move
              to show its quality icon on the board.
            </p>
            <div className="review-groups">
              {review.groups.map((group) => (
                <div className={`review-group review-group-${group.cls}`} key={group.cls}>
                  <div className="review-group-head">
                    <span className="review-group-title">
                      <GroupIcon cls={group.cls} />
                      {group.label}
                      <em>{group.items.length}</em>
                    </span>
                    <p>{group.description}</p>
                  </div>
                  <ReviewMoveList
                    items={group.items}
                    empty={`No ${group.label.toLowerCase()} in this game.`}
                    botName={review.botName}
                    onSelectPly={onSelectPly}
                  />
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
