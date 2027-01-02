import { Bookmark } from 'lucide-react';
import { Badge, Button } from '../../components/ui';
import type { AnalysisCandidate, TacticsPlan } from '../../lib/analysisBoard';

export function CandidateCard({
  candidate,
  showIdea,
  onPlay,
  onSaveSequence,
}: {
  candidate: AnalysisCandidate;
  showIdea: boolean;
  onPlay: (uci: string) => void;
  onSaveSequence?: (candidate: AnalysisCandidate) => void;
}) {
  const tone = candidate.cpWhite >= 30 ? 'green' : candidate.cpWhite <= -30 ? 'red' : 'neutral';
  return (
    <div className="analysis-line">
      <div className="analysis-line-head">
        <Badge tone={tone} className="analysis-line-eval">{candidate.evalText}</Badge>
        <strong>{candidate.label}</strong>
        <Button
          variant="ghost"
          size="sm"
          className="analysis-play-btn"
          onClick={() => onPlay(candidate.uci)}
          title={`Play ${candidate.san} on the board`}
        >
          Play
        </Button>
        {onSaveSequence && (
          <Button
            variant="secondary"
            size="sm"
            className="analysis-play-btn"
            onClick={() => onSaveSequence(candidate)}
            title={`Save the ${candidate.san} line as a sequence in your repertoire`}
          >
            <Bookmark size={13} /> Save sequence
          </Button>
        )}
      </div>
      {showIdea && <p className="analysis-line-idea">{candidate.idea}</p>}
      {candidate.pvSan && <p className="analysis-line-pv">{candidate.pvSan}</p>}
    </div>
  );
}

export function TacticsPlanView({
  plan,
  onPlay,
  onSaveSequence,
}: {
  plan: TacticsPlan;
  onPlay: (uci: string) => void;
  onSaveSequence?: (candidate: AnalysisCandidate) => void;
}) {
  return (
    <div className="analysis-tool-body">
      <div className="analysis-tool-head">
        <span className="eyebrow">Tactics planner</span>
        <h4>{plan.opening.name}</h4>
      </div>
      <p className="analysis-tool-summary">{plan.summary}</p>

      <section className="analysis-plan-section">
        <h5>
          {plan.opening.planSide
            ? `Typical plan for ${plan.opening.planSide === 'w' ? 'White' : 'Black'}${plan.opening.planSide !== plan.sideToMove ? ' (opponent)' : ''}`
            : 'Opening ideas'}
          {plan.opening.eco ? ` · ${plan.opening.eco}` : ''}
        </h5>
        {plan.opening.known && plan.opening.variation && plan.opening.variation !== plan.opening.name && (
          <p className="analysis-plan-variation">{plan.opening.variation}</p>
        )}
        <ul className="analysis-plan-list">
          {plan.opening.plans.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      </section>

      <section className="analysis-plan-section">
        <h5>Ideas for this position</h5>
        <ul className="analysis-plan-list">
          {plan.positionIdeas.map((idea, i) => (
            <li key={i}>
              <strong>{idea.title}:</strong> {idea.detail}
            </li>
          ))}
        </ul>
      </section>

      {plan.engineMoves.length > 0 && (
        <section className="analysis-plan-section">
          <h5>Top engine moves</h5>
          <p className="analysis-muted analysis-plan-save-hint">
            Save a line as a tactic sequence. It stays in your repertoire with the position it starts from, so you can label it and step through the moves later.
          </p>
          <div className="analysis-line-list">
            {plan.engineMoves.map((candidate) => (
              <CandidateCard
                key={candidate.rank}
                candidate={candidate}
                showIdea
                onPlay={onPlay}
                onSaveSequence={onSaveSequence}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
