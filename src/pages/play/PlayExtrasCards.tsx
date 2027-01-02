import { useState, type Dispatch, type SetStateAction } from 'react';
import { Bot, Lightbulb, LoaderCircle, X } from 'lucide-react';
import { Button, Card, CardHeader, CollapseButton } from '../../components/ui';
import type { LegendBot } from '../../data/legends';
import type { BotTopMove } from '../../lib/bot';
import type { TopMove } from '../../lib/topMoves';
import type { Color } from '../../types';
import type { BotInfo, PlayState } from './playCore';

export interface PlayExtrasCardsProps {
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
  /** Render only one of the two cards: top engine moves or bot top 3. */
  part?: 'all' | 'topMoves' | 'botTop';
}

export function PlayExtrasCards(props: PlayExtrasCardsProps) {
  const {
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
    part = 'all',
  } = props;
  const [topMovesOpen, setTopMovesOpen] = useState(true);
  const [botTopOpen, setBotTopOpen] = useState(true);
  return (
    <>
            {part !== 'botTop' && legend && showTopMoves && (
              <Card className="top-moves-card is-compact" id="top-engine-moves-card">
                <CardHeader
                  icon={<Lightbulb size={15} />}
                  title="Top engine moves"
                  subtitle={
                    topMovesForFen
                      ? `Reckless · depth ${topMovesForFen.depth} · ${topMovesForFen.side === 'w' ? 'White' : 'Black'} to move`
                      : 'Reckless · depth 12'
                  }
                  action={
                    <div className="card-actions">
                      <CollapseButton open={topMovesOpen} onToggle={() => setTopMovesOpen((v) => !v)} />
                      <Button variant="ghost" size="sm" onClick={() => setShowTopMoves(false)} title="Hide the top engine moves">
                        <X size={13} /> Hide
                      </Button>
                    </div>
                  }
                />
                {topMovesOpen && (<>
                {topMovesLoading && !topMovesForFen ? (
                  <div className="top-moves-state"><LoaderCircle size={15} className="spin" /> Reckless is finding the top engine moves…</div>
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
                <p className="top-moves-note">Scores are from White&apos;s view. Positive favours White; negative favours Black. M means mate in that many moves.</p>
                </>)}
              </Card>
            )}

            {part !== 'topMoves' && !selfPlay && (
            <Card className="bot-top-card">
              <CardHeader
                icon={<Bot size={18} />}
                title={`${botName} top 3 moves`}
                subtitle={botTopSubtitle}
                action={<CollapseButton open={botTopOpen} onToggle={() => setBotTopOpen((v) => !v)} />}
              />
              {botTopOpen && (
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
                              {choice.cpl > 0 ? `−${(choice.cpl / 100).toFixed(2)} pawns from best` : 'best move'}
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
                      : botTopMode === 'maia+reckless+history'
                        ? `Percentages are this bot’s real pick chances, blended from Maia-3 policy, learned history and Reckless move quality. They sum to 100% over all legal moves.`
                        : botTopMode === 'maia+history'
                          ? `Percentages are this bot’s real pick chances, blended from Maia-3 policy and learned history. Reckless is unavailable, so quality filtering is off. They sum to 100% over all legal moves.`
                          : `Percentages are this bot’s real pick chances, blended from Reckless move quality and learned history. Maia-3 is unavailable. They sum to 100% over all legal moves.`}
                  </p>
                </>
              ) : (
                <p className="bot-top-empty">
                  Make a move and {botName}’s top 3 replies will appear here with the chance of each move. While {botName} thinks, the percentages update live.
                </p>
              )}
              </div>
              )}
            </Card>
            )}
    </>
  );
}
