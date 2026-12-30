import type { Dispatch, SetStateAction } from 'react';
import { Bot, Crosshair, Lightbulb, LoaderCircle, X } from 'lucide-react';
import { Button, Card, CardHeader } from '../../components/ui';
import type { LegendBot } from '../../data/legends';
import type { BotTopMove } from '../../lib/bot';
import { moveLabel } from '../../lib/explain';
import type { TacticsFinderReport } from '../../lib/tacticsFinder';
import type { TopMove } from '../../lib/topMoves';
import type { Color } from '../../types';
import type { BotInfo, PlayMove, PlayState } from './playCore';

export interface PlayExtrasCardsProps {
  tacticsPly: number | null;
  setTacticsPly: Dispatch<SetStateAction<number | null>>;
  tacticsMove: PlayMove | null;
  tacticsLoading: boolean;
  tacticsForPly: TacticsFinderReport | null;
  tacticsError: string | null;
  legend: LegendBot | null;
  showTopMoves: boolean;
  setShowTopMoves: Dispatch<SetStateAction<boolean>>;
  topMovesForFen: { depth: number; side: Color; moves: TopMove[] } | null;
  topMovesLoading: boolean;
  topMovesError: string | null;
  botName: string;
  botTopSubtitle: string;
  botThinkingNow: boolean;
  botInfo: BotInfo | null;
  customBotMove: boolean;
  state: PlayState;
  botTopChoices: BotTopMove[];
  botPreviewLive: boolean;
  botTopUsedBook: boolean;
  botTopChosen: { san: string; uci: string; probability: number } | null;
  botTopChosenInList: boolean;
  botTopMode: string | null;
  selfPlay: boolean;
}

export function PlayExtrasCards(props: PlayExtrasCardsProps) {
  const {
    tacticsPly,
    setTacticsPly,
    tacticsMove,
    tacticsLoading,
    tacticsForPly,
    tacticsError,
    legend,
    showTopMoves,
    setShowTopMoves,
    topMovesForFen,
    topMovesLoading,
    topMovesError,
    botName,
    botTopSubtitle,
    botThinkingNow,
    botInfo,
    customBotMove,
    state,
    botTopChoices,
    botPreviewLive,
    botTopUsedBook,
    botTopChosen,
    botTopChosenInList,
    botTopMode,
    selfPlay,
  } = props;
  return (
    <>
            {tacticsPly !== null && (
              <Card className="tactics-finder-card">
                <CardHeader
                  icon={<Crosshair size={18} />}
                  title="Tactics finder"
                  subtitle={
                    tacticsMove && tacticsPly !== null
                      ? `Position after ${moveLabel(tacticsPly, tacticsMove.san)} · Stockfish 19 · depth 12`
                      : 'Position tactics and ideas · Stockfish 19 · depth 12'
                  }
                  action={
                    <Button variant="ghost" size="sm" onClick={() => setTacticsPly(null)}>
                      <X size={14} /> Close
                    </Button>
                  }
                />
                {tacticsLoading || (!tacticsForPly && !tacticsError) ? (
                  <div className="top-moves-state">
                    <LoaderCircle size={15} className="spin" /> Stockfish is finding tactics and ideas…
                  </div>
                ) : tacticsError ? (
                  <p className="top-moves-error">{tacticsError}</p>
                ) : tacticsForPly ? (
                  <div className="tactics-finder-body">
                    <p className="tactics-summary">{tacticsForPly.summary}</p>
                    {tacticsForPly.motifs.length > 0 && (
                      <section className="analysis-plan-section">
                        <h5>Tactical chances for {tacticsForPly.sideName}</h5>
                        <ul className="analysis-plan-list">
                          {tacticsForPly.motifs.map((motif, index) => (
                            <li key={`${motif.kind}-${index}`} className={`tactics-motif is-${motif.kind}`}>
                              <strong>{motif.title}:</strong> {motif.detail}
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                    {tacticsForPly.candidates.length > 0 && (
                      <section className="analysis-plan-section">
                        <h5>Best moves and detailed explanation</h5>
                        <ol className="tactics-candidates">
                          {tacticsForPly.candidates.map((candidate, index) => (
                            <li className="tactics-candidate" key={`${candidate.rank}-${candidate.uci}`}>
                              <div className="tactics-candidate-head">
                                <span
                                  className="tactics-candidate-dot"
                                  style={{ background: tacticsForPly.arrows[index]?.color ?? '#8be36b' }}
                                />
                                <strong>{candidate.label}</strong>
                                <span className="tactics-candidate-eval">{candidate.evalText}</span>
                              </div>
                              <div className="tactics-tags">
                                {candidate.tags.map((tag) => (
                                  <span key={tag}>{tag}</span>
                                ))}
                              </div>
                              <p>{candidate.explanation}</p>
                            </li>
                          ))}
                        </ol>
                        <p className="tactics-note">Arrows on the board show these candidate moves. Evaluation is from White&apos;s view.</p>
                      </section>
                    )}
                    {tacticsForPly.ideas.length > 0 && (
                      <section className="analysis-plan-section">
                        <h5>Ideas on this board</h5>
                        <ul className="analysis-plan-list">
                          {tacticsForPly.ideas.map((idea, index) => (
                            <li key={index}>
                              <strong>{idea.title}:</strong> {idea.detail}
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                    <section className="analysis-plan-section">
                      <h5>
                        Opening plan
                        {tacticsForPly.opening.eco ? ` · ${tacticsForPly.opening.eco}` : ''}
                      </h5>
                      <p className="analysis-plan-variation">{tacticsForPly.opening.name}</p>
                      <ul className="analysis-plan-list">
                        {tacticsForPly.opening.plans.map((text, index) => (
                          <li key={index}>{text}</li>
                        ))}
                      </ul>
                    </section>
                  </div>
                ) : null}
              </Card>
            )}

            {legend && showTopMoves && (
              <Card className="top-moves-card">
                <CardHeader
                  icon={<Lightbulb size={18} />}
                  title="Top 3 recommended moves"
                  subtitle={
                    topMovesForFen
                      ? `Stockfish 19 · depth ${topMovesForFen.depth} · ${topMovesForFen.side === 'w' ? 'White' : 'Black'} to move`
                      : 'Stockfish 19 · depth 12'
                  }
                  action={
                    <Button variant="ghost" size="sm" onClick={() => setShowTopMoves(false)}>
                      <X size={14} /> Hide
                    </Button>
                  }
                />
                {topMovesLoading && !topMovesForFen ? (
                  <div className="top-moves-state"><LoaderCircle size={15} className="spin" /> Stockfish is finding the top 3 moves…</div>
                ) : topMovesError ? (
                  <p className="top-moves-error">{topMovesError}</p>
                ) : topMovesForFen && topMovesForFen.moves.length > 0 ? (
                  <ol className="top-moves-list">
                    {topMovesForFen.moves.map((move) => (
                      <li className="top-move-row" key={`${move.rank}-${move.uci}`}>
                        <span className="top-move-rank">{move.rank}</span>
                        <strong className="top-move-san">{move.san}</strong>
                        <span
                          className={`top-move-eval ${move.whiteCp >= 0 ? 'is-white' : 'is-black'}`}
                          title={`Evaluation: ${move.evalLabel} (from White's view)`}
                        >
                          {move.evalLabel}
                        </span>
                        <span className="top-move-line">
                          {move.continuation.length ? move.continuation.join(' ') : 'Best move'}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="top-moves-state">No legal moves in this position.</p>
                )}
                <p className="top-moves-note">Evaluation is from White&apos;s view. A positive number favours White; a negative number favours Black. M means mate in that many moves.</p>
              </Card>
            )}

            {!selfPlay && (
            <Card className="bot-top-card">
              <CardHeader
                icon={<Bot size={18} />}
                title={`${botName} top 3 moves`}
                subtitle={botTopSubtitle}
              />
              <div className="bot-top-body">
              {botThinkingNow && !botInfo ? (
                <div className="top-moves-state">
                  <LoaderCircle size={15} className="spin" /> {botName} is choosing its move. The top 3 chances will appear here in a moment.
                </div>
              ) : customBotMove && state.turn === state.botColor ? (
                <p className="bot-top-empty">
                  Custom bot move is on. Turn it off to let {botName} choose its move and show its top 3 chances.
                </p>
              ) : botTopChoices.length > 0 ? (
                <>
                  <ol className="bot-top-list">
                    {botTopChoices.map((choice) => (
                      <li className={`bot-top-row ${choice.chosen ? 'is-chosen' : ''}`} key={choice.uci}>
                        <span className="bot-top-rank">{choice.rank}</span>
                        <div className="bot-top-move">
                          <div className="bot-top-move-head">
                            <strong className="bot-top-san">{choice.san}</strong>
                            {choice.chosen && (
                              <span className="bot-top-badge">{botPreviewLive ? 'Bot’s pick' : 'Played'}</span>
                            )}
                          </div>
                          {!botTopUsedBook && (
                            <span className="bot-top-meta">
                              Maia {Math.round(choice.maiaShare * 100)}% · history {Math.round(choice.historyShare * 100)}% ·{' '}
                              {choice.cpl > 0 ? `−${Math.round(choice.cpl)} cp` : 'best'}
                            </span>
                          )}
                        </div>
                        <div className="bot-top-bar" aria-hidden="true">
                          <i style={{ width: `${Math.max(2, choice.probability * 100)}%` }} />
                        </div>
                        <span className="bot-top-pct">{(choice.probability * 100).toFixed(1)}%</span>
                      </li>
                    ))}
                  </ol>
                  {botTopChosen && !botTopChosenInList && (
                    <p className="bot-top-extra">
                      The bot chose <strong>{botTopChosen.san}</strong> ({(botTopChosen.probability * 100).toFixed(1)}%), outside its top 3.
                    </p>
                  )}
                  <p className="bot-top-note">
                    {botTopUsedBook
                      ? `Percentages are this bot’s opening-book weights. A move that occurs more often in its lines gets a higher chance. Only legal book moves are shown.`
                      : botTopMode === 'maia+stockfish+history'
                        ? `Percentages are this bot’s real pick chances, blended from Maia-3 policy, learned history, Stockfish move quality and the current difficulty. They sum to 100% over all legal moves.`
                        : botTopMode === 'maia+history'
                          ? `Percentages are this bot’s real pick chances, blended from Maia-3 policy, learned history and the current difficulty. Stockfish is unavailable, so quality filtering is off. They sum to 100% over all legal moves.`
                          : `Percentages are this bot’s real pick chances, blended from Stockfish move quality, learned history and the current difficulty. Maia-3 is unavailable. They sum to 100% over all legal moves.`}
                  </p>
                </>
              ) : (
                <p className="bot-top-empty">
                  Make a move and {botName}’s top 3 replies will appear here with the chance of each move. While {botName} thinks, the percentages update live.
                </p>
              )}
              </div>
            </Card>
            )}
    </>
  );
}
