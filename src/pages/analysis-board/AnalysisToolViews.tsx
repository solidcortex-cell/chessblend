import { Badge, Button } from '../../components/ui';
import type { AnalysisCandidate, RefutationReport, TacticsPlan } from '../../lib/analysisBoard';

export function CandidateCard({
  candidate,
  showIdea,
  onPlay,
}: {
  candidate: AnalysisCandidate;
  showIdea: boolean;
  onPlay: (uci: string) => void;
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
      </div>
      {showIdea && <p className="analysis-line-idea">{candidate.idea}</p>}
      {candidate.pvSan && <p className="analysis-line-pv">{candidate.pvSan}</p>}
    </div>
  );
}

export function RefutationView({ report, onPlay }: { report: RefutationReport; onPlay: (uci: string) => void }) {
  return (
    <div className="analysis-tool-body">
      <div className="analysis-tool-head">
        <span className="eyebrow">Refutation finder</span>
        <h4>
          {report.lastMoveSan
            ? `Reply to ${report.lastMoveSan}`
            : `Top choices for ${report.sideName}`}
        </h4>
      </div>
      <p className="analysis-tool-summary">{report.summary}</p>
      {report.lines.length > 0 && (
        <div className="analysis-line-list">
          {report.lines.map((candidate) => (
            <CandidateCard key={candidate.rank} candidate={candidate} showIdea onPlay={onPlay} />
          ))}
        </div>
      )}
    </div>
  );
}

export function TacticsPlanView({ plan, onPlay }: { plan: TacticsPlan; onPlay: (uci: string) => void }) {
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
          <h5>Top engine choices</h5>
          <div className="analysis-line-list">
            {plan.engineMoves.map((candidate) => (
              <CandidateCard key={candidate.rank} candidate={candidate} showIdea onPlay={onPlay} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
