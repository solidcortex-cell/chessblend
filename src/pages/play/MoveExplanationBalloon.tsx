import { ChevronDown, ChevronUp, Lightbulb, LoaderCircle, X } from 'lucide-react';
import { Avatar, Badge } from '../../components/ui';
import { CHESS_PRINCIPLE_LABEL, MOVE_CLASS_LABEL, moveLabel } from '../../lib/explain';
import type { TacticsFinderReport } from '../../lib/tacticsFinder';
import type { ThreatReport } from '../../lib/threats';
import type { Color } from '../../types';
import type { ExplanationView, PlayMove } from './playCore';

export interface MoveExplanationBalloonProps {
  explanationView: ExplanationView | null;
  selfPlay: boolean;
  botColor: Color;
  botName: string;
  /** Opponent portrait shown inside the balloon when the bot explains its move. */
  botPortrait?: string;
  /** Fallback avatar gradient when the opponent has no photo. */
  botAccent?: string;
  tacticsOpen: boolean;
  onToggleTactics: () => void;
  tacticsPly: number | null;
  tacticsMove: PlayMove | null;
  tacticsLoading: boolean;
  tacticsReport: TacticsFinderReport | null;
  tacticsError: string | null;
  threatsOpen: boolean;
  threatPly: number;
  onToggleThreats: () => void;
  threatMove: PlayMove | null;
  threatReport: ThreatReport | null;
  showSurface: boolean;
  showDeeper: boolean;
  onToggleSurface: () => void;
  onToggleDeeper: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onClose: () => void;
}

function PanelToggle({
  label,
  show,
  onToggle,
  insight = false,
}: {
  label: string;
  show: boolean;
  onToggle: () => void;
  insight?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={show}
      className={`idea-toggle${insight ? ' is-insight' : ''}${show ? ' is-on' : ''}`}
      onClick={onToggle}
    >
      <span className="idea-toggle-track" aria-hidden="true">
        <span className="idea-toggle-thumb" />
      </span>
      <span className="idea-toggle-label">{label}</span>
    </button>
  );
}

export function MoveExplanationBalloon(props: MoveExplanationBalloonProps) {
  const {
    explanationView,
    selfPlay,
    botColor,
    botName,
    botPortrait,
    botAccent,
    tacticsOpen,
    onToggleTactics,
    tacticsPly,
    tacticsMove,
    tacticsLoading,
    tacticsReport,
    tacticsError,
    threatsOpen,
    threatPly,
    onToggleThreats,
    threatMove,
    threatReport,
    showSurface,
    showDeeper,
    onToggleSurface,
    onToggleDeeper,
    collapsed,
    onToggleCollapsed,
    onClose,
  } = props;

  const baseToggles = (
    <>
      <PanelToggle label="Surface" show={showSurface} onToggle={onToggleSurface} />
      <PanelToggle label="Deeper" show={showDeeper} onToggle={onToggleDeeper} />
    </>
  );
  const insightToggles = (
    <>
      <PanelToggle label="Tactics" show={tacticsOpen} onToggle={onToggleTactics} insight />
      <PanelToggle label="Threats" show={threatsOpen} onToggle={onToggleThreats} insight />
    </>
  );
  const collapseButton = (
    <button
      type="button"
      className="icon-btn balloon-collapse-btn"
      onClick={onToggleCollapsed}
      aria-label={collapsed ? 'Expand coaching advice' : 'Collapse coaching advice'}
      title={collapsed ? 'Expand coaching advice' : 'Collapse coaching advice'}
      aria-expanded={!collapsed}
    >
      {collapsed ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronUp size={15} aria-hidden="true" />}
      <span>{collapsed ? 'Show' : 'Hide'}</span>
    </button>
  );

  return (
    <>
      {explanationView ? (() => {
        const { targetPly, targetMove, exp, pending, err, shownPly, shownExp, shownMove } = explanationView;
        const tone = shownExp
          ? shownExp.cls === 'blunder' || shownExp.cls === 'mistake'
            ? 'red'
            : shownExp.cls === 'brilliant'
              ? 'purple'
              : shownExp.cls === 'inaccuracy'
                ? 'amber'
                : 'green'
          : 'neutral';
        const botSpeaker = !selfPlay && shownMove.color === botColor;
        const insightsActive = !collapsed && shownExp && (tacticsOpen || threatsOpen);
        const panelCount = shownExp
          ? insightsActive
            ? (tacticsOpen ? 1 : 0) + (threatsOpen ? 1 : 0)
            : (showSurface ? 1 : 0) + (showDeeper ? 1 : 0)
          : 0;
        const panelsClass = `move-balloon-ideas${panelCount <= 1 ? ' is-single' : ''}${panelCount === 0 ? ' is-none' : ''}`;
        return (
          <div className={`move-balloon${collapsed ? ' is-collapsed' : ''}${botSpeaker ? ' has-speaker' : ''}`} role="status" aria-live="polite">
            <div className="move-balloon-head">
              <span className="move-balloon-title">
                {botSpeaker && <span className="visually-hidden">{botName} says. </span>}
                {botSpeaker ? (
                  <Avatar
                    name={botName}
                    size={collapsed ? 22 : 30}
                    tone={botAccent}
                    image={botPortrait}
                    className="move-balloon-avatar"
                  />
                ) : (
                  <Lightbulb size={15} aria-hidden="true" />
                )}
                <span className="eyebrow">{botSpeaker ? `${botName} says` : 'Move explanation'}</span>
                <strong>{moveLabel(shownPly, shownMove.san)}</strong>
                {shownExp && <Badge tone={tone}>{MOVE_CLASS_LABEL[shownExp.cls]}</Badge>}
                {shownExp && (
                  <Badge tone="blue" className="principle-badge" title="Chess principle this move follows">
                    Principle: {CHESS_PRINCIPLE_LABEL[shownExp.principle]}
                  </Badge>
                )}
                {pending && !exp && (
                  <span className="move-balloon-pending">
                    <LoaderCircle size={12} className="spin" aria-hidden="true" /> Checking {moveLabel(targetPly, targetMove.san)}…
                  </span>
                )}
              </span>
              <span className="move-balloon-actions">
                {!collapsed && (
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={onClose}
                    aria-label="Close move explanation"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
                {collapseButton}
              </span>
            </div>
            {!collapsed && (
              <div
                className={`move-balloon-toggles${insightsActive ? ' is-insights-active' : ''}`}
                role="group"
                aria-label="Explanation panels"
              >
                {baseToggles}
                {shownExp && insightToggles}
              </div>
            )}
            {!collapsed && (shownExp ? (
              <div className={panelsClass}>
                {!insightsActive && showSurface && (
                  <div className="move-idea">
                    <span>Surface idea</span>
                    <p>{shownExp.surface}</p>
                  </div>
                )}
                {!insightsActive && showDeeper && (
                  <div className="move-idea">
                    <span>Deeper idea</span>
                    <p>{shownExp.deeper}</p>
                  </div>
                )}
                {!insightsActive && panelCount === 0 && <p className="move-balloon-ideas-empty">Both ideas are hidden.</p>}
                {tacticsOpen && (
                  <div className="move-idea tactic-idea">
                    <span>
                      Tactics
                      {tacticsPly !== null && tacticsMove ? (
                        <span className="move-idea-move"> · {moveLabel(tacticsPly, tacticsMove.san)}</span>
                      ) : null}
                    </span>
                    {tacticsLoading || (!tacticsReport && !tacticsError) ? (
                      <p className="move-balloon-loading">
                        <LoaderCircle size={12} className="spin" aria-hidden="true" /> Stockfish is finding tactics…
                      </p>
                    ) : tacticsError ? (
                      <p className="move-balloon-error">{tacticsError}</p>
                    ) : tacticsReport ? (
                      <div className="tactics-compact">
                        <p className="tactics-compact-summary">{tacticsReport.summary}</p>
                        {tacticsReport.motifs.length > 0 && (
                          <p className={`tactics-compact-motif is-${tacticsReport.motifs[0].kind}`}>
                            <strong>{tacticsReport.motifs[0].title}:</strong> {tacticsReport.motifs[0].detail}
                          </p>
                        )}
                        {tacticsReport.candidates.length > 0 && (
                          <ul className="tactics-compact-moves">
                            {tacticsReport.candidates.slice(0, 3).map((candidate, index) => (
                              <li key={`${candidate.rank}-${candidate.uci}`}>
                                <i
                                  style={{ background: tacticsReport.arrows[index]?.color ?? '#8be36b' }}
                                  aria-hidden="true"
                                />
                                <strong>{candidate.label}</strong>
                                <span>{candidate.evalText}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : (
                      <p>No tactics to show for this move.</p>
                    )}
                  </div>
                )}
                {threatsOpen && (
                  <div className="move-idea threat-idea">
                    <span>
                      Threats
                      {threatMove ? (
                        <span className="move-idea-move"> · {moveLabel(threatPly, threatMove.san)}</span>
                      ) : null}
                    </span>
                    {threatReport ? (
                      <>
                        {threatReport.threats.length > 0 ? (
                          <ul className="threat-list">
                            {threatReport.threats.map((threat) => (
                              <li key={`${threat.from}-${threat.to}-${threat.kind}`} className={`threat-item is-${threat.kind}`}>
                                <i style={{ background: threat.color }} aria-hidden="true" />
                                <span>{threat.label}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p>
                            {threatReport.checkmate
                              ? 'Checkmate. The game ends here.'
                              : `${threatReport.givenCheck ? 'The move gives check. ' : ''}No new capture or mate threat.${threatReport.ongoingCount > 0 ? ` ${threatReport.ongoingCount} older threat${threatReport.ongoingCount === 1 ? '' : 's'} still on the board.` : ''}`}
                          </p>
                        )}
                        {threatReport.dynamics.length > 0 && (
                          <div className="threat-dynamics">
                            <span>Board dynamics</span>
                            <ul className="dynamics-list">
                              {threatReport.dynamics.map((line, index) => (
                                <li key={index}>{line}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    ) : (
                      <p>No move to analyse for threats.</p>
                    )}
                  </div>
                )}
              </div>
            ) : err ? (
              <p className="move-balloon-error">{err}</p>
            ) : (
              <div className="move-balloon-loading">
                <LoaderCircle size={14} className="spin" aria-hidden="true" />{' '}
                {pending ? 'Stockfish is checking the idea behind this move…' : 'Preparing explanation…'}
              </div>
            ))}
          </div>
        );
      })() : (
        <div className={`move-balloon is-empty${collapsed ? ' is-collapsed' : ''}`} role="status">
          <div className="move-balloon-head">
            <span className="move-balloon-title">
              <Lightbulb size={15} aria-hidden="true" />
              <span className="eyebrow">Move explanation</span>
            </span>
            <span className="move-balloon-actions">
              {collapseButton}
            </span>
          </div>
          {!collapsed && <div className="move-balloon-toggles" role="group" aria-label="Explanation panels">{baseToggles}</div>}
          {!collapsed && (
            <div className={`move-balloon-ideas${showSurface && showDeeper ? '' : showSurface || showDeeper ? ' is-single' : ' is-none'}`}>
              {showSurface && (
                <div className="move-idea">
                  <span>Surface idea</span>
                  <p>Make a move to see what it does on the board.</p>
                </div>
              )}
              {showDeeper && (
                <div className="move-idea">
                  <span>Deeper idea</span>
                  <p>The plan and the Stockfish check will appear here.</p>
                </div>
              )}
              {!showSurface && !showDeeper && <p className="move-balloon-ideas-empty">Both ideas are hidden.</p>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
