import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Bot, Cpu, Crown, Flag, FlipVertical2, Pause, Play as PlayIcon, RotateCcw, Sparkles, Swords, Trophy } from 'lucide-react';
import { Chess } from 'chess.js';
import type { PageId } from '../nav';
import type { BlendConfig, Color, Difficulty } from '../types';
import { useApp } from '../state/AppContext';
import { START_FEN, describeGameOver, moveToUci, uciToMove } from '../lib/chess';
import { loadBuilderConfig } from '../lib/blendStorage';
import { blendEntryCount, buildBlendData, normalizeBlendConfig, summarizeBlendElo } from '../lib/blend';
import { buildLegendBook } from '../lib/legends';
import { formatDifficulty, chooseBotMove } from '../lib/bot';
import { LEGENDS, getLegend, type LegendBot } from '../data/legends';
import { legendPortrait } from '../lib/legendPortraits';
import { Board } from '../components/Board';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Notice } from '../components/ui';

interface CustomOption {
  id: string;
  name: string;
  detail: string;
  config: BlendConfig;
  difficulty: Difficulty;
}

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
  custom: CustomOption;
  legend: LegendBot;
  customSide: Color;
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

export function AiVsAi({ onNavigate }: { onNavigate: (page: PageId) => void }) {
  const { accounts, bots, settings, ready } = useApp();
  const [customId, setCustomId] = useState('');
  const [legendId, setLegendId] = useState(LEGENDS[0]?.id ?? '');
  const [customSide, setCustomSide] = useState<Color>('w');
  const [flipped, setFlipped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<ArenaState>(IDLE_STATE);

  const stateRef = useRef(state);
  const chessRef = useRef(new Chess());
  const tokenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const matchRef = useRef<MatchSetup | null>(null);
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;

  // Saved bots plus the blend currently built on the Players & Blend page.
  const customBots = useMemo<CustomOption[]>(() => {
    if (!ready) return [];
    const options: CustomOption[] = [];
    const builder = normalizeBlendConfig(accounts, loadBuilderConfig(accounts));
    if (blendEntryCount(builder) > 0) {
      options.push({
        id: 'builder',
        name: builder.name?.trim() || 'Your blend',
        detail: 'Current blend from Players & Blend',
        config: builder,
        difficulty: 0,
      });
    }
    for (const bot of bots) {
      const config = normalizeBlendConfig(accounts, bot.config);
      if (blendEntryCount(config) === 0) continue;
      options.push({
        id: `saved:${bot.id}`,
        name: bot.name,
        detail: 'Saved bot',
        config,
        difficulty: bot.difficulty,
      });
    }
    return options;
  }, [accounts, bots, ready]);

  useEffect(() => {
    if (customBots.length && !customBots.some((bot) => bot.id === customId)) setCustomId(customBots[0].id);
  }, [customBots, customId]);

  const selectedCustom = customBots.find((bot) => bot.id === customId) ?? customBots[0] ?? null;
  const selectedLegend = getLegend(legendId) ?? LEGENDS[0] ?? null;

  const blendPreview = useMemo(() => {
    if (!selectedCustom) return null;
    const data = buildBlendData(accounts, selectedCustom.config, { withBook: false });
    const elo = summarizeBlendElo(data)?.elo ?? null;
    const players =
      data.accountShares.filter((item) => item.share > 0).length + data.legendShares.filter((item) => item.share > 0).length;
    return { elo: elo === null ? null : Math.round(elo), players };
  }, [accounts, selectedCustom]);

  const activeMatch = state.status === 'idle' ? null : matchRef.current;
  const shownCustom = activeMatch?.custom ?? selectedCustom;
  const shownLegend = activeMatch?.legend ?? selectedLegend;
  const theCustomSide: Color = activeMatch?.customSide ?? customSide;
  const isActive = state.status === 'playing' || state.status === 'paused';

  const shownCustomElo = useMemo(() => {
    if (!shownCustom) return null;
    const data = buildBlendData(accounts, shownCustom.config, { withBook: false });
    const elo = summarizeBlendElo(data)?.elo;
    return elo === undefined || elo === null ? null : Math.round(elo);
  }, [accounts, shownCustom]);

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
      commitState({ ...live, thinkingSide: turn });
      const abort = new AbortController();
      abortRef.current = abort;
      try {
        const customTurn = turn === match.customSide;
        let book;
        let baseElo: number;
        let difficulty: Difficulty;
        if (customTurn) {
          const blend = buildBlendData(accountsRef.current, match.custom.config, { botColor: turn });
          book = blend.book;
          baseElo = summarizeBlendElo(blend)?.elo ?? 1500;
          difficulty = match.custom.difficulty;
        } else {
          book = buildLegendBook(match.legend, turn);
          baseElo = match.legend.strength;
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
        const move = chessRef.current.move(uciToMove(result.uci));
        const current = stateRef.current;
        const info = describeGameOver(chessRef.current);
        let outcome: ArenaResult | null = null;
        if (info.over) {
          if (info.result === 'draw' || !info.result) {
            outcome = { winner: null, title: 'Draw', reason: info.reason };
          } else {
            const winner: Color = info.result === 'win' ? 'w' : 'b';
            const winnerName = winner === match.customSide ? match.custom.name : match.legend.name;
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
        if (info.over) return;
        // Let the board paint before the next engine call.
        await new Promise((resolve) => setTimeout(resolve, 250));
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
    if (!selectedCustom || !selectedLegend) return;
    stopEngine();
    const token = ++tokenRef.current;
    matchRef.current = { custom: selectedCustom, legend: selectedLegend, customSide };
    chessRef.current = new Chess();
    setError(null);
    setFlipped(false);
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

  const orientation: Color = flipped ? (theCustomSide === 'w' ? 'b' : 'w') : theCustomSide;
  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = topColor === 'w' ? 'b' : 'w';

  const nameFor = (color: Color) => (color === theCustomSide ? shownCustom?.name ?? 'Your bot' : shownLegend?.name ?? 'Legend bot');

  const renderBar = (color: Color) => {
    const isCustom = color === theCustomSide;
    const thinking = state.status === 'playing' && state.thinkingSide === color;
    const elo = isCustom ? shownCustomElo ?? 1500 : shownLegend?.strength ?? null;
    return (
      <div className={`player-bar ${thinking ? 'is-active' : ''}`}>
        {isCustom ? (
          <Avatar name={shownCustom?.name ?? 'Your bot'} size={42} />
        ) : (
          <Avatar
            name={shownLegend?.name ?? 'Legend bot'}
            size={42}
            tone={shownLegend?.accent}
            image={legendPortrait(shownLegend?.id)}
          />
        )}
        <div className="player-bar-info">
          <div className="player-bar-name">
            <strong>{isCustom ? shownCustom?.name ?? 'Your bot' : shownLegend?.name ?? 'Legend bot'}</strong>
            <Badge tone={isCustom ? 'green' : 'blue'}>{isCustom ? 'Your custom bot' : 'Legend bot'}</Badge>
            <Badge tone="green">≈ {elo} Elo</Badge>
            {thinking && (
              <span className="thinking-pill">
                <span className="thinking-dots"><i /><i /><i /></span> thinking
              </span>
            )}
          </div>
          <span className="player-bar-sub">
            {sideLabel(color)} ·{' '}
            {isCustom
              ? shownCustom?.detail ?? 'Custom bot'
              : `${shownLegend?.years ?? ''} · ${shownLegend?.title ?? ''}`}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="page page-arena">
      <div className="page-header">
        <div>
          <div className="eyebrow">AI vs AI</div>
          <h1 className="page-title">Custom bot vs legend bot</h1>
          <p className="page-subtitle">
            Put your custom blend on the board against one of {LEGENDS.length} historical legend bots. Both sides move automatically with
            Maia-3 human move predictions, a Stockfish quality check and their own opening books.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="green"><Cpu size={13} /> Stockfish 19 · local</Badge>
          <Badge tone="green"><Sparkles size={13} /> Maia-3 5M · local</Badge>
        </div>
      </div>

      {!ready ? (
        <Card><div className="play-loading">Loading local data and engines…</div></Card>
      ) : customBots.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Bot size={22} />}
            title="Build your custom bot first"
            action={
              <Button variant="primary" onClick={() => onNavigate('players')}>
                Open Players &amp; Blend
              </Button>
            }
          >
            <p>Import your games or mix in historical players in Players &amp; Blend. Then return here to match your custom bot against a legend bot.</p>
          </EmptyState>
        </Card>
      ) : (
        <>
          <Notice tone="info" icon={<Swords size={16} />}>
            <strong>How AI vs AI works.</strong> Your custom bot uses your blend: its learned opening book, playing style, blended Elo and
            difficulty. The legend bot follows that player&apos;s signature opening lines and plays at the legend&apos;s engine strength. Both
            bots use the local Maia-3 and Stockfish engines, so a full game can take a few minutes.
          </Notice>

          <div className="arena-layout">
            <div className="arena-main">
              <div className="arena-board-card">
                {renderBar(topColor)}
                <div className="arena-board-holder">
                  <Board
                    fen={state.fen}
                    orientation={orientation}
                    lastMove={state.lastMove}
                    coordinates={settings.coordinates}
                    animations={settings.animations}
                    interactive={false}
                    size="viewer"
                    resetKey={state.token}
                  />
                </div>
                {renderBar(bottomColor)}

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
                <CardHeader icon={<Swords size={18} />} title="Match setup" subtitle="Choose your custom bot, its opponent and the side." />
                <div className="arena-picker">
                  <label className="field">
                    <span>Your custom bot</span>
                    <select
                      value={selectedCustom?.id ?? ''}
                      onChange={(event) => setCustomId(event.target.value)}
                      disabled={isActive}
                      aria-label="Choose your custom bot"
                    >
                      {customBots.map((option) => (
                        <option key={option.id} value={option.id}>{option.name}</option>
                      ))}
                    </select>
                  </label>
                  {selectedCustom && (
                    <div className="arena-bot-meta">
                      <Avatar name={selectedCustom.name} size={38} />
                      <div>
                        <strong>{selectedCustom.name}</strong>
                        <span>
                          {selectedCustom.detail}
                          {blendPreview?.players ? ` · ${blendPreview.players} player${blendPreview.players === 1 ? '' : 's'}` : ''}
                        </span>
                        <div className="arena-bot-tags">
                          <Badge tone="green">≈ {blendPreview?.elo ?? 1500} Elo</Badge>
                          {selectedCustom.difficulty !== 0 && <Badge tone="neutral">{formatDifficulty(selectedCustom.difficulty)}</Badge>}
                        </div>
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    className="arena-swap-btn"
                    onClick={() => setCustomSide((side) => (side === 'w' ? 'b' : 'w'))}
                    disabled={isActive}
                  >
                    <ArrowLeftRight size={14} /> Your bot plays {customSide === 'w' ? 'White' : 'Black'} · Swap sides
                  </button>
                  <label className="field">
                    <span>Legend bot</span>
                    <select
                      value={selectedLegend?.id ?? ''}
                      onChange={(event) => setLegendId(event.target.value)}
                      disabled={isActive}
                      aria-label="Choose a legend bot"
                    >
                      {LEGENDS.map((item) => (
                        <option key={item.id} value={item.id}>{item.name} · {item.years}</option>
                      ))}
                    </select>
                  </label>
                  {selectedLegend && (
                    <div className="arena-bot-meta">
                      <Avatar name={selectedLegend.name} size={38} tone={selectedLegend.accent} image={legendPortrait(selectedLegend.id)} />
                      <div>
                        <strong>{selectedLegend.name} <span className="arena-bot-signature">· {selectedLegend.signature}</span></strong>
                        <span>{selectedLegend.title} · {selectedLegend.years}</span>
                        <div className="arena-bot-tags">
                          <Badge tone="blue">≈ {selectedLegend.strength} Elo</Badge>
                          {selectedLegend.style.slice(0, 3).map((trait) => (
                            <Badge key={trait} tone="neutral">{trait}</Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                  {!isActive && (
                    <Button variant="primary" onClick={beginMatch} disabled={!selectedCustom || !selectedLegend}>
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
                  <p className="moves-empty">Pick your bots, then press Start match. Both sides play on their own.</p>
                ) : (
                  <div className="moves-list arena-moves-list" aria-label="Match moves">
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
