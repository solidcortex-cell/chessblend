import type { Dispatch, SetStateAction } from 'react';
import { ChevronDown, Lightbulb, LoaderCircle, Swords, TriangleAlert } from 'lucide-react';
import type { RefutationReport, TacticsPlan } from '../../lib/analysisBoard';
import { Card, CardHeader, Notice } from '../../components/ui';
import { RefutationView, TacticsPlanView } from './AnalysisToolViews';
import type { AnalysisTool } from './types';

export interface ToolsCardProps {
  tool: AnalysisTool;
  onToolChange: Dispatch<SetStateAction<AnalysisTool>>;
  engineOn: boolean;
  engineError: string | null;
  engineReady: boolean;
  engineLoading: boolean;
  depth: number;
  refutation: RefutationReport | null;
  plan: TacticsPlan | null;
  onPlayUci: (uci: string) => void;
}

export function ToolsCard({
  tool,
  onToolChange,
  engineOn,
  engineError,
  engineReady,
  engineLoading,
  depth,
  refutation,
  plan,
  onPlayUci,
}: ToolsCardProps) {
  const status = !engineOn ? (
    <p className="analysis-muted">Turn the engine on to use this tool.</p>
  ) : engineError ? (
    <Notice tone="error" icon={<TriangleAlert size={16} />}>
      <strong>Engine error:</strong> {engineError}
    </Notice>
  ) : !engineReady || engineLoading ? (
    <div className="analysis-loading" role="status">
      <LoaderCircle size={15} className="spin" /> Reckless is checking this position at depth {depth}…
    </div>
  ) : null;

  return (
    <Card className="analysis-tools-card">
      <CardHeader
        icon={<Lightbulb size={18} />}
        title="Study tools"
        subtitle="Refutation finder and tactics planner for the position on the board."
      />
      <div className="analysis-collapsible-list">
        <section className={`analysis-collapsible${tool === 'refute' ? ' is-open' : ''}`}>
          <button
            type="button"
            className="analysis-collapsible-head"
            aria-expanded={tool === 'refute'}
            aria-controls="analysis-refutation-panel"
            onClick={() => onToolChange((t) => (t === 'refute' ? 'none' : 'refute'))}
          >
            <span><Swords size={15} /> Refutation finder</span>
            <ChevronDown size={15} className="analysis-collapsible-chevron" />
          </button>
          {tool === 'refute' && (
            <div id="analysis-refutation-panel" className="analysis-collapsible-body">
              {status ?? (refutation ? <RefutationView report={refutation} onPlay={(uci) => onPlayUci(uci)} /> : null)}
            </div>
          )}
        </section>
        <section className={`analysis-collapsible${tool === 'plan' ? ' is-open' : ''}`}>
          <button
            type="button"
            className="analysis-collapsible-head"
            aria-expanded={tool === 'plan'}
            aria-controls="analysis-tactics-planner"
            onClick={() => onToolChange((t) => (t === 'plan' ? 'none' : 'plan'))}
          >
            <span><Lightbulb size={15} /> Tactics planner</span>
            <ChevronDown size={15} className="analysis-collapsible-chevron" />
          </button>
          {tool === 'plan' && (
            <div id="analysis-tactics-planner" className="analysis-collapsible-body">
              {status ?? (plan ? <TacticsPlanView plan={plan} onPlay={(uci) => onPlayUci(uci)} /> : null)}
            </div>
          )}
        </section>
      </div>
    </Card>
  );
}
