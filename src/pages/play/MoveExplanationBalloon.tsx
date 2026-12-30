import { Crosshair, Lightbulb, LoaderCircle, Target, X } from 'lucide-react';
import { Badge } from '../../components/ui';
import { CHESS_PRINCIPLE_LABEL, MOVE_CLASS_LABEL, moveLabel } from '../../lib/explain';
import type { ThreatReport } from '../../lib/threats';
import type { Color } from '../../types';
import type { ExplanationView, PlayMove } from './playCore';

export interface MoveExplanationBalloonProps {
  explanationView: ExplanationView | null;
  selfPlay: boolean;
  botColor: Color;
  botName: string;
  tacticsOpen: boolean;
  onToggleTactics: () => void;
  threatsOpen: boolean;
  threatPly: number;
  onToggleThreats: () => void;
  threatMove: PlayMove | null;
  threatReport: ThreatReport | null;
  onClose: () => void;
}

export function MoveExplanationBalloon(props: MoveExplanationBalloonProps) {
  const {
    explanationView,
    selfPlay,
    botColor,
    botName,
    tacticsOpen,
    onToggleTactics,
    threatsOpen,
    threatPly,
    onToggleThreats,
    threatMove,
    threatReport,
    onClose,
  } = props;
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
                return (
                  <div className="move-balloon" role="status" aria-live="polite">
                    <div className="move-balloon-head">
                      <span className="move-balloon-title">
                        <Lightbulb size={15} />
                        <span className="eyebrow">{!selfPlay && shownMove.color === botColor ? `${botName} · explanation` : 'Move explanation'}</span>
                        <strong>{moveLabel(shownPly, shownMove.san)}</strong>
                        {shownExp && <Badge tone={tone}>{MOVE_CLASS_LABEL[shownExp.cls]}</Badge>}
                        {shownExp && (
                          <Badge tone="blue" title="Chess principle this move follows">
                            Principle: {CHESS_PRINCIPLE_LABEL[shownExp.principle]}
                          </Badge>
                        )}
                        {pending && !exp && (
                          <span className="move-balloon-pending">
                            <LoaderCircle size={12} className="spin" /> Checking {moveLabel(targetPly, targetMove.san)}…
                          </span>
                        )}
                      </span>
                      <span className="move-balloon-actions">
                        {shownExp && (
                          <button
                            type="button"
                            className={`balloon-threats-btn ${tacticsOpen ? 'is-active' : ''}`}
                            onClick={onToggleTactics}
                            aria-pressed={tacticsOpen}
                            title="Show tactics and ideas for the position after this move"
                          >
                            <Crosshair size={13} /> Tactics
                          </button>
                        )}
                        {shownExp && (
                          <button
                            type="button"
                            className={`balloon-threats-btn ${threatsOpen ? 'is-active' : ''}`}
                            onClick={onToggleThreats}
                            aria-pressed={threatsOpen}
                            title="Highlight the threats from this move and show the board dynamics"
                          >
                            <Target size={13} /> Threats
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={onClose}
                          aria-label="Close move explanation"
                        >
                          <X size={15} />
                        </button>
                      </span>
                    </div>
                    {shownExp ? (
                      threatsOpen ? (
                        <div className="move-balloon-ideas threat-ideas">
                          <div className="move-idea">
                            <span>Threats{threatMove ? ` after ${moveLabel(threatPly, threatMove.san)}` : ''}</span>
                            {threatReport ? (
                              threatReport.threats.length > 0 ? (
                                <ul className="threat-list">
                                  {threatReport.threats.map((threat) => (
                                    <li key={`${threat.from}-${threat.to}-${threat.kind}`} className={`threat-item is-${threat.kind}`}>
                                      <i style={{ background: threat.color }} />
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
                              )
                            ) : (
                              <p>No move to analyse for threats.</p>
                            )}
                          </div>
                          <div className="move-idea">
                            <span>Board dynamics</span>
                            {threatReport ? (
                              <ul className="dynamics-list">
                                {threatReport.dynamics.map((line, index) => (
                                  <li key={index}>{line}</li>
                                ))}
                              </ul>
                            ) : (
                              <p>Make a move to see the board dynamics.</p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="move-balloon-ideas">
                          <div className="move-idea">
                            <span>Surface idea</span>
                            <p>{shownExp.surface}</p>
                          </div>
                          <div className="move-idea">
                            <span>Deeper idea</span>
                            <p>{shownExp.deeper}</p>
                          </div>
                        </div>
                      )
                    ) : err ? (
                      <p className="move-balloon-error">{err}</p>
                    ) : (
                      <div className="move-balloon-loading">
                        <LoaderCircle size={14} className="spin" />{' '}
                        {pending ? 'Stockfish is checking the idea behind this move…' : 'Preparing explanation…'}
                      </div>
                    )}
                  </div>
                );
              })() : (
                <div className="move-balloon is-empty" role="status">
                  <div className="move-balloon-head">
                    <span className="move-balloon-title">
                      <Lightbulb size={15} />
                      <span className="eyebrow">Move explanation</span>
                    </span>
                  </div>
                  <div className="move-balloon-ideas is-placeholder">
                    <div className="move-idea">
                      <span>Surface idea</span>
                      <p>Make a move to see what it does on the board.</p>
                    </div>
                    <div className="move-idea">
                      <span>Deeper idea</span>
                      <p>The plan and the Stockfish check will appear here.</p>
                    </div>
                  </div>
                </div>
              )}
    </>
  );
}
