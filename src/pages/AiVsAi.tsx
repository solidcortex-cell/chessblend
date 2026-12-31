import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Bot, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Cpu, Crown, Flag, FlipVertical2, Pause, Play as PlayIcon, RotateCcw, Sparkles, Swords, Trophy } from 'lucide-react';
import { Chess } from 'chess.js';
import type { PageId } from '../nav';
import type { BlendConfig, Color, Difficulty } from '../types';
import { useApp } from '../state/AppContext';
import { START_FEN, describeGameOver, moveToUci, replayUcis, uciToMove } from '../lib/chess';
import { loadBuilderConfig } from '../lib/blendStorage';
import { blendEntryCount, buildBlendData, normalizeBlendConfig, summarizeBlendElo } from '../lib/blend';
import { buildLegendBook } from '../lib/legends';
import { formatDifficulty, chooseBotMove } from '../lib/bot';
import { LEGENDS, type LegendBot } from '../data/legends';
import { legendPortrait } from '../lib/legendPortraits';
import { Board, type BoardMarker } from '../components/Board';
import { EvalBar, EvalSymbolsToggle, EvalToggle, PositionFactors, PositionFactorsToggle, useBoardEval } from '../components/BoardEval';
import { buildPositionFactors } from '../lib/positionFactors';
import { getStockfish } from '../lib/engine';
import { explainMove } from '../lib/explain';
import { liveQualityClass, qualityMarkerFor, type ReviewMarkerClass } from '../lib/moveQuality';
import { isKnownOpeningPosition } from '../lib/openings';
import { moveAccuracy } from '../lib/analysis';
import { playGameEndSound, playMoveSound, unlockSounds } from '../lib/sounds';
import { AccuracyMeter, AccuracyToggle } from '../components/AccuracyMeter';
import { Avatar, Badge, Button, Card, CardHeader, Notice } from '../components/ui';

interface CustomOption {
  kind: 'custom';
  key: string;
  name: string;
  detail: string;
  config: BlendConfig;
  difficulty: Difficulty;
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

interface ArenaMove {
  san: string;
  uci: string;
  color: Color;
}

interface ArenaResult {
  winner: Color | null;
  title: string;
  reason: string;
}

interface ArenaState {
  token: number;
  fen: string;
  moves: ArenaMove[];
  lastMove: { from: string; to: string } | null;
  turn: Color;
  status: 'idle' | 'playing' | 'paused' | 'over';
  thinkingSide: Color | null;
  result: ArenaResult | null;
}

interface MatchSetup {
  white: ArenaBot;
  black: ArenaBot;
}

interface MoveGrade {
  color: Color;
  accuracy: number;
  cls: ReviewMarkerClass;
  badge: { label: string; color: string } | null;
}

/** Minimum time for each side's turn so people can follow the match. */
const MIN_MOVE_INTERVAL_MS = 3000;

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (ms <= 0 || signal?.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(done, ms);
    function done() {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }
    function onAbort() {
      window.clearTimeout(timer);
      resolve();
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const IDLE_STATE: ArenaState = {
  token: 0,
  fen: START_FEN,
  moves: [],
  lastMove: null,
  turn: 'w',
  status: 'idle',
  thinkingSide: null,
  result: null,
};

function sideLabel(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

function isCustomBot(bot: ArenaBot): bot is CustomOption {
  return bot.kind === 'custom';
}

function legendKey(legend: LegendBot): string {
  return `legend:${legend.id}`;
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
            {bot.difficulty !== 0 && <Badge tone="neutral">{formatDifficulty(bot.difficulty)}</Badge>}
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
  const [moveGrades, setMoveGrades] = useState<Record<number, MoveGrade>>({});
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<ArenaState>(IDLE_STATE);

  const stateRef = useRef(state);
  const chessRef = useRef(new Chess());
  const tokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const matchRef = useRef<MatchSetup | null>(null);
  const matchSeqRef = useRef(0);
  const gradedPendingRef = useRef<Set<number>>(new Set());
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Saved bots plus the blend currently built on the Create custom opponent page.
  const customBots = useMemo<CustomOption[]>(() => {
    if (!ready) return [];
    const options: CustomOption[] = [];
    const add = (id: string, name: string, detail: string, config: BlendConfig, difficulty: Difficulty) => {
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
        difficulty,
        elo: elo === null ? null : Math.round(elo),
        players,
      });
    };
    const builder = normalizeBlendConfig(accounts, loadBuilderConfig(accounts));
    if (blendEntryCount(builder) > 0) {
      add('builder', builder.name?.trim() || 'Your blend', 'Current blend from Create custom opponent', builder, 0);
    }
    for (const bot of bots) {
      const config = normalizeBlendConfig(accounts, bot.config);
      if (blendEntryCount(config) === 0) continue;
      add(`saved:${bot.id}`, bot.name, 'Saved bot', config, bot.difficulty);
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

  const activeMatch = state.status === 'idle' ? null : matchRef.current;
  const shownWhite = activeMatch?.white ?? selectedWhite;
  const shownBlack = activeMatch?.black ?? selectedBlack;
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

  const commitState = (next: ArenaState) => {
    stateRef.current = next;
    setState(next);
  };

  const stopEngine = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const runLoop = async (token: number) => {
    while (tokenRef.current === token && stateRef.current.status === 'playing') {
      const live = stateRef.current;
      if (!live || live.token !== token) return;
      const match = matchRef.current;
      if (!match) return;
      const turn = chessRef.current.turn();
      const turnStartedAt = Date.now();
      commitState({ ...live, thinkingSide: turn });
      const abort = new AbortController();
      abortRef.current = abort;
      try {
        const bot = turn === 'w' ? match.white : match.black;
        let book;
        let baseElo: number;
        let difficulty: Difficulty;
        if (isCustomBot(bot)) {
          const blend = buildBlendData(accountsRef.current, bot.config, { botColor: turn });
          book = blend.book;
          baseElo = summarizeBlendElo(blend)?.elo ?? 1500;
          difficulty = bot.difficulty;
        } else {
          book = buildLegendBook(bot.legend, turn);
          baseElo = bot.elo;
          difficulty = 0;
        }
        const result = await chooseBotMove({
          chess: chessRef.current,
          book,
          difficulty,
          baseElo,
          historyUcis: stateRef.current.moves.map((move) => move.uci),
          remainingSec: null,
          thinkMode: 'quick',
          signal: abort.signal,
        });
        if (tokenRef.current !== token || abort.signal.aborted) return;
        const remaining = MIN_MOVE_INTERVAL_MS - (Date.now() - turnStartedAt);
        if (remaining > 0) {
          await wait(remaining, abort.signal);
          if (tokenRef.current !== token || abort.signal.aborted) return;
        }
        const move = chessRef.current.move(uciToMove(result.uci));
        const current = stateRef.current;
        const info = describeGameOver(chessRef.current);
        let outcome: ArenaResult | null = null;
        if (info.over) {
          if (info.result === 'draw' || !info.result) {
            outcome = { winner: null, title: 'Draw', reason: info.reason };
          } else {
            const winner: Color = info.result === 'win' ? 'w' : 'b';
            const winnerName = winner === 'w' ? match.white.name : match.black.name;
            outcome = { winner, title: `${winnerName} wins`, reason: info.reason };
          }
        }
        commitState({
          ...current,
          fen: chessRef.current.fen(),
          moves: [...current.moves, { san: move.san, uci: moveToUci(move), color: move.color }],
          lastMove: { from: move.from, to: move.to },
          turn: chessRef.current.turn(),
          status: info.over ? 'over' : 'playing',
          thinkingSide: null,
          result: outcome,
        });
        const soundOn = settingsRef.current.sound;
        if (info.over) playGameEndSound(info.result === 'draw' || !info.result ? 'draw' : 'win', info.termination, soundOn);
        else playMoveSound(chessRef.current, move, soundOn);
        if (info.over) return;
        // Let the board paint before the next engine call.
        await wait(250, abort.signal);
        if (tokenRef.current !== token || abort.signal.aborted || stateRef.current.status !== 'playing') return;
      } catch (err) {
        if ((err as Error).name === 'AbortError' || abort.signal.aborted || tokenRef.current !== token) return;
        const current = stateRef.current;
        commitState({ ...current, status: current.moves.length ? 'paused' : 'idle', thinkingSide: null });
        setError((err as Error).message || 'The bots could not complete the move.');
        return;
      } finally {
        if (abortRef.current === abort) abortRef.current = null;
      }
    }
  };

  const beginMatch = () => {
    if (!selectedWhite || !selectedBlack) return;
    unlockSounds();
    stopEngine();
    matchSeqRef.current += 1;
    gradedPendingRef.current = new Set();
    setMoveGrades({});
    const token = ++tokenRef.current;
    matchRef.current = { white: selectedWhite, black: selectedBlack };
    chessRef.current = new Chess();
    setError(null);
    setFlipped(false);
    setViewPly(null);
    commitState({
      token,
      fen: START_FEN,
      moves: [],
      lastMove: null,
      turn: 'w',
      status: 'playing',
      thinkingSide: null,
      result: null,
    });
    void runLoop(token);
  };

  const pauseMatch = () => {
    const current = stateRef.current;
    if (current.status !== 'playing') return;
    stopEngine();
    const token = ++tokenRef.current;
    commitState({ ...current, token, status: 'paused', thinkingSide: null });
  };

  const resumeMatch = () => {
    const current = stateRef.current;
    if (current.status !== 'paused') return;
    const token = ++tokenRef.current;
    commitState({ ...current, token, status: 'playing', thinkingSide: null });
    void runLoop(token);
  };

  useEffect(() => {
    return () => {
      matchSeqRef.current += 1;
      tokenRef.current++;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const movePairs = useMemo(() => {
    const pairs: { no: number; white?: ArenaMove; black?: ArenaMove }[] = [];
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

  const accuracyByColor = useMemo(() => {
    const totals: Record<Color, { sum: number; count: number }> = {
      w: { sum: 0, count: 0 },
      b: { sum: 0, count: 0 },
    };
    for (const grade of Object.values(moveGrades)) {
      totals[grade.color].sum += grade.accuracy;
      totals[grade.color].count += 1;
    }
    return {
      w: totals.w.count ? totals.w.sum / totals.w.count : null,
      b: totals.b.count ? totals.b.sum / totals.b.count : null,
    } as Record<Color, number | null>;
  }, [moveGrades]);

  // Grade each move so both bots show live accuracy and the latest move can show its quality icon.
  useEffect(() => {
    if ((!settings.accuracyMeters && !settings.evalSymbols) || state.moves.length === 0) return;
    const matchSeq = matchSeqRef.current;
    let positions: string[];
    try {
      positions = replayUcis(state.moves.map((item) => item.uci), START_FEN).positions;
    } catch {
      return;
    }
    const match = matchRef.current;
    for (let ply = 1; ply <= state.moves.length; ply++) {
      if (gradedPendingRef.current.has(ply) || moveGrades[ply]) continue;
      const move = state.moves[ply - 1];
      const fenBefore = positions[ply - 1];
      const fenAfter = positions[ply];
      if (!move || !fenBefore || !fenAfter) continue;
      gradedPendingRef.current.add(ply);
      const moverName = (move.color === 'w' ? match?.white : match?.black)?.name ?? `${sideLabel(move.color)} bot`;
      explainMove({
        fenBefore,
        san: move.san,
        uci: move.uci,
        ply,
        mover: 'bot',
        moverName,
        evaluate: (fen, depth) => getStockfish().evaluate(fen, depth),
        depth: 8,
      })
        .then((exp) => {
          if (matchSeqRef.current !== matchSeq) return;
          gradedPendingRef.current.delete(ply);
          const cls = liveQualityClass({
            cls: exp.cls,
            cpl: exp.cpl,
            evalBefore: exp.evalBefore,
            evalAfter: exp.evalAfter,
            knownOpening: isKnownOpeningPosition(fenAfter),
          });
          const marker = qualityMarkerFor(cls);
          setMoveGrades((prev) => ({
            ...prev,
            [ply]: {
              color: move.color,
              accuracy: moveAccuracy(exp.evalBefore, exp.evalAfter),
              cls,
              badge: marker ? { label: marker.label, color: marker.color } : null,
            },
          }));
        })
        .catch(() => {
          if (matchSeqRef.current === matchSeq) gradedPendingRef.current.delete(ply);
        });
    }
  }, [state.moves, state.token, settings.accuracyMeters, settings.evalSymbols, moveGrades]);

  const viewedGrade = viewingPly > 0 ? moveGrades[viewingPly] : null;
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
    const thinking = state.status === 'playing' && state.thinkingSide === color;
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
    const total = stateRef.current.moves.length;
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
            Stockfish quality check and their own opening books.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="green"><Cpu size={13} /> Stockfish 19 · local</Badge>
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
            <strong>How AI vs AI works.</strong> Custom bots use your blend: their learned opening book, playing style, blended Elo
            and difficulty. Legend bots follow that player&apos;s signature opening lines and play at the legend&apos;s engine
            strength. Both bots use the local Maia-3 and Stockfish engines. Each side takes at least 3 seconds per move so you can follow the game, and a full game can take a few minutes.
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

                {error && <Notice tone="warn" icon={<Flag size={15} />}>{error}</Notice>}
                {state.result && (
                  <div className="result-banner arena-result">
                    <div>
                      <strong><Trophy size={14} /> {state.result.title}</strong>
                      <span>{state.result.reason} · {state.moves.length} plies</span>
                    </div>
                  </div>
                )}

                <div className="arena-controls">
                  {state.status === 'playing' && (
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
                  {state.status === 'playing' && state.thinkingSide && (
                    <span className="arena-status">
                      <span className="thinking-dots"><i /><i /><i /></span> {nameFor(state.thinkingSide)} is thinking…
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="arena-side">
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
