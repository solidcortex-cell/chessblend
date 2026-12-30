import type { BotGameResult } from '../../../lib/botGame';
import type { ReviewItem } from '../../../lib/review';
import { FallenIcon, ScalesIcon, TrophyIcon } from '../../../components/icons';
import { Ask, Bar, Button, Problem } from '../../../components/ui';
import { MOVE_MARK } from '../moveMarks';
import type { ReviewData } from '../useGameReview';
import { EvalGraph } from './EvalGraph';

const RESULT_ICON = { win: TrophyIcon, loss: FallenIcon, draw: ScalesIcon };

interface ReviewPanelProps {
  result: BotGameResult;
  data: ReviewData;
  moves: string[];
  ply: number;
  botName: string;
  onSelect: (ply: number) => void;
  onRematch: () => void;
  onNewOpponent: () => void;
}

export function ReviewPanel({ result, data, moves, ply, botName, onSelect, onRematch, onNewOpponent }: ReviewPanelProps) {
  const { review, scores, progress, error } = data;
  const Icon = RESULT_ICON[result.outcome];
  return (
    <div className="review">
      <div className="review-head">
        <Icon size={64} />
        <div><h2>{result.title}</h2><p className="muted">{result.reason}</p></div>
      </div>
      <div className="row">
        <Button look="main" onClick={onRematch}>Rematch</Button>
        <Button onClick={onNewOpponent}>New opponent</Button>
      </div>
      {error && <Problem>The review stopped early. {error}</Problem>}
      {!review && !error && moves.length > 0 && (
        <div className="stack" role="status">
          <p className="muted">Looking back over the game</p>
          <Bar value={progress.done} max={progress.total} label="Review progress" />
        </div>
      )}
      {review && (
        <>
          <EvalGraph scores={scores} moves={moves} ply={ply} onSelect={onSelect} />
          <dl className="versus num">
            <div><dt>You</dt><dd>{Math.round(review.accuracy)}%</dd></div>
            <div><dt>{botName}</dt><dd>{Math.round(review.botAccuracy)}%</dd></div>
          </dl>
          <p className="muted small">Accuracy: how close the moves were to the engine’s best. You found the best move {review.bestMoves} times out of {review.moves}.</p>
          <div>
            <Ask question="Where was it decided?" startOpen><Moments items={review.crucial} empty="Nowhere in particular. The game stayed steady." botName={botName} onSelect={onSelect} /></Ask>
            <Ask question="What did I do well?"><ul className="plain">{review.strengths.map((s) => <li key={s}>{s}</li>)}</ul></Ask>
            <Ask question="What should I work on?"><ul className="plain">{review.weaknesses.map((s) => <li key={s}>{s}</li>)}</ul></Ask>
            <Ask question="How good was every move?">
              {review.groups.filter((g) => g.items.length > 0).map((group) => (
                <Ask key={group.cls} question={`${group.label} (${group.items.length})`}>
                  <p className="muted">{group.description}</p>
                  <Moments items={group.items} empty="" botName={botName} onSelect={onSelect} />
                </Ask>
              ))}
            </Ask>
          </div>
        </>
      )}
    </div>
  );
}

function Moments({ items, empty, botName, onSelect }: { items: ReviewItem[]; empty: string; botName: string; onSelect: (ply: number) => void }) {
  if (!items.length) return <p>{empty}</p>;
  return (
    <ul className="moments">
      {items.map((item) => {
        const mark = MOVE_MARK[item.cls];
        return (
          <li key={item.ply}>
            <button type="button" onClick={() => onSelect(item.ply)}>
              <strong>{item.moveLabel}{mark && <b style={{ background: mark.color }}>{mark.label}</b>}</strong>
              <span className="muted">{item.side === 'player' ? 'You' : botName}</span>
              <span className="moments-note">{item.note}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
