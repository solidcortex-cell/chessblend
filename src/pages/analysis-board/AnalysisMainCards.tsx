import { Crosshair, Lightbulb, LoaderCircle, TriangleAlert } from 'lucide-react';
import type { AnalysisCandidate } from '../../lib/analysisBoard';
import { CHESS_PRINCIPLE_LABEL, type ChessPrinciple } from '../../lib/explain';
import type { TacticsFinderReport } from '../../lib/tacticsFinder';
import { Badge, Button, Card, CardHeader, Notice } from '../../components/ui';
import type { GamePrincipleItem, UniquePrincipleItem } from './types';

export type TopMoveInsight = AnalysisCandidate & {
  principle: ChessPrinciple | null;
  tags: string[];
};

export interface TopMovesCardProps {
  engineOn: boolean;
  engineReady: boolean;
  engineLoading: boolean;
  engineError: string | null;
  depth: number;
  sideName: string;
  terminal: string | null | undefined;
  topMoveInsights: TopMoveInsight[];
  onPlayUci: (uci: string) => void;
}

export function TopMovesCard({
  engineOn,
  engineReady,
  engineLoading,
  engineError,
  depth,
  sideName,
  terminal,
  topMoveInsights,
  onPlayUci,
}: TopMovesCardProps) {
  return (
    <Card className="analysis-top-moves-card">
      <CardHeader
        icon={<Lightbulb size={18} />}
        title="Top engine choices"
        subtitle={
          !engineOn
            ? 'Engine is off'
            : engineReady
              ? `Stockfish 19 · depth ${depth} · ${sideName} to move`
              : `Stockfish 19 · depth ${depth}`
        }
        action={<Badge tone={engineReady ? 'green' : 'neutral'}>{engineReady ? '3 lines' : engineOn ? 'Loading' : 'Off'}</Badge>}
      />
      {!engineOn ? (
        <p className="analysis-muted">Turn the engine on to see the top 3 engine moves.</p>
      ) : engineError ? (
        <Notice tone="error" icon={<TriangleAlert size={16} />}>
          <strong>Engine error:</strong> {engineError}
        </Notice>
      ) : !engineReady || engineLoading ? (
        <div className="analysis-loading" role="status">
          <LoaderCircle size={15} className="spin" /> Stockfish is finding the top 3 moves at depth {depth}…
        </div>
      ) : terminal ? (
        <p className="analysis-muted">Game over: {terminal}. There are no engine moves.</p>
      ) : topMoveInsights.length === 0 ? (
        <p className="analysis-muted">Stockfish did not return a move for this position.</p>
      ) : (
        <ol className="analysis-engine-list">
          {topMoveInsights.map((candidate) => (
            <li className="analysis-engine-row" key={`${candidate.rank}-${candidate.uci}`}>
              <span className="analysis-engine-rank">{candidate.rank}</span>
              <div className="analysis-engine-main">
                <div className="analysis-engine-head">
                  <strong>{candidate.label}</strong>
                  <Badge tone={candidate.cpWhite >= 30 ? 'green' : candidate.cpWhite <= -30 ? 'red' : 'neutral'}>
                    {candidate.evalText}
                  </Badge>
                  {candidate.principle && (
                    <Badge tone="blue" title={`Chess principle: ${CHESS_PRINCIPLE_LABEL[candidate.principle]}`}>
                      {CHESS_PRINCIPLE_LABEL[candidate.principle]}
                    </Badge>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="analysis-play-btn"
                    onClick={() => onPlayUci(candidate.uci)}
                    title={`Play ${candidate.san} on the board`}
                  >
                    Play
                  </Button>
                </div>
                {candidate.idea && (
                  <p
                    className="analysis-engine-brief"
                    title={[candidate.idea, candidate.pvSan ? `Line: ${candidate.pvSan}` : '', candidate.tags.join(', ')]
                      .filter(Boolean)
                      .join(' · ')}
                  >
                    {candidate.idea}
                  </p>
                )}
                {candidate.pvSan && (
                  <p
                    className="analysis-engine-brief analysis-engine-pv"
                    title={`Line: ${candidate.pvSan}`}
                  >
                    {candidate.pvSan}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export interface InsightsCardProps {
  engineOn: boolean;
  engineReady: boolean;
  engineLoading: boolean;
  engineError: string | null;
  depth: number;
  tacticsReport: TacticsFinderReport | null;
  gamePrinciples: GamePrincipleItem[];
  currentMovePrinciple: GamePrincipleItem | null;
  uniquePrinciples: UniquePrincipleItem[];
  topMoveInsights: TopMoveInsight[];
}

export function InsightsCard({
  engineOn,
  engineReady,
  engineLoading,
  engineError,
  depth,
  tacticsReport,
  gamePrinciples,
  currentMovePrinciple,
  uniquePrinciples,
  topMoveInsights,
}: InsightsCardProps) {
  return (
    <Card className="analysis-insights-card">
      <CardHeader
        icon={<Crosshair size={18} />}
        title="Tactics finder & key principles"
        subtitle="Live checks for the position and moves on the board. Each note comes from the board or the engine line."
      />
      <div className="analysis-insights-grid">
        <section className="analysis-insight-section">
          <span className="eyebrow">Tactics finder</span>
          {!engineOn ? (
            <p className="analysis-muted">Turn the engine on to see tactical chances in this position.</p>
          ) : engineError ? (
            <Notice tone="error" icon={<TriangleAlert size={16} />}>
              <strong>Engine error:</strong> {engineError}
            </Notice>
          ) : !engineReady || engineLoading ? (
            <div className="analysis-loading" role="status">
              <LoaderCircle size={15} className="spin" /> Stockfish is finding tactics at depth {depth}…
            </div>
          ) : tacticsReport ? (
            <>
              <p className="analysis-insight-summary">{tacticsReport.summary}</p>
              {tacticsReport.motifs.length > 0 && (
                <ul className="analysis-motif-list">
                  {tacticsReport.motifs.map((motif, index) => (
                    <li key={`${motif.kind}-${index}`} className={`tactics-motif is-${motif.kind}`}>
                      <strong>{motif.title}:</strong> {motif.detail}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </section>

        <section className="analysis-insight-section">
          <span className="eyebrow">Key principles</span>
          {gamePrinciples.length === 0 ? (
            <p className="analysis-muted">Play a move or load a PGN game to see the principles used during the game.</p>
          ) : (
            <>
              {currentMovePrinciple && (
                <p className="analysis-principle-current">
                  <span>Move</span>
                  <strong>{currentMovePrinciple.san}</strong>
                  <Badge tone="blue">{currentMovePrinciple.label}</Badge>
                </p>
              )}
              <ul className="analysis-principle-list">
                {uniquePrinciples.map((item) => (
                  <li key={item.principle}>
                    <span>{item.label}</span>
                    <strong>{item.count} {item.count === 1 ? 'move' : 'moves'}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
          {topMoveInsights.some((candidate) => candidate.principle) && (
            <div className="analysis-next-principles">
              <span className="eyebrow">Top move principles</span>
              <div className="analysis-principle-chips">
                {topMoveInsights.map((candidate) =>
                  candidate.principle ? (
                    <Badge key={candidate.uci} tone="blue">
                      {candidate.san}: {CHESS_PRINCIPLE_LABEL[candidate.principle]}
                    </Badge>
                  ) : null,
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </Card>
  );
}
