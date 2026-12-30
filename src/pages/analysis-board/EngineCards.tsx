import type { Dispatch, SetStateAction } from 'react';
import { Cpu, Lightbulb, LoaderCircle, Swords, TriangleAlert } from 'lucide-react';
import { formatEval } from '../../lib/chess';
import type { AnalysisCandidate, RefutationReport, TacticsPlan } from '../../lib/analysisBoard';
import { Button, Card, CardHeader, Notice } from '../../components/ui';
import { RefutationView, TacticsPlanView } from './AnalysisToolViews';
import { ENGINE_DEPTHS, type AnalysisTool } from './types';

export interface StockfishCardProps {
  engineOn: boolean;
  onToggleEngine: () => void;
  depth: number;
  onDepthChange: (depth: number) => void;
  engineError: string | null;
  engineReady: boolean;
  engineLoading: boolean;
  terminal: string | null | undefined;
  engineCandidates: AnalysisCandidate[];
  evalLabel: string;
  whiteCp: number | null;
}

export function StockfishCard({
  engineOn,
  onToggleEngine,
  depth,
  onDepthChange,
  engineError,
  engineReady,
  engineLoading,
  terminal,
  engineCandidates,
  evalLabel,
  whiteCp,
}: StockfishCardProps) {
  return (
    <Card className="analysis-engine-card">
      <CardHeader
        icon={<Cpu size={18} />}
        title="Stockfish 19"
        subtitle={engineOn ? `Board evaluation at depth ${depth}` : 'Engine is off'}
        action={
          <div className="analysis-engine-actions">
            <select
              className="analysis-depth-select"
              value={depth}
              onChange={(e) => onDepthChange(Number(e.target.value))}
              disabled={!engineOn}
              aria-label="Engine depth"
            >
              {ENGINE_DEPTHS.map((d) => (
                <option key={d} value={d}>Depth {d}</option>
              ))}
            </select>
            <Button
              variant={engineOn ? 'secondary' : 'ghost'}
              size="sm"
              aria-pressed={engineOn}
              onClick={onToggleEngine}
            >
              {engineOn ? 'Engine on' : 'Engine off'}
            </Button>
          </div>
        }
      />
      {!engineOn ? (
        <p className="analysis-muted">Turn the engine on to see the evaluation, the best lines and the tools.</p>
      ) : engineError ? (
        <Notice tone="error" icon={<TriangleAlert size={16} />}>
          <strong>Engine error:</strong> {engineError}
        </Notice>
      ) : !engineReady || engineLoading ? (
        <div className="analysis-loading" role="status">
          <LoaderCircle size={15} className="spin" /> Stockfish is analysing this position at depth {depth}…
        </div>
      ) : terminal ? (
        <p className="analysis-muted">Game over: {terminal}. There are no engine lines.</p>
      ) : engineCandidates.length === 0 ? (
        <p className="analysis-muted">Stockfish did not return a line for this position.</p>
      ) : (
        <div className="analysis-eval-row">
          <div className="analysis-eval-big">{evalLabel}</div>
          <div className="analysis-eval-meta">
            <strong>{formatEval(whiteCp ?? 0)} for White</strong>
            <span>Depth {depth} · {engineCandidates.length} line{engineCandidates.length === 1 ? '' : 's'} · evaluations from White&apos;s side</span>
          </div>
        </div>
      )}
    </Card>
  );
}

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
  return (
    <Card className="analysis-tools-card">
      <CardHeader
        icon={<Lightbulb size={18} />}
        title="Tools"
        subtitle="They use the position shown on the board."
      />
      <div className="analysis-tool-buttons" role="group" aria-label="Analysis tools">
        <Button
          variant={tool === 'refute' ? 'secondary' : 'ghost'}
          className="analysis-tool-btn"
          aria-pressed={tool === 'refute'}
          onClick={() => onToolChange((t) => (t === 'refute' ? 'none' : 'refute'))}
        >
          <Swords size={15} /> Refutation finder
        </Button>
        <Button
          variant={tool === 'plan' ? 'secondary' : 'ghost'}
          className="analysis-tool-btn"
          aria-pressed={tool === 'plan'}
          onClick={() => onToolChange((t) => (t === 'plan' ? 'none' : 'plan'))}
        >
          <Lightbulb size={15} /> Tactics planner
        </Button>
      </div>
      {tool !== 'none' && (
        <div className="analysis-tool-result">
          {!engineOn ? (
            <p className="analysis-muted">Turn the engine on to use this tool.</p>
          ) : engineError ? (
            <Notice tone="error" icon={<TriangleAlert size={16} />}>
              <strong>Engine error:</strong> {engineError}
            </Notice>
          ) : !engineReady || engineLoading ? (
            <div className="analysis-loading" role="status">
              <LoaderCircle size={15} className="spin" /> Stockfish is checking this position at depth {depth}…
            </div>
          ) : tool === 'refute' && refutation ? (
            <RefutationView report={refutation} onPlay={(uci) => onPlayUci(uci)} />
          ) : tool === 'plan' && plan ? (
            <TacticsPlanView plan={plan} onPlay={(uci) => onPlayUci(uci)} />
          ) : null}
        </div>
      )}
    </Card>
  );
}
