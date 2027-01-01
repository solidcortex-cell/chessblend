import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeftRight, Bot, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Cpu, Crown, FastForward, Flag, FlipVertical2, Pause, Play as PlayIcon, RotateCcw, Sparkles, Swords, Trophy } from 'lucide-react';
import type { PageId } from '../nav';
import type { BlendConfig, Color } from '../types';
import { useApp } from '../state/AppContext';
import { START_FEN, replayUcis } from '../lib/chess';
import { loadBuilderConfig } from '../lib/blendStorage';
import { blendEntryCount, buildBlendData, normalizeBlendConfig, summarizeBlendElo } from '../lib/blend';
import { LEGENDS, getLegend, type LegendBot } from '../data/legends';
import {
  arenaAccuracy,
  getArenaMatchState,
  pauseArenaMatch,
  registerArenaMatchView,
  resumeArenaMatch,
  simulateArenaMatchToEnd,
  startArenaMatch,
  subscribeArenaMatch,
  type ArenaSide,
} from '../lib/arenaMatch';
import { legendPortrait } from '../lib/legendPortraits';
import { Board, type BoardMarker } from '../components/Board';
import { EvalBar, EvalSymbolsToggle, EvalToggle, PositionFactors, PositionFactorsToggle, useBoardEval } from '../components/BoardEval';
import { buildPositionFactors } from '../lib/positionFactors';
import { unlockSounds } from '../lib/sounds';
import { pickSpecialAnimation } from '../lib/specialAnimations';
import { SpecialAnimationsControl, useSpecialAnimations } from '../components/SpecialAnimationsControl';
import { AccuracyMeter, AccuracyToggle } from '../components/AccuracyMeter';
import { MatchTools } from '../components/MatchTools';
import { Avatar, Badge, Button, Card, CardHeader, Notice } from '../components/ui';

interface CustomOption {
  kind: 'custom';
  key: string;
  name: string;
  detail: string;
  config: BlendConfig;
  elo: number | null;
  players: number;
}

interface LegendOption {
  kind: 'legend';
  key: string;
  name: string;
  legend: LegendBot;
  elo: number;
}

type ArenaBot = CustomOption | LegendOption;

function sideLabel(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

function isCustomBot(bot: ArenaBot): bot is CustomOption {
  return bot.kind === 'custom';
}

function legendKey(legend: LegendBot): string {
  return `legend:${legend.id}`;
}

/** Turn a saved match side back into the display object the page uses. */
function sideToBot(side: ArenaSide | null): ArenaBot | null {
  if (!side) return null;
  if (side.kind === 'legend') {
    const legend = getLegend(side.legendId);
    if (!legend) return null;
    return { kind: 'legend', key: legendKey(legend), name: legend.name, legend, elo: legend.strength };
  }
  return {
    kind: 'custom',
    key: `custom:${side.name}`,
    name: side.name,
    detail: side.detail,
    config: side.config,
    elo: side.elo,
    players: 0,
  };
}

/** Snapshot a picked bot for the background match runner. */
function botToSide(bot: ArenaBot): ArenaSide {
  if (bot.kind === 'legend') return { kind: 'legend', legendId: bot.legend.id };
  return { kind: 'custom', name: bot.name, detail: bot.detail, config: bot.config, elo: bot.elo };
}

function BotMeta({ bot }: { bot: ArenaBot }) {
  if (isCustomBot(bot)) {
    return (
      <div className="arena-bot-meta">
        <Avatar name={bot.name} size={38} />
        <div>
          <strong>{bot.name}</strong>
          <span>
            {bot.detail}
            {bot.players ? ` · ${bot.players} player${bot.players === 1 ? '' : 's'}` : ''}
          </span>
          <div className="arena-bot-tags">
            <Badge tone="green">≈ {bot.elo ?? 1500} Elo</Badge>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="arena-bot-meta">
      <Avatar name={bot.name} size={38} tone={bot.legend.accent} image={legendPortrait(bot.legend.id)} />
      <div>
        <strong>
          {bot.name} <span className="arena-bot-signature">· {bot.legend.signature}</span>
        </strong>
        <span>
          {bot.legend.title} · {bot.legend.years}
        </span>
        <div className="arena-bot-tags">
          <Badge tone="blue">≈ {bot.elo} Elo</Badge>
          {bot.legend.style.slice(0, 3).map((trait) => (
            <Badge key={trait} tone="neutral">{trait}</Badge>
          ))}
        </div>
      </div>
    </div>
  );
}

function BotSelect(props: {
  label: string;
  ariaLabel: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  customBots: CustomOption[];
}) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <select
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        disabled={props.disabled}
        aria-label={props.ariaLabel}
      >
        {props.customBots.length > 0 && (
          <optgroup label="Your custom bots">
            {props.customBots.map((option) => (
              <option key={option.key} value={option.key}>{option.name}</option>
            ))}
          </optgroup>
        )}
        <optgroup label="Legend bots">
          {LEGENDS.map((item) => (
            <option key={legendKey(item)} value={legendKey(item)}>{item.name} · {item.years}</option>
          ))}
        </optgroup>
      </select>
    </label>
  );
}

export function AiVsAi({ onNavigate }: { onNavigate: (page: PageId) => void }) {
  const { accounts, bots, settings, updateSettings, ready } = useApp();
  const [whiteKey, setWhiteKey] = useState('');
  const [blackKey, setBlackKey] = useState('');
  const [flipped, setFlipped] = useState(false);
  const [showEval, setShowEval] = useState(true);
  const [viewPly, setViewPly] = useState<number | null>(null);
  // The match state lives in the app-level runner, so it keeps running when
  // this page closes and a later visit shows the same live match.
  const state = useSyncExternalStore(subscribeArenaMatch, getArenaMatchState);
  const {
    specialAnimations,
    toggleSpecialAnimations,
    specialAnimation,
    previewLabel,
    triggerSpecialAnimation,
    clearSpecialAnimation,
    cancelPreview,
    playPreview,
    stopPreview,
  } = useSpecialAnimations(settings.sound);
  const specialPlyRef = useRef<string | null>(null);

  // Sounds and the thinking view belong to this page only. The runner itself
  // stays alive when the page closes.
  useEffect(() => registerArenaMatchView(), []);

  // Saved bots plus the blend currently built on the Create custom opponent page.
  const customBots = useMemo<CustomOption[]>(() => {
    if (!ready) return [];
    const options: CustomOption[] = [];
    const add = (id: string, name: string, detail: string, config: BlendConfig) => {
      const data = buildBlendData(accounts, config, { withBook: false });
      const elo = summarizeBlendElo(data)?.elo ?? null;
      const players =
        data.accountShares.filter((item) => item.share > 0).length + data.legendShares.filter((item) => item.share > 0).length;
      options.push({
        kind: 'custom',
        key: `custom:${id}`,
        name,
        detail,
        config,
        elo: elo === null ? null : Math.round(elo),
        players,
      });
    };
    const builder = normalizeBlendConfig(accounts, loadBuilderConfig(accounts));
    if (blendEntryCount(builder) > 0) {
      add('builder', builder.name?.trim() || 'Your blend', 'Current blend from Create custom opponent', builder);
    }
    for (const bot of bots) {
      const config = normalizeBlendConfig(accounts, bot.config);
      if (blendEntryCount(config) === 0) continue;
      add(`saved:${bot.id}`, bot.name, 'Saved bot', config);
    }
    return options;
  }, [accounts, bots, ready]);

  const legendOptions = useMemo<LegendOption[]>(
    () =>
      LEGENDS.map((legend) => ({
        kind: 'legend',
        key: legendKey(legend),
        name: legend.name,
        legend,
        elo: legend.strength,
      })),
    [],
  );

  const allOptions = useMemo<ArenaBot[]>(() => [...customBots, ...legendOptions], [customBots, legendOptions]);
  const optionByKey = useMemo(() => new Map(allOptions.map((option) => [option.key, option])), [allOptions]);

  // Default to custom bot (White) vs first legend (Black) when a custom bot
  // exists. Without custom bots, two different legends are picked.
  useEffect(() => {
    if (!ready) return;
    const fallbackWhite = customBots[0]?.key ?? legendOptions[0]?.key ?? '';
    const fallbackBlack = legendOptions[1]?.key ?? legendOptions[0]?.key ?? '';
    setWhiteKey((current) => (optionByKey.has(current) ? current : fallbackWhite));
    setBlackKey((current) => (optionByKey.has(current) ? current : fallbackBlack));
  }, [ready, customBots, legendOptions, optionByKey]);

  const selectedWhite = optionByKey.get(whiteKey) ?? allOptions[0] ?? null;
  const selectedBlack = optionByKey.get(blackKey) ?? allOptions[1] ?? allOptions[0] ?? null;

  const shownWhite = (state.status === 'idle' ? null : sideToBot(state.white)) ?? selectedWhite;
  const shownBlack = (state.status === 'idle' ? null : sideToBot(state.black)) ?? selectedBlack;
  const isActive = state.status === 'playing' || state.status === 'paused';
  const totalPlies = state.moves.length;
  const viewingPly = viewPly === null ? totalPlies : Math.max(0, Math.min(viewPly, totalPlies));
  const viewingHistory = viewingPly < totalPlies;
  const replay = useMemo(() => {
    if (state.moves.length === 0) return null;
    try {
      return replayUcis(state.moves.map((move) => move.uci), START_FEN);
    } catch {
      return null;
    }
  }, [state.moves]);
  const displayFen = viewingHistory ? replay?.positions[viewingPly] ?? state.fen : state.fen;
  const displayLastMove = viewingHistory
    ? viewingPly > 0
      ? {
          from: state.moves[viewingPly - 1].uci.slice(0, 2),
          to: state.moves[viewingPly - 1].uci.slice(2, 4),
        }
      : null
    : state.lastMove;
  const evalView = useBoardEval(displayFen, showEval);
  const positionFactors = useMemo(() => buildPositionFactors(displayFen).factors, [displayFen]);

  // Trigger the 3D special moment when the latest live move is graded.
  const latestGradedPly =
    viewingPly === totalPlies && totalPlies > 0 && state.grades[totalPlies] ? totalPlies : null;
  useEffect(() => {
    if (latestGradedPly === null) return;
    const key = `${state.matchId}:${state.token}:${latestGradedPly}`;
    if (specialPlyRef.current === key) return;
    specialPlyRef.current = key;
    cancelPreview();
    if (!specialAnimations || state.simulating) return;
    const grade = state.grades[latestGradedPly];
    const move = state.moves[latestGradedPly - 1];
    const fenBefore = replay?.positions[latestGradedPly - 1];
    if (!grade || !move || !fenBefore) return;
    const next = pickSpecialAnimation({ cls: grade.cls, fenBefore, uci: move.uci });
    if (next) triggerSpecialAnimation(next);
  }, [
    latestGradedPly,
    state.matchId,
    state.token,
    state.grades,
    state.moves,
    state.simulating,
    replay,
    specialAnimations,
    triggerSpecialAnimation,
    cancelPreview,
  ]);

  const beginMatch = () => {
    if (!selectedWhite || !selectedBlack) return;
    unlockSounds();
    clearSpecialAnimation();
    setViewPly(null);
    setFlipped(false);
    startArenaMatch({ white: botToSide(selectedWhite), black: botToSide(selectedBlack) });
  };

  const pauseMatch = () => pauseArenaMatch();
  const resumeMatch = () => resumeArenaMatch();
  const simulateMatch = () => {
    unlockSounds();
    clearSpecialAnimation();
    setViewPly(null);
    simulateArenaMatchToEnd();
  };

  const movePairs = useMemo(() => {
    const pairs: { no: number; white?: { san: string }; black?: { san: string } }[] = [];
    for (let i = 0; i < state.moves.length; i += 2) {
      pairs.push({ no: i / 2 + 1, white: state.moves[i], black: state.moves[i + 1] });
    }
    return pairs;
  }, [state.moves]);

  // White is at the bottom by default; Flip board turns the board around.
  const orientation: Color = flipped ? 'b' : 'w';
  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = topColor === 'w' ? 'b' : 'w';

  const nameFor = (color: Color) => {
    const bot = color === 'w' ? shownWhite : shownBlack;
    return bot?.name ?? `${sideLabel(color)} bot`;
  };

  // Accuracy and move quality come from the background runner, so the meters
  // match the numbers shown in Active games and keep updating on other pages.
  const accuracyByColor = useMemo(() => arenaAccuracy(state.grades), [state.grades]);

  const viewedGrade = viewingPly > 0 ? state.grades[viewingPly] ?? null : null;
  const viewedMove = viewingPly > 0 ? state.moves[viewingPly - 1] : null;
  const symbolMarkers: BoardMarker[] =
    settings.evalSymbols && viewedGrade?.badge && viewedMove
      ? [
          {
            square: viewedMove.uci.slice(2, 4),
            label: viewedGrade.badge.label,
            color: viewedGrade.badge.color,
            tone: viewedGrade.cls,
          },
        ]
      : [];

  const renderBar = (color: Color) => {
    const bot = color === 'w' ? shownWhite : shownBlack;
    if (!bot) return null;
    const custom = isCustomBot(bot);
    const thinking = state.status === 'playing' && !state.simulating && state.thinkingSide === color;
    return (
      <div className={`player-bar ${thinking ? 'is-active' : ''}`}>
        {custom ? (
          <Avatar name={bot.name} size={42} />
        ) : (
          <Avatar name={bot.name} size={42} tone={bot.legend.accent} image={legendPortrait(bot.legend.id)} />
        )}
        <div className="player-bar-info">
          <div className="player-bar-name">
            <strong>{bot.name}</strong>
            <Badge tone={custom ? 'green' : 'blue'}>{custom ? 'Your custom bot' : 'Legend bot'}</Badge>
            <Badge tone="green">≈ {bot.elo ?? 1500} Elo</Badge>
            {thinking && (
              <span className="thinking-pill">
                <span className="thinking-dots"><i /><i /><i /></span> thinking
              </span>
            )}
          </div>
          <span className="player-bar-sub">
            {sideLabel(color)} ·{' '}
            {custom ? bot.detail : `${bot.legend.years} · ${bot.legend.title}`}
          </span>
        </div>
        {settings.accuracyMeters && <AccuracyMeter accuracy={accuracyByColor[color]} />}
      </div>
    );
  };

  const goToPly = (ply: number) => {
    const total = state.moves.length;
    const next = Math.max(0, Math.min(ply, total));
    setViewPly(next >= total ? null : next);
  };

  const swapSides = () => {
    setWhiteKey(selectedBlack?.key ?? '');
    setBlackKey(selectedWhite?.key ?? '');
  };

  return (
    <div className="page page-arena">
      <div className="page-header">
        <div>
          <div className="eyebrow">AI vs AI</div>
          <h1 className="page-title">Bot vs bot arena</h1>
          <p className="page-subtitle">
            Put any two bots on the board: your custom blends and {LEGENDS.length} historical legend bots. Legend bots can face each
            other, custom bots can face each other, or mix both. Both sides move automatically with Maia-3 human move predictions, a
            Reckless quality check and their own opening books.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="green"><Cpu size={13} /> Reckless · local</Badge>
          <Badge tone="green"><Sparkles size={13} /> Maia-3 5M · local</Badge>
        </div>
      </div>

      {!ready ? (
        <Card><div className="play-loading">Loading local data and engines…</div></Card>
      ) : (
        <>
          {customBots.length === 0 && (
            <Notice tone="info" icon={<Bot size={16} />}>
              <strong>Legend bots only for now.</strong> You can still run any legend vs legend match. To add your own bots to the
              pickers, build a custom opponent on Create custom opponent.{' '}
              <button type="button" className="link-btn" onClick={() => onNavigate('players')}>
                Create custom opponent
              </button>
            </Notice>
          )}

          <Notice tone="info" icon={<Swords size={16} />}>
            <strong>How AI vs AI works.</strong> Custom bots use your blend: their learned opening book, playing style and blended
            Elo. Legend bots follow that player&apos;s signature opening lines and play at the legend&apos;s engine
            strength. Both bots use the local Maia-3 and Reckless engines. Each side takes at least 3 seconds per move so you can follow the game, and a full game can take a few minutes.
            Press Simulate until the end to play all remaining moves at once; the match is concluded and saved to History. A live match
            also appears in Active games with its move number, whose turn it is and both accuracy scores. A match keeps playing when you go
            to another page.
          </Notice>

          <div className="arena-layout">
            <div className="arena-main">
              <div className="arena-board-card">
                {renderBar(topColor)}
                <div className="arena-board-holder">
                  <div className={`play-board-main${showEval ? ' has-eval' : ''}${settings.positionFactors ? ' has-factors' : ''}`}>
                    {showEval && <EvalBar label={evalView.label} pct={evalView.pct} whiteOnTop={orientation === 'b'} />}
                    {settings.positionFactors && <PositionFactors factors={positionFactors} />}
                    <div className="play-board-canvas">
                      <Board
                        fen={displayFen}
                        orientation={orientation}
                        lastMove={displayLastMove}
                        coordinates={settings.coordinates}
                        animations={settings.animations}
                        interactive={false}
                        size="viewer"
                        markers={symbolMarkers}
                        dimmedSquares={symbolMarkers.length ? [symbolMarkers[0].square] : []}
                        resetKey={state.token}
                        specialAnimation={specialAnimation}
                      />
                    </div>
                  </div>
                </div>
                {renderBar(bottomColor)}

                <div className="arena-nav" aria-label="Match navigation">
                  <Button variant="ghost" size="icon" onClick={() => goToPly(0)} disabled={viewingPly === 0} title="First move" aria-label="First move">
                    <ChevronsLeft size={18} />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => goToPly(viewingPly - 1)} disabled={viewingPly === 0} title="Previous move" aria-label="Previous move">
                    <ChevronLeft size={18} />
                  </Button>
                  <span className="arena-nav-ply">{viewingPly} / {totalPlies}</span>
                  <Button variant="ghost" size="icon" onClick={() => goToPly(viewingPly + 1)} disabled={viewingPly >= totalPlies} title="Next move" aria-label="Next move">
                    <ChevronRight size={18} />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => goToPly(totalPlies)} disabled={viewingPly >= totalPlies} title="Last move" aria-label="Last move">
                    <ChevronsRight size={18} />
                  </Button>
                  {viewingHistory && (
                    <Button variant="secondary" size="sm" onClick={() => setViewPly(null)}>
                      Back to live
                    </Button>
                  )}
                </div>

                {state.error && <Notice tone="warn" icon={<Flag size={15} />}>{state.error}</Notice>}
                {state.result && (
                  <div className="result-banner arena-result">
                    <div>
                      <strong><Trophy size={14} /> {state.result.title}</strong>
                      <span>{state.result.reason} · {state.moves.length} plies</span>
                    </div>
                  </div>
                )}

                <div className="arena-controls">
                  {state.status === 'playing' && !state.simulating && (
                    <Button variant="secondary" onClick={pauseMatch}>
                      <Pause size={15} /> Pause
                    </Button>
                  )}
                  {state.status === 'paused' && (
                    <>
                      <Button variant="primary" onClick={resumeMatch}>
                        <PlayIcon size={15} /> Resume
                      </Button>
                      <Button variant="secondary" onClick={beginMatch}>
                        <RotateCcw size={15} /> Restart
                      </Button>
                    </>
                  )}
                  {isActive && !state.simulating && (
                    <Button
                      variant="secondary"
                      onClick={simulateMatch}
                      title="Play every remaining move now, conclude the match and save it to History"
                    >
                      <FastForward size={15} /> Simulate until the end
                    </Button>
                  )}
                  {state.simulating && (
                    <span className="arena-status">
                      <span className="thinking-dots"><i /><i /><i /></span> Simulating to the end…
                    </span>
                  )}
                  {state.status === 'playing' && !state.simulating && state.thinkingSide && (
                    <span className="arena-status">
                      <span className="thinking-dots"><i /><i /><i /></span> {nameFor(state.thinkingSide)} is thinking…
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="arena-side">
              <MatchTools subtitle="Board options. Hide this list to focus on the match.">
                <div className="match-tools-grid">
                  <Button variant="ghost" size="sm" onClick={() => setFlipped((value) => !value)} aria-pressed={flipped} title="Flip the board">
                    <FlipVertical2 size={15} /> Flip board
                  </Button>
                  <EvalToggle showEval={showEval} onToggle={() => setShowEval((value) => !value)} />
                  <PositionFactorsToggle
                    show={settings.positionFactors}
                    onToggle={() => updateSettings({ positionFactors: !settings.positionFactors })}
                  />
                  <EvalSymbolsToggle
                    show={settings.evalSymbols}
                    onToggle={() => updateSettings({ evalSymbols: !settings.evalSymbols })}
                  />
                  <AccuracyToggle
                    show={settings.accuracyMeters}
                    onToggle={() => updateSettings({ accuracyMeters: !settings.accuracyMeters })}
                  />
                </div>
                <SpecialAnimationsControl
                  specialAnimations={specialAnimations}
                  onToggleSpecialAnimations={toggleSpecialAnimations}
                  exampleStatus={previewLabel ? `Example: ${previewLabel}` : null}
                  onPlayExample={playPreview}
                  onStopExample={stopPreview}
                />
              </MatchTools>

              <Card>
                <CardHeader icon={<Swords size={18} />} title="Match setup" subtitle="Pick any two bots, then start the match." />
                <div className="arena-picker">
                  <BotSelect
                    label="White bot"
                    ariaLabel="Choose the White bot"
                    value={selectedWhite?.key ?? ''}
                    onChange={setWhiteKey}
                    disabled={isActive}
                    customBots={customBots}
                  />
                  {selectedWhite && <BotMeta bot={selectedWhite} />}
                  <button type="button" className="arena-swap-btn" onClick={swapSides} disabled={isActive}>
                    <ArrowLeftRight size={14} /> Swap sides
                  </button>
                  <BotSelect
                    label="Black bot"
                    ariaLabel="Choose the Black bot"
                    value={selectedBlack?.key ?? ''}
                    onChange={setBlackKey}
                    disabled={isActive}
                    customBots={customBots}
                  />
                  {selectedBlack && <BotMeta bot={selectedBlack} />}
                  {!isActive && (
                    <Button variant="primary" onClick={beginMatch} disabled={!selectedWhite || !selectedBlack}>
                      {state.status === 'over' ? <RotateCcw size={15} /> : <Swords size={15} />}
                      {state.status === 'over' ? 'New match' : 'Start match'}
                    </Button>
                  )}
                </div>
              </Card>

              <Card>
                <CardHeader
                  icon={<Crown size={18} />}
                  title="Moves"
                  subtitle={
                    state.moves.length
                      ? `${movePairs.length} move${movePairs.length === 1 ? '' : 's'} played`
                      : 'The move list appears here when the match starts.'
                  }
                />
                {movePairs.length === 0 ? (
                  <p className="moves-empty">Pick two bots, then press Start match. Both sides play on their own.</p>
                ) : (
                  <div className="moves-list arena-moves-list" aria-label="Match moves" translate="no">
                    {movePairs.map((pair) => (
                      <div className="move-row" key={pair.no}>
                        <span className="move-no">{pair.no}.</span>
                        <span className={`move-san ${pair.white ? '' : 'is-empty'}`}>{pair.white?.san ?? ''}</span>
                        <span className={`move-san ${pair.black ? '' : 'is-empty'}`}>{pair.black?.san ?? ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
