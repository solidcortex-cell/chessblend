import type { KeyboardEvent } from 'react';
import { ChevronDown, Lightbulb, LoaderCircle, X } from 'lucide-react';
import { Avatar, Badge } from '../../components/ui';
import { CHESS_PRINCIPLE_LABEL, MOVE_CLASS_LABEL, moveLabel } from '../../lib/explain';
import type { TacticsFinderReport } from '../../lib/tacticsFinder';
import type { ThreatReport } from '../../lib/threats';
import type { Color } from '../../types';
import type { ExplanationView, PlayMove } from './playCore';

export type ExplanationTab = 'surface' | 'deeper' | 'tactics' | 'threats';

const TABS: { id: ExplanationTab; label: string }[] = [
  { id: 'surface', label: 'Surface' },
  { id: 'deeper', label: 'Deeper' },
  { id: 'tactics', label: 'Tactics' },
  { id: 'threats', label: 'Threats' },
];

export interface MoveExplanationBalloonProps {
  explanationView: ExplanationView | null;
  selfPlay: boolean;
  botColor: Color;
  botName: string;
  /** Opponent portrait shown in the panel when the bot explains its move. */
  botPortrait?: string;
  /** Fallback avatar gradient when the opponent has no photo. */
  botAccent?: string;
  activeTab: ExplanationTab;
  onTabChange: (tab: ExplanationTab) => void;
  tacticsPly: number | null;
  tacticsMove: PlayMove | null;
  tacticsLoading: boolean;
  tacticsReport: TacticsFinderReport | null;
  tacticsError: string | null;
  threatPly: number;
  threatMove: PlayMove | null;
  threatReport: ThreatReport | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onClose: () => void;
}

export function MoveExplanationBalloon(props: MoveExplanationBalloonProps) {
  const {
    explanationView,
    selfPlay,
    botColor,
    botName,
    botPortrait,
    botAccent,
    activeTab,
    onTabChange,
    tacticsPly,
    tacticsMove,
    tacticsLoading,
    tacticsReport,
    tacticsError,
    threatPly,
    threatMove,
    threatReport,
    collapsed,
    onToggleCollapsed,
    onClose,
  } = props;

  const shownPly = explanationView?.shownPly ?? 0;
  const shownMove = explanationView?.shownMove ?? null;
  const shownExp = explanationView?.shownExp ?? null;
  const pending = explanationView?.pending ?? false;
  const err = explanationView?.err;
  const targetPly = explanationView?.targetPly ?? 0;
  const targetMove = explanationView?.targetMove ?? null;
  const botSpeaker = !!explanationView && !selfPlay && shownMove?.color === botColor;
  const tone = shownExp
    ? shownExp.cls === 'blunder' || shownExp.cls === 'mistake'
      ? 'red'
      : shownExp.cls === 'brilliant'
        ? 'purple'
        : shownExp.cls === 'inaccuracy'
          ? 'amber'
          : 'green'
    : 'neutral';

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = TABS.findIndex((tab) => tab.id === activeTab);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const next = TABS[(current + delta + TABS.length) % TABS.length];
    onTabChange(next.id);
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons[TABS.findIndex((tab) => tab.id === next.id)]?.focus();
  };

  return (
    <section
      className={`move-explain-card${collapsed ? ' is-collapsed' : ''}${botSpeaker ? ' has-speaker' : ''}`}
      aria-label="Move explanation"
    >
      <div className="move-explain-head">
        <div className="move-explain-title">
          {botSpeaker ? (
            <Avatar
              name={botName}
              size={collapsed ? 22 : 28}
              tone={botAccent}
              image={botPortrait}
              className="move-explain-avatar"
            />
          ) : (
            <Lightbulb size={15} aria-hidden="true" />
          )}
          <span className="eyebrow">{botSpeaker ? `${botName} says` : 'Move explanation'}</span>
          {shownMove && <strong>{moveLabel(shownPly, shownMove.san)}</strong>}
          {shownExp && <Badge tone={tone}>{MOVE_CLASS_LABEL[shownExp.cls]}</Badge>}
          {!explanationView && <span className="move-explain-placeholder">Make a move to see it here.</span>}
          {pending && !shownExp && targetMove && (
            <span className="move-explain-pending">
              <LoaderCircle size={12} className="spin" aria-hidden="true" /> Checking {moveLabel(targetPly, targetMove.san)}…
            </span>
          )}
        </div>
        <div className="move-explain-actions">
          {!collapsed && (
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close move explanation"
              title="Close move explanation"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="collapse-btn"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Expand move explanation' : 'Collapse move explanation'}
            title={collapsed ? 'Expand move explanation' : 'Collapse move explanation'}
            aria-expanded={!collapsed}
          >
            <ChevronDown size={16} className={collapsed ? 'is-collapsed' : ''} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div
            className="move-explain-tabs"
            role="tablist"
            aria-label="Move explanation views"
            onKeyDown={onTabKeyDown}
          >
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                tabIndex={activeTab === tab.id ? 0 : -1}
                className={`move-explain-tab${activeTab === tab.id ? ' is-active' : ''}`}
                onClick={() => onTabChange(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="move-explain-body" role="tabpanel" aria-label={TABS.find((tab) => tab.id === activeTab)?.label}>
            {activeTab === 'surface' && (
              <div className="move-explain-section">
                <span className="move-explain-label">What the move does</span>
                {shownExp ? (
                  <p>{shownExp.surface}</p>
                ) : err ? (
                  <p className="move-explain-error">{err}</p>
                ) : (
                  <p className="move-explain-muted">
                    {pending ? 'Reckless is checking the idea behind this move…' : 'Make a move to see what it does on the board.'}
                  </p>
                )}
              </div>
            )}

            {activeTab === 'deeper' && (
              <div className="move-explain-section">
                <span className="move-explain-label">Why it works</span>
                {shownExp ? (
                  <>
                    <p>{shownExp.deeper}</p>
                    <span className="move-explain-principle">
                      Principle: {CHESS_PRINCIPLE_LABEL[shownExp.principle]}
                    </span>
                  </>
                ) : err ? (
                  <p className="move-explain-error">{err}</p>
                ) : (
                  <p className="move-explain-muted">
                    {pending
                      ? 'Reckless is checking the plan and the evaluation…'
                      : 'The plan and the engine check will appear here.'}
                  </p>
                )}
              </div>
            )}

            {activeTab === 'tactics' && (
              <div className="move-explain-section">
                <span className="move-explain-label">
                  Tactics{tacticsPly !== null && tacticsMove ? ` · ${moveLabel(tacticsPly, tacticsMove.san)}` : ''}
                </span>
                {tacticsLoading || (!tacticsReport && !tacticsError && tacticsPly !== null) ? (
                  <p className="move-explain-muted">
                    <LoaderCircle size={13} className="spin" aria-hidden="true" /> Reckless is finding tactics…
                  </p>
                ) : tacticsError ? (
                  <p className="move-explain-error">{tacticsError}</p>
                ) : tacticsReport ? (
                  <>
                    <p className="move-explain-summary">{tacticsReport.summary}</p>
                    {tacticsReport.motifs.map((motif, index) => (
                      <div key={`${motif.kind}-${index}`} className={`move-explain-motif is-${motif.kind}`}>
                        <strong>{motif.title}</strong>
                        <p>{motif.detail}</p>
                      </div>
                    ))}
                    {tacticsReport.candidates.length > 0 && (
                      <ol className="move-explain-candidates">
                        {tacticsReport.candidates.slice(0, 3).map((candidate, index) => (
                          <li key={`${candidate.rank}-${candidate.uci}`}>
                            <div className="move-explain-candidate-head">
                              <i style={{ background: tacticsReport.arrows[index]?.color ?? '#8be36b' }} aria-hidden="true" />
                              <strong>{candidate.label}</strong>
                              <span>{candidate.evalText}</span>
                            </div>
                            <p>{candidate.idea}</p>
                            {candidate.tags.length > 0 && (
                              <p className="move-explain-tags">{candidate.tags.join(' · ')}</p>
                            )}
                            {candidate.pvSan && <p className="move-explain-line">Line: {candidate.pvSan}</p>}
                          </li>
                        ))}
                      </ol>
                    )}
                    {tacticsReport.ideas.length > 0 && (
                      <div className="move-explain-ideas">
                        <span className="move-explain-label">Plan ideas</span>
                        <ul>
                          {tacticsReport.ideas.slice(0, 3).map((idea, index) => (
                            <li key={index}>
                              <strong>{idea.title}:</strong> {idea.detail}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="move-explain-muted">Make a move to find tactics in the position.</p>
                )}
              </div>
            )}

            {activeTab === 'threats' && (
              <div className="move-explain-section">
                <span className="move-explain-label">
                  Threats{threatMove ? ` · ${moveLabel(threatPly, threatMove.san)}` : ''}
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
                          : `${threatReport.givenCheck ? 'The move gives check. ' : ''}No new winning capture or mate threat.${
                              threatReport.ongoingCount > 0
                                ? ` ${threatReport.ongoingCount} older threat${threatReport.ongoingCount === 1 ? '' : 's'} still on the board.`
                                : ''
                            }`}
                      </p>
                    )}
                    <div className="threat-dynamics">
                      <span className="move-explain-label">Board dynamics</span>
                      <ul className="dynamics-list">
                        {threatReport.dynamics.map((line, index) => (
                          <li key={index}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  </>
                ) : (
                  <p className="move-explain-muted">Make a move to see its threats and the board balance.</p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
