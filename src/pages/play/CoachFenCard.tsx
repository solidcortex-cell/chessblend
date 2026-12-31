import { useEffect, useState } from 'react';
import { BookOpen, GraduationCap, Lightbulb, RotateCcw } from 'lucide-react';
import { Button, Card, CardHeader, CollapseButton } from '../../components/ui';
import type { CoachOpening } from '../../data/coachFen';
import type { CoachUpdate } from '../../lib/coachFen';

export interface CoachFenCardProps {
  opening: CoachOpening;
  update: CoachUpdate;
  onRetry: () => void;
}

export function CoachFenCard({ opening, update, onRetry }: CoachFenCardProps) {
  const [open, setOpen] = useState(true);
  const [showBookMove, setShowBookMove] = useState(false);
  const expectedKey = update.expected.join('|');

  useEffect(() => {
    setShowBookMove(false);
  }, [update.detail, expectedKey]);

  return (
    <Card className="coach-fen-card">
      <CardHeader
        icon={<GraduationCap size={18} />}
        title="Coach Fen"
        subtitle={`${opening.name} · ${opening.eco}`}
        action={<CollapseButton open={open} onToggle={() => setOpen((value) => !value)} />}
      />
      {open && (
        <div className="coach-fen-body">
          <div className={`coach-status is-${update.status}`} role="status">
            <span className="coach-status-pill"><BookOpen size={12} /> {update.title}</span>
            <p>{update.detail}</p>
          </div>
          {update.tip && (
            <div className="coach-tip">
              <span className="coach-tip-label"><Lightbulb size={12} /> Coach&apos;s move</span>
              <p>{update.tip}</p>
            </div>
          )}
          {update.expected.length > 0 && (
            <div className="coach-next">
              <span className="coach-tip-label">Your turn · book moves</span>
              {showBookMove ? (
                <div className="coach-book-moves">
                  {update.expected.map((san) => (
                    <span key={san}>{san}</span>
                  ))}
                </div>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => setShowBookMove(true)}>
                  Show book move
                </Button>
              )}
            </div>
          )}
          <div className="coach-plan">
            <span className="coach-tip-label">Plan</span>
            <p>{opening.plan}</p>
            <ul className="coach-plan-list">
              {opening.keyIdeas.map((idea) => (
                <li key={idea}>{idea}</li>
              ))}
            </ul>
          </div>
          {(update.status === 'left-book' || update.status === 'out-of-book' || update.status === 'complete') && (
            <div className="coach-fen-actions">
              <Button variant="secondary" size="sm" onClick={onRetry}>
                <RotateCcw size={14} /> Restart opening
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
