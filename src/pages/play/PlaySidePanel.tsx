import { useState, type Dispatch, type MouseEvent, type ReactNode, type SetStateAction } from 'react';
import {
  Bot,
  Check,
  Clock,
  Crown,
  GraduationCap,
  Play as PlayIcon,
  RefreshCw,
  SlidersHorizontal,
  Swords,
  Undo2,
  X,
} from 'lucide-react';
import { Avatar, Badge, Button, Card, CardHeader, CollapseButton } from '../../components/ui';
import { LegendOpenings } from '../../components/LegendOpenings';
import { LEGENDS, type LegendBot } from '../../data/legends';
import { GAME_PHASES, PHASE_LABEL } from '../../lib/analysis';
import { summarizeBlendElo, type BlendBook, type BlendData } from '../../lib/blend';
import {
  COACH_FEN,
  COACH_FEN_OPENINGS,
  playerColorForOpening,
  sideName,
  type CoachOpening,
} from '../../data/coachFen';
import type { CoachUpdate } from '../../lib/coachFen';
import { CoachFenCard } from './CoachFenCard';
import { annotationColor, type AnnotationMap } from '../../lib/annotations';
import type { OpeningInfo } from '../../lib/openings';
import type { PageId } from '../../nav';
import { TIME_CLASSES, type BlendConfig, type SavedBot, type TimeClass } from '../../types';
import { TC_LABEL, type BlendMember, type BotInfo, type PlayState } from './playCore';

export interface PlaySidePanelProps {
  /** Right-column cards placed in the requested order around the tools and history. */
  moveExplanation?: ReactNode;
  botTop?: ReactNode;
  /** The compact right-side Tools list shared by all matches. */
  tools?: ReactNode;
  annotations: AnnotationMap;
  annotationsHidden: boolean;
  onOpenNotationMenu: (e: MouseEvent, ply: number, label: string) => void;
  selfPlay: boolean;
  botName: string;
  botAccent: string | undefined;
  botPortrait: string | undefined;
  customBlendName: string;
  blendMembers: BlendMember[];
  setBlendInfoOpen: Dispatch<SetStateAction<boolean>>;
  legend: LegendBot | null;
  legendBook: BlendBook | null;
  coachOpening: CoachOpening | null;
  coachUpdate: CoachUpdate | null;
  coachOpeningId: string;
  onChangeCoachOpening: (openingId: string) => void;
  onRetryCoach: () => void;
  strengthElo: number;
  baseSummary: ReturnType<typeof summarizeBlendElo> | null;
  blend: BlendData;
  activeShares: BlendData['accountShares'];
  activeLegendShares: BlendData['legendShares'];
  selectedTcCount: number;
  playConfig: BlendConfig;
  toggleTcInPlay: (tc: TimeClass) => void;
  onNavigate: (page: PageId) => void;
  state: PlayState;
  movesOpen: boolean;
  setMovesOpen: Dispatch<SetStateAction<boolean>>;
  moveOpening: OpeningInfo | null;
  pairs: { no: number; white?: { san: string; idx: number }; black?: { san: string; idx: number } }[];
  activeViewPly: number | null;
  totalPlies: number;
  jumpToPly: (ply: number) => void;
  returnToLive: () => void;
  takeback: () => void;
  canTakeback: boolean;
  botHold: boolean;
  playHeldBotMove: () => void;
  customBotMove: boolean;
  clearPremove: () => void;
  botInfo: BotInfo | null;
  bots: SavedBot[];
  legendId: string | null;
  selectedBotId: string;
  selectOpponent: (value: string) => void;
  sideChoice: 'w' | 'b' | 'random';
  setSideChoice: Dispatch<SetStateAction<'w' | 'b' | 'random'>>;
  startNewGame: (color: 'w' | 'b' | 'random') => void;
  rematch: () => void;
}

export function PlaySidePanel(props: PlaySidePanelProps) {
  const {
    moveExplanation,
    botTop,
    tools,
    annotations,
    annotationsHidden,
    onOpenNotationMenu,
    selfPlay,
    botName,
    botAccent,
    botPortrait,
    customBlendName,
    blendMembers,
    setBlendInfoOpen,
    legend,
    legendBook,
    coachOpening,
    coachUpdate,
    coachOpeningId,
    onChangeCoachOpening,
    onRetryCoach,
    strengthElo,
    baseSummary,
    blend,
    activeShares,
    activeLegendShares,
    selectedTcCount,
    playConfig,
    toggleTcInPlay,
    onNavigate,
    state,
    movesOpen,
    setMovesOpen,
    moveOpening,
    pairs,
    activeViewPly,
    totalPlies,
    jumpToPly,
    returnToLive,
    takeback,
    canTakeback,
    botHold,
    playHeldBotMove,
    customBotMove,
    clearPremove,
    botInfo,
    bots,
    legendId,
    selectedBotId,
    selectOpponent,
    sideChoice,
    setSideChoice,
    startNewGame,
    rematch,
  } = props;
  const [opponentOpen, setOpponentOpen] = useState(false);
  const [newGameOpen, setNewGameOpen] = useState(true);
  const [decisionOpen, setDecisionOpen] = useState(true);
  const annotationBadge = (ply: number) => {
    if (annotationsHidden || !annotations[ply]) return null;
    return (
      <span className="move-annotation" style={{ color: annotationColor(annotations[ply]) }}>
        {annotations[ply]}
      </span>
    );
  };
  return (
          <aside className="play-side">
            <Card className="opponent-card">
              {selfPlay ? (
                <>
                  <div className="opponent-head">
                    <Avatar name="You" size={52} tone="linear-gradient(140deg, #56647c, #1a2230)" />
                    <div className="opponent-id">
                      <span className="eyebrow">Opponent</span>
                      <div className="opponent-name-row">
                        <h2>Yourself</h2>
                      </div>
                      <div className="opponent-badges">
                        <Badge tone="green"><Swords size={12} /> Two-player local</Badge>
                        <Badge tone="neutral">You play both sides</Badge>
                      </div>
                    </div>
                    <CollapseButton open={opponentOpen} onToggle={() => setOpponentOpen((v) => !v)} />
                  </div>
                  {opponentOpen && <p className="moves-empty">Move the White and Black pieces yourself on the board. No bot moves and no premoves.</p>}
                </>
              ) : (
                <>
              <div className="opponent-head">
                <Avatar name={botName} size={52} tone={botAccent} image={botPortrait} />
                <div className="opponent-id">
                  <span className="eyebrow">Your opponent</span>
                  <div className="opponent-name-row">
                    <h2>{botName}</h2>
                    {customBlendName && blendMembers.length > 0 && (
                      <button
                        type="button"
                        className="blend-help-btn"
                        onClick={() => setBlendInfoOpen(true)}
                        aria-label={`Show what ${customBlendName} is made of`}
                        title="What is this blend made of?"
                      >
                        ?
                      </button>
                    )}
                  </div>
                  <div className="opponent-badges">
                    {legend?.isCoach ? (
                      <Badge tone="green"><GraduationCap size={12} /> Opening coach</Badge>
                    ) : legend ? (
                      <Badge tone="green"><Crown size={12} /> Legend bot</Badge>
                    ) : (
                      <Badge tone="green">Maia-3 + Reckless</Badge>
                    )}
                  </div>
                </div>
                <CollapseButton open={opponentOpen} onToggle={() => setOpponentOpen((v) => !v)} />
              </div>
              {opponentOpen && (legend ? (
                legend.isCoach ? (
                <>
                  <span className="legend-signature">{legend.signature}</span>
                  <p className="legend-bio">{legend.blurb}</p>
                  {coachOpening && (
                    <div className="coach-opponent-opening">
                      <span className="coach-opponent-label">Chosen opening</span>
                      <strong>{coachOpening.name} <span className="eco-code">{coachOpening.eco}</span></strong>
                      <small>Coach Fen plays {sideName(coachOpening.side)} · you play {sideName(playerColorForOpening(coachOpening))}</small>
                      <p>{coachOpening.summary}</p>
                    </div>
                  )}
                  <div className="legend-tags" aria-label="Play style">
                    {legend.style.map((trait) => (
                      <span className="legend-tag" key={trait}>{trait}</span>
                    ))}
                  </div>
                  <div className="elo-pair">
                    <div>
                      <span>{legend.name} strength</span>
                      <strong>{strengthElo}</strong>
                      <small>real playing strength</small>
                    </div>
                  </div>
                  <div className="legend-note">
                    Coach Fen follows a curated book for your chosen opening and explains each move in the Coach Fen card. When the game leaves the book, Maia-3 and Reckless choose the moves at the strength above.
                  </div>
                </>
                ) : (
                <>
                  <span className="legend-signature">{legend.signature}</span>
                  <p className="legend-bio">{legend.blurb}</p>
                  <LegendOpenings legend={legend} />
                  <div className="legend-tags" aria-label="Play style">
                    {legend.style.map((trait) => (
                      <span className="legend-tag" key={trait}>{trait}</span>
                    ))}
                  </div>
                  <div className="elo-pair">
                    <div>
                      <span>{legend.name} strength</span>
                      <strong>{strengthElo}</strong>
                      <small>engine setting, not a historical rating</small>
                    </div>
                  </div>
                  <div className="opponent-mix">
                    <div className="mix-row">
                      <span>Era</span>
                      <strong>{legend.years} · {legend.country}</strong>
                    </div>
                    <div className="mix-row">
                      <span>Achievement</span>
                      <strong>{legend.title}</strong>
                    </div>
                    <div className="mix-row">
                      <span>Signature lines</span>
                      <strong>{legend.lines.length} lines · {(legendBook?.positionsCount ?? 0).toLocaleString()} book positions</strong>
                    </div>
                  </div>
                  <div className="legend-note">
                    Stylised legend bot. The opening book follows this player&apos;s signature lines, and the style tags move the choice toward attacking or quiet play. Other moves come from Maia-3 and Reckless at the strength above. It does not replay career games or use real career statistics.
                  </div>
                  <div className="legend-note">
                    Time-control exclusions apply to blend and saved bots, which use your imported games. This legend bot uses fixed signature lines and the strength above, so it has no imported time controls to exclude.
                  </div>
                  <div className="opponent-actions" style={{ marginTop: 12 }}>
                    <Button variant="secondary" size="sm" onClick={() => onNavigate('playbot')}>
                      <Crown size={14} /> All legend bots
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => onNavigate('analysis')}>
                      How Elo is estimated
                    </Button>
                  </div>
                </>
                )
              ) : (
                <>
                  <div className="combined-style" aria-label="Combined playing style">
                    <span className="legend-openings-label">Combined playing style</span>
                    <div className="legend-tags">
                      {blend.style.traits.length > 0 ? (
                        blend.style.traits.map((trait) => (
                          <span className="legend-tag" key={trait}>{trait}</span>
                        ))
                      ) : (
                        <span className="legend-tag">No move data yet</span>
                      )}
                    </div>
                    {blend.style.aggression !== null && (
                      <small>
                        Aggression {blend.style.aggression}/100
                        {blend.style.endgame !== null ? ` · Endgame share ${blend.style.endgame}/100` : ''}
                      </small>
                    )}
                  </div>
                  <div className="elo-pair">
                    <div>
                      <span>{botName} strength</span>
                      <strong>{strengthElo}</strong>
                      <small>{baseSummary ? (baseSummary.games > 0 ? `${baseSummary.games} analyzed of ${blend.rawSelectedGames} selected games` : 'historical player strength targets') : 'no analyzed games: baseline 1500 used'}</small>
                    </div>
                  </div>
                  {baseSummary && GAME_PHASES.some((phase) => baseSummary.phases[phase].elo !== null) && (
                    <div className="phase-elo-grid play-phase-grid" aria-label="Estimated Elo by game phase">
                      {GAME_PHASES.map((phase) => {
                        const data = baseSummary.phases[phase];
                        return (
                          <div className="phase-elo-item" key={phase}>
                            <span>{PHASE_LABEL[phase]}</span>
                            <strong>{data.elo !== null ? Math.round(data.elo) : '—'}</strong>
                            <small>{data.elo !== null ? `${data.moves} moves` : 'No data'}</small>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="opponent-mix">
                    <div className="mix-row">
                      <span>Accounts</span>
                      <strong>{activeShares.length ? activeShares.map((a) => `${a.name.split(' ')[0]} ${(a.share * 100).toFixed(0)}%`).join(' · ') : activeLegendShares.length ? 'None' : 'None — pure Maia + Reckless'}</strong>
                    </div>
                    <div className="mix-row">
                      <span>Historical players</span>
                      <strong>{activeLegendShares.length ? activeLegendShares.map((l) => `${l.name} ${(l.share * 100).toFixed(0)}%`).join(' · ') : 'None'}</strong>
                    </div>
                    <div className="mix-row">
                      <span>Time-control sliders</span>
                      <strong>{selectedTcCount} active · {TIME_CLASSES.filter((tc) => (playConfig.tcInfluence[tc] ?? 0) > 0).map((tc) => TC_LABEL[tc]).join(', ') || 'none'}</strong>
                    </div>
                    <div className="mix-row">
                      <span>Learned history</span>
                      <strong>{blend.book.positionsCount.toLocaleString()} positions · {blend.book.sampleGames.toLocaleString()} games</strong>
                    </div>
                    {blend.style.aggression !== null && (
                      <div className="mix-row">
                        <span>Measured style</span>
                        <strong>
                          Aggression {blend.style.aggression}/100
                          {blend.style.endgame !== null ? ` · Endgame share ${blend.style.endgame}/100` : ''}
                          {blend.book.thinkMedians.opening !== null ? ` · ~${Math.round(blend.book.thinkMedians.opening)}s opening moves` : ''}
                        </strong>
                      </div>
                    )}
                  </div>
                  <div className="play-tc-filter">
                    <span className="play-tc-filter-label">Time controls in this bot (click to include or exclude)</span>
                    <div className="play-tc-chips" role="group" aria-label="Time controls included in this bot">
                      {TIME_CLASSES.map((tc) => {
                        const included = (playConfig.tcInfluence[tc] ?? 0) > 0;
                        return (
                          <button
                            key={tc}
                            type="button"
                            className={`play-tc-chip ${included ? 'is-on' : ''}`}
                            aria-pressed={included}
                            onClick={() => toggleTcInPlay(tc)}
                            title={included ? `Exclude ${TC_LABEL[tc]} games from this bot` : `Include ${TC_LABEL[tc]} games in this bot`}
                          >
                            {included ? <Check size={12} /> : <X size={12} />} {TC_LABEL[tc]}
                          </button>
                        );
                      })}
                    </div>
                    <small>Excluded time controls stay out of this bot: they do not change its Elo, opening book or move choices. Exclude fast games to keep the bot strong.</small>
                  </div>
                  <div className="opponent-actions">
                    <Button variant="secondary" size="sm" onClick={() => onNavigate('players')}>
                      <SlidersHorizontal size={14} /> Edit custom opponent
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => onNavigate('analysis')}>
                      How Elo is estimated
                    </Button>
                  </div>
                </>
              ))}
                </>
              )}
            </Card>

            {moveExplanation}
            {botTop}
            {tools}
            <Card className="moves-card">
              <CardHeader
                icon={<Clock size={18} />}
                title="Move history"
                subtitle={`${state.moves.length} plies · right-click a move to mark it`}
                action={
                  <Button variant="ghost" size="sm" onClick={() => setMovesOpen((o) => !o)}>
                    {movesOpen ? 'Hide' : 'Show'}
                  </Button>
                }
              />
              {movesOpen && (
                <>
                  <div className="moves-opening">
                    <span className="moves-opening-label">Opening</span>
                    <strong>
                      {moveOpening
                        ? moveOpening.name
                        : state.moves.length
                          ? 'Opening not in the table yet'
                          : 'Waiting for the first move'}
                    </strong>
                    {moveOpening && <span className="eco-code">{moveOpening.eco}</span>}
                  </div>
                  {pairs.length === 0 ? (
                    <p className="moves-empty">No moves yet. White starts.</p>
                  ) : (
                    <div className="moves-list" translate="no">
                      {pairs.map((pair) => (
                        <div className="move-row" key={pair.no}>
                          <span className="move-no">{pair.no}.</span>
                          {pair.white ? (
                            <button
                              type="button"
                              className={`move-san ${(activeViewPly ?? totalPlies) === pair.white.idx ? 'is-active' : ''}`}
                              onClick={() => jumpToPly(pair.white!.idx)}
                              onContextMenu={(e) => onOpenNotationMenu(e, pair.white!.idx, `${pair.no}. ${pair.white!.san}`)}
                            >
                              {pair.white.san}
                              {annotationBadge(pair.white!.idx)}
                            </button>
                          ) : (
                            <span className="move-san is-empty">…</span>
                          )}
                          {pair.black ? (
                            <button
                              type="button"
                              className={`move-san ${(activeViewPly ?? totalPlies) === pair.black.idx ? 'is-active' : ''}`}
                              onClick={() => jumpToPly(pair.black!.idx)}
                              onContextMenu={(e) => onOpenNotationMenu(e, pair.black!.idx, `${pair.no}… ${pair.black!.san}`)}
                            >
                              {pair.black.san}
                              {annotationBadge(pair.black!.idx)}
                            </button>
                          ) : (
                            <span className="move-san is-empty" />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {activeViewPly !== null && (
                    <Button variant="secondary" size="sm" className="moves-live-btn" onClick={returnToLive}>
                      Back to live position
                    </Button>
                  )}
                </>
              )}
              <div className="moves-takeback-row">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={takeback}
                  disabled={!canTakeback}
                  title="Roll back 1 move. Click again to roll back the next move."
                >
                  <Undo2 size={14} /> Takeback
                </Button>
                <span className="moves-takeback-note">Rolls back 1 move per click. Two clicks undo both players&apos; last moves.</span>
              </div>
              {botHold && !customBotMove && state.status === 'playing' && state.turn === state.botColor && (
                <div className="bot-hold-note" role="status">
                  <span>The bot is paused after takeback. Click Takeback again to undo one more move, or let the bot move.</span>
                  <Button variant="secondary" size="sm" onClick={playHeldBotMove}>
                    Play bot move
                  </Button>
                </div>
              )}
              {state.premove && (
                <div className="premove-note">
                  <Badge tone="amber">Premove</Badge> {state.premove.from}–{state.premove.to} will play automatically after the bot moves, if legal.
                  <button type="button" className="link-btn" onClick={clearPremove}>
                    Clear
                  </button>
                </div>
              )}
            </Card>

            {coachOpening && coachUpdate && (
              <CoachFenCard opening={coachOpening} update={coachUpdate} onRetry={onRetryCoach} />
            )}

            <Card className="newgame-card">
              <CardHeader
                icon={<Swords size={18} />}
                title="New game"
                subtitle={selfPlay ? 'Start a new two-player local game.' : 'Settings apply when you start.'}
                action={<CollapseButton open={newGameOpen} onToggle={() => setNewGameOpen((v) => !v)} />}
              />
              {newGameOpen && (<>
              {selfPlay ? (
                <div className="field">
                  <span>Opponent</span>
                  <div className="self-play-opponent">
                    <strong>Yourself</strong>
                    <small>You play both White and Black</small>
                  </div>
                </div>
              ) : (
                <label className="field">
                  <span>Opponent</span>
                  <select
                    value={legendId ? `legend:${legendId}` : selectedBotId ? `bot:${selectedBotId}` : ''}
                    onChange={(e) => selectOpponent(e.target.value)}
                  >
                    <option value="">{customBlendName ? `${customBlendName} (current blend)` : 'Your blend (not a saved bot)'}</option>
                    <optgroup label="Coach">
                      <option value={`legend:${COACH_FEN.id}`}>{COACH_FEN.name} · Opening coach</option>
                    </optgroup>
                    {bots.length > 0 && (
                      <optgroup label="Saved bots">
                        {bots.map((b) => (
                          <option key={b.id} value={`bot:${b.id}`}>{b.name}</option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Legend bots">
                      {LEGENDS.map((l) => (
                        <option key={l.id} value={`legend:${l.id}`}>{l.name} · ≈{l.strength} Elo</option>
                      ))}
                    </optgroup>
                  </select>
                </label>
              )}
              {legend?.isCoach && coachOpening && (
                <label className="field">
                  <span>Coach opening</span>
                  <select
                    value={coachOpeningId}
                    onChange={(e) => onChangeCoachOpening(e.target.value)}
                  >
                    {(['b', 'w'] as const).map((side) => (
                      <optgroup
                        key={side}
                        label={`Coach Fen plays ${sideName(side)} · you play ${sideName(side === 'w' ? 'b' : 'w')}`}
                      >
                        {COACH_FEN_OPENINGS.filter((opening) => opening.side === side).map((opening) => (
                          <option key={opening.id} value={opening.id}>
                            {opening.name} · {opening.eco}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <small className="coach-select-hint">Changing the opening starts a fresh game. You play the opposite side.</small>
                </label>
              )}
              {legend?.isCoach && coachOpening ? (
                <div className="field">
                  <span>Your side</span>
                  <div className="self-play-opponent">
                    <strong>You play {sideName(playerColorForOpening(coachOpening))}</strong>
                    <small>Coach Fen plays {sideName(coachOpening.side)} · {coachOpening.name}</small>
                  </div>
                </div>
              ) : (
                <div className="field">
                  <span>{selfPlay ? 'Board side' : 'Your side'}</span>
                  <div className="segmented">
                    <button type="button" className={sideChoice === 'w' ? 'is-active' : ''} onClick={() => setSideChoice('w')}>White</button>
                    <button type="button" className={sideChoice === 'b' ? 'is-active' : ''} onClick={() => setSideChoice('b')}>Black</button>
                    <button type="button" className={sideChoice === 'random' ? 'is-active' : ''} onClick={() => setSideChoice('random')}>Random</button>
                  </div>
                </div>
              )}
              <Button variant="primary" className="newgame-start" onClick={() => startNewGame(sideChoice)}>
                <PlayIcon size={16} /> Start new game
              </Button>
              {state.status === 'over' && (
                <Button variant="secondary" className="newgame-start" onClick={rematch}>
                  <RefreshCw size={16} /> {legend?.isCoach ? 'Rematch · same opening' : 'Rematch · swap colors'}
                </Button>
              )}
              </>)}
            </Card>

            {!selfPlay && (
            <Card className="bot-decision-card">
              <CardHeader
                icon={<Bot size={18} />}
                title="Last bot decision"
                subtitle="Visible so you can see why the bot chose its move."
                action={<CollapseButton open={decisionOpen} onToggle={() => setDecisionOpen((v) => !v)} />}
              />
              {decisionOpen && (<>
              {!botInfo ? (
                <p className="moves-empty">No bot move yet. Maia-3 and Reckless run locally in Web Workers; the first bot move may wait a few seconds while Maia loads its model.</p>
              ) : (
                <div className="decision-body">
                  <div className="decision-main">
                    <div className="decision-san">{botInfo.san}</div>
                    <div>
                      <strong>{botInfo.uci.slice(0, 2)} → {botInfo.uci.slice(2, 4)}{botInfo.uci[4] ? `=${botInfo.uci[4].toUpperCase()}` : ''}</strong>
                      <span>{botInfo.mode === 'maia+reckless+history' ? 'Maia-3 + Reckless + history' : botInfo.mode === 'maia+history' ? 'Maia-3 + history (Reckless unavailable)' : 'Reckless + history (Maia unavailable)'}</span>
                    </div>
                  </div>
                  <div className="decision-grid">
                    <div><span>Maia probability for this move</span><strong>{(botInfo.decision.chosen.maiaProb * 100).toFixed(1)}%</strong></div>
                    <div><span>Reckless loss vs best</span><strong>{(botInfo.decision.chosen.cpl / 100).toFixed(2)} pawns</strong></div>
                    <div><span>Final move weight</span><strong>{(botInfo.decision.chosen.probability * 100).toFixed(1)}%</strong></div>
                    <div><span>History mix</span><strong>{(botInfo.decision.lambda * 100).toFixed(0)}%</strong></div>
                    <div><span>Loss cap / variety</span><strong>{(botInfo.decision.cplCap / 100).toFixed(2)} pawns / {botInfo.decision.temperature}</strong></div>
                    <div><span>Think target / actual</span><strong>{(botInfo.targetMs / 1000).toFixed(1)}s / {(botInfo.elapsedMs / 1000).toFixed(1)}s</strong></div>
                    <div><span>Book hit</span><strong>{botInfo.usedBook ? `Yes · top ${(botInfo.decision.bookTopProb * 100).toFixed(0)}%` : 'No'}</strong></div>
                    <div><span>Reckless lines / Maia Elo</span><strong>{botInfo.sfLines} / {botInfo.maiaElo}</strong></div>
                  </div>
                  <div className="decision-candidates">
                    {botInfo.decision.candidates
                      .filter((c) => c.allowed)
                      .sort((a, b) => b.probability - a.probability)
                      .slice(0, 3)
                      .map((c) => (
                        <div className={`candidate-row ${c.uci === botInfo.uci ? 'is-chosen' : ''}`} key={c.uci}>
                          <span className="candidate-san">{c.san}</span>
                          <div className="candidate-bar"><i style={{ width: `${Math.max(2, c.probability * 100)}%` }} /></div>
                          <span className="candidate-pct">{(c.probability * 100).toFixed(1)}%</span>
                          <span className="candidate-meta">Maia {(c.maiaShare * 100).toFixed(0)}% · history {(c.historyShare * 100).toFixed(0)}% · −{(c.cpl / 100).toFixed(2)} pawns</span>
                        </div>
                      ))}
                  </div>
                </div>
              )}
              </>)}
            </Card>
            )}
          </aside>
  );
}
