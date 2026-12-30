import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  Cpu,
  Lightbulb,
  LoaderCircle,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import {
  DEFAULT_TC_INFLUENCE,
  TIME_CLASSES,
  defaultBlendConfig,
  type BlendConfig,
  type Color,
  type Difficulty,
  type StoredGame,
  type Termination,
  type TimeClass,
} from '../types';
import { useApp } from '../state/AppContext';
import type { NavOptions, PageId } from '../nav';
import { START_FEN, formatEval, replayUcis, uciToMove } from '../lib/chess';
import { getStockfish } from '../lib/engine';
import { SELECTED_BOT_KEY, SELECTED_LEGEND_KEY, loadBuilderConfig } from '../lib/blendStorage';
import {
  blendEntryCount,
  buildBlendData,
  normalizeBlendConfig,
  summarizeBlendElo,
} from '../lib/blend';
import {
  chooseBotMove,
  effectiveMaiaElo,
  isDifficulty,
  topBotMoves,
  type BotDecisionPreview,
} from '../lib/bot';
import { getLegend } from '../data/legends';
import { legendPortrait } from '../lib/legendPortraits';
import { buildLegendBook } from '../lib/legends';
import { playSound } from '../lib/sounds';
import { analyzeGame, evalBarWhitePercent, evalForWhite, moveAccuracy, summarizeWeightedElo } from '../lib/analysis';
import { classifyOpening, isKnownOpeningPosition } from '../lib/openings';
import { explainMove, type MoveExplanation } from '../lib/explain';
import { buildGameReview, type GameReview } from '../lib/review';
import { qualityMarkerFor, type ReviewMarkerClass } from '../lib/moveQuality';
import { buildHint, buildTopMoves, type TopHint, type TopMove } from '../lib/topMoves';
import { buildThreatReport, type ThreatReport } from '../lib/threats';
import { buildPositionFactors } from '../lib/positionFactors';
import { buildTacticsFinder, type TacticsFinderReport } from '../lib/tacticsFinder';
import { newActiveGameId, type ActiveGame } from '../lib/activeGames';
import { Board, type BoardMarker } from '../components/Board';
import { GameReviewPanel } from '../components/GameReviewPanel';
import { Avatar, Badge, Button, Card, CardHeader, Notice } from '../components/ui';

import {
  type BotInfo,
  type Outcome,
  type PlayState,
  commitMoveState,
  makeInitialState,
  playGameEndSound,
} from './play/playCore';
import { PositionFactors } from './play/PositionFactors';
import { MoveExplanationBalloon } from './play/MoveExplanationBalloon';
import { PlayUnderboard } from './play/PlayUnderboard';
import { PlayExtrasCards } from './play/PlayExtrasCards';
import { PlaySidePanel } from './play/PlaySidePanel';
import { PlayModals } from './play/PlayModals';
export function Play({
  onNavigate,
  initialLegendId,
  initialColor,
  initialGameId,
  initialBotId,
}: {
  onNavigate: (page: PageId, opts?: NavOptions) => void;
  initialLegendId?: string;
  initialColor?: 'w' | 'b' | 'random';
  initialGameId?: string;
  initialBotId?: string;
}) {
  const {
    accounts,
    bots,
    settings,
    ready,
    activeGames,
    saveActiveGame,
    removeActiveGame,
    recordHistoryGame,
    removeHistoryGame,
  } = useApp();

  const [config, setConfig] = useState<BlendConfig>(() => defaultBlendConfig());
  const [configReady, setConfigReady] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>(0);
  const [activeBotName, setActiveBotName] = useState<string | null>(null);
  const [selectedBotId, setSelectedBotId] = useState('');
  const [blendInfoOpen, setBlendInfoOpen] = useState(false);
  const [legendId, setLegendId] = useState<string | null>(null);
  const [sideChoice, setSideChoice] = useState<'w' | 'b' | 'random'>('w');
  const [flipped, setFlipped] = useState(false);

  const tokenRef = useRef(1);
  const chessRef = useRef(new Chess());
  const abortRef = useRef<AbortController | null>(null);
  const botBusyRef = useRef(false);
  const stateRef = useRef<PlayState | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef('');
  if (!activeIdRef.current) activeIdRef.current = newActiveGameId();
  const activeCreatedRef = useRef(0);
  if (!activeCreatedRef.current) activeCreatedRef.current = Date.now();

  const [state, setState] = useState<PlayState>(() => makeInitialState('w', 1));
  stateRef.current = state;
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [thinking, setThinking] = useState(false);
  const [botStage, setBotStage] = useState('');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [botInfo, setBotInfo] = useState<BotInfo | null>(null);
  const [botPreview, setBotPreview] = useState<BotDecisionPreview | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string; custom?: boolean } | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const viewPlyRef = useRef<number | null>(null);
  viewPlyRef.current = viewPly;
  const [showResult, setShowResult] = useState(false);
  const [movesOpen, setMovesOpen] = useState(true);
  const [showEval, setShowEval] = useState(true);
  const [evalInfo, setEvalInfo] = useState<{ fen: string; cp: number } | null>(null);
  const [showTopMoves, setShowTopMoves] = useState(false);
  const [topMoves, setTopMoves] = useState<{ fen: string; depth: number; side: Color; moves: TopMove[] } | null>(null);
  const [topMovesLoading, setTopMovesLoading] = useState(false);
  const [topMovesError, setTopMovesError] = useState<string | null>(null);
  const [hint, setHint] = useState<TopHint | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);
  const hintRequestRef = useRef(0);
  const [threatsPly, setThreatsPly] = useState<number | null>(null);
  const [tacticsPly, setTacticsPly] = useState<number | null>(null);
  const [tacticsReport, setTacticsReport] = useState<TacticsFinderReport | null>(null);
  const [tacticsLoading, setTacticsLoading] = useState(false);
  const [tacticsError, setTacticsError] = useState<string | null>(null);
  const tacticsRequestRef = useRef(0);
  const [botHold, setBotHold] = useState(false);
  const [customBotMove, setCustomBotMove] = useState(false);
  const [clearMarksKey, setClearMarksKey] = useState(0);
  const [resignOpen, setResignOpen] = useState(false);
  const [tcOverrides, setTcOverrides] = useState<Partial<Record<TimeClass, boolean>>>({});
  const [explainPly, setExplainPly] = useState<number | null>(null);
  const [explanations, setExplanations] = useState<Record<number, MoveExplanation>>({});
  const [explainPending, setExplainPending] = useState<Record<number, boolean>>({});
  const [explainErrors, setExplainErrors] = useState<Record<number, string>>({});
  const explainCacheRef = useRef<Map<number, MoveExplanation>>(new Map());
  const explainPendingRef = useRef<Set<number>>(new Set());
  const [review, setReview] = useState<GameReview | null>(null);
  const [reviewRunning, setReviewRunning] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewProgress, setReviewProgress] = useState({ done: 0, total: 0 });
  const reviewAbortRef = useRef<AbortController | null>(null);

  const commit = (next: PlayState) => {
    stateRef.current = next;
    setState(next);
    return next;
  };

  /** Rebuild a saved ongoing game so the board and the bot continue where they stopped. */
  const resumeActiveGame = (saved: ActiveGame): boolean => {
    let restoredChess: Chess;
    try {
      restoredChess = new Chess(saved.fen);
    } catch {
      return false;
    }
    const token = ++tokenRef.current;
    abortRef.current?.abort();
    abortRef.current = null;
    botBusyRef.current = false;
    let restoredConfig = normalizeBlendConfig(accounts, saved.config);
    if (!blendEntryCount(restoredConfig) && accounts.length) restoredConfig = defaultBlendConfig(accounts);
    setConfig(restoredConfig);
    setDifficulty(isDifficulty(saved.difficulty) ? saved.difficulty : 0);
    setActiveBotName(saved.activeBotName);
    setSelectedBotId(saved.selectedBotId);
    const savedLegend = getLegend(saved.legendId);
    setLegendId(savedLegend ? savedLegend.id : null);
    setTcOverrides(saved.tcOverrides ?? {});
    setSideChoice(saved.sideChoice ?? saved.playerColor);
    activeIdRef.current = saved.id;
    activeCreatedRef.current = saved.createdAt;
    chessRef.current = restoredChess;
    setThinking(false);
    setBotStage('');
    setEngineError(null);
    setBotInfo(saved.botInfo ?? null);
    setBotPreview(null);
    setPendingPromotion(null);
    setViewPly(null);
    setShowResult(false);
    setMovesOpen(true);
    setFlipped(false);
    setResignOpen(false);
    setEvalInfo(null);
    hintRequestRef.current++;
    setHint(null);
    setHintError(null);
    setHintLoading(false);
    setThreatsPly(null);
    setTacticsPly(null);
    setTacticsReport(null);
    setTacticsLoading(false);
    setTacticsError(null);
    tacticsRequestRef.current++;
    setBotHold(false);
    setCustomBotMove(false);
    setExplanations({});
    setExplainPending({});
    setExplainErrors({});
    explainCacheRef.current = new Map();
    explainPendingRef.current = new Set();
    reviewAbortRef.current?.abort();
    setReview(null);
    setReviewRunning(false);
    setReviewError(null);
    setReviewProgress({ done: 0, total: 0 });
    const lastPly = saved.moves.length;
    setExplainPly(lastPly > 0 ? lastPly : null);
    commit({
      token,
      fen: saved.fen,
      moves: saved.moves,
      historyUcis: saved.historyUcis,
      lastMove: saved.lastMove,
      turn: saved.turn,
      status: 'playing',
      result: null,
      playerColor: saved.playerColor,
      botColor: saved.botColor,
      premove: null,
    });
    return true;
  };

  /* ------------------------- bot configuration loading ------------------------ */
  useEffect(() => {
    if (!ready || configReady) return;
    if (initialGameId) {
      const saved = activeGames.find((g) => g.id === initialGameId);
      if (saved && resumeActiveGame(saved)) {
        setConfigReady(true);
        return;
      }
    }
    let nextConfig = defaultBlendConfig(accounts);
    let nextDiff: Difficulty = isDifficulty(settings.defaultDifficulty) ? settings.defaultDifficulty : 0;
    let nextName: string | null = null;
    let nextBotId = '';
    let nextLegendId: string | null = null;
    try {
      const requestedLegend = getLegend(initialLegendId);
      const savedLegend = requestedLegend ?? getLegend(localStorage.getItem(SELECTED_LEGEND_KEY));
      if (savedLegend) {
        nextLegendId = savedLegend.id;
        nextDiff = 0;
        localStorage.setItem(SELECTED_LEGEND_KEY, savedLegend.id);
        localStorage.removeItem(SELECTED_BOT_KEY);
      } else {
        const requestedBot = initialBotId ? bots.find((b) => b.id === initialBotId) : null;
        const savedId = requestedBot ? requestedBot.id : localStorage.getItem(SELECTED_BOT_KEY);
        const bot = requestedBot ?? bots.find((b) => b.id === savedId);
        if (bot) {
          const cleaned = normalizeBlendConfig(accounts, bot.config);
          if (blendEntryCount(cleaned)) {
            nextConfig = cleaned;
            nextDiff = isDifficulty(bot.difficulty) ? bot.difficulty : 0;
            nextName = bot.name;
            nextBotId = bot.id;
            localStorage.setItem(SELECTED_BOT_KEY, bot.id);
            localStorage.removeItem(SELECTED_LEGEND_KEY);
          }
        } else {
          // Use the blend currently built on the Players page, including its
          // excluded time controls, so "Your blend" matches what you configured.
          nextConfig = loadBuilderConfig(accounts);
        }
      }
    } catch {
      /* ignore storage errors */
    }
    if (!blendEntryCount(nextConfig) && accounts.length) nextConfig = defaultBlendConfig(accounts);
    setConfig(nextConfig);
    setDifficulty(nextDiff);
    setActiveBotName(nextName);
    setSelectedBotId(nextBotId);
    setLegendId(nextLegendId);
    setTcOverrides({});
    setConfigReady(true);
    // A legend picked on Play Bot, or a saved blend picked on History,
    // starts a new game right away.
    if (
      (initialLegendId && nextLegendId === initialLegendId) ||
      (initialBotId && nextBotId === initialBotId)
    ) {
      const color = initialColor ?? 'w';
      setSideChoice(color);
      startNewGame(color);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, configReady]);

  // If accounts arrive after the page loaded empty, adopt the default blend.
  useEffect(() => {
    if (!configReady) return;
    if (accounts.length && blendEntryCount(config) === 0 && !activeBotName) {
      setConfig(loadBuilderConfig(accounts));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts.length, configReady]);

  // Saved builder exclusions (tcInfluence 0) apply to bots. The Play page can
  // override them for the current session without changing the saved blend.
  const playConfig = useMemo(() => {
    const tcInfluence = { ...config.tcInfluence };
    for (const tc of TIME_CLASSES) {
      if (tcOverrides[tc] === true) tcInfluence[tc] = 0;
      else if (tcOverrides[tc] === false && tcInfluence[tc] === 0) tcInfluence[tc] = DEFAULT_TC_INFLUENCE[tc] ?? 100;
    }
    return { ...config, tcInfluence };
  }, [config, tcOverrides]);
  const blend = useMemo(
    () => buildBlendData(accounts, playConfig, { botColor: state.botColor }),
    [accounts, playConfig, state.botColor],
  );
  const legend = useMemo(() => getLegend(legendId), [legendId]);
  const legendBook = useMemo(
    () => (legend ? buildLegendBook(legend, state.botColor) : null),
    [legend, state.botColor],
  );
  const opponentBook = legendBook ?? blend.book;
  const baseSummary = useMemo(() => summarizeBlendElo(blend), [blend]);
  const baseElo = legend ? legend.strength : baseSummary?.elo ?? null;
  const baseUsed = baseElo ?? 1500;
  const effectiveElo = effectiveMaiaElo(baseUsed, difficulty);
  const activeShares = blend.accountShares.filter((a) => a.share > 0);
  const activeLegendShares = blend.legendShares.filter((l) => l.share > 0);
  const blendNames = [...activeLegendShares.map((l) => l.name), ...activeShares.map((a) => a.name)];
  const customBlendName = legend ? '' : activeBotName?.trim() || config.name?.trim() || '';
  const botName = legend
    ? legend.name
    : customBlendName ||
      (blendNames.length === 0
        ? 'Maia baseline'
        : blendNames.length === 1
          ? blendNames[0]
          : `${blendNames[0]} + ${blendNames.length - 1} more`);
  const pageTitle = legend ? `Face ${legend.name}` : customBlendName ? `Face ${customBlendName}` : 'Face your blend';
  const botPortrait = legend ? legendPortrait(legend.id) : legendPortrait(activeLegendShares[0]?.legendId);
  const botAccent = legend?.accent ?? activeLegendShares[0]?.accent;
  const blendMembers = useMemo(() => {
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const weightByAccount = new Map<string, number>();
    for (const item of blend.weightedGames) {
      weightByAccount.set(item.accountId, (weightByAccount.get(item.accountId) ?? 0) + item.weight);
    }
    return [
      ...blend.accountShares
        .filter((a) => a.share > 0)
        .map((a) => {
          const account = accountById.get(a.accountId);
          const summary = account ? summarizeWeightedElo(account.games.map((game) => ({ game, weight: 1 }))) : null;
          const weight = weightByAccount.get(a.accountId) ?? 0;
          return {
            key: `account:${a.accountId}`,
            name: a.name,
            kind: 'Imported account',
            detail: weight <= 0 ? 'No games in the active time controls' : summary ? `${summary.games} analyzed games` : 'No analyzed games yet',
            elo: summary?.elo ?? null,
            approx: false,
            weight,
          };
        }),
      ...blend.legendShares
        .filter((l) => l.share > 0)
        .map((l) => ({
          key: `legend:${l.legendId}`,
          name: l.name,
          kind: 'Historical player',
          detail: 'Strength target',
          elo: l.strength,
          approx: true,
          weight: l.share,
        })),
    ].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
  }, [blend, accounts]);

  // Effective blend summary for the side panel.
  const selectedTcCount = TIME_CLASSES.filter((tc) => (playConfig.tcInfluence[tc] ?? 0) > 0).length;

  const toggleTcInPlay = (tc: TimeClass) => {
    const included = (playConfig.tcInfluence[tc] ?? 0) > 0;
    setTcOverrides((prev) => ({ ...prev, [tc]: included }));
  };

  const finishWithOutcome = (outcome: Outcome, title: string, reason: string, termination: Termination) => {
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing') return;
    tokenRef.current++;
    abortRef.current?.abort();
    botBusyRef.current = false;
    setThinking(false);
    setBotStage('');
    setBotPreview(null);
    setPendingPromotion(null);
    setBotHold(false);
    setCustomBotMove(false);
    const next: PlayState = {
      ...cur,
      token: tokenRef.current,
      status: 'over',
      result: { outcome, title, reason, termination },
      premove: null,
    };
    commit(next);
    setShowResult(true);
    playGameEndSound(outcome, termination, settings.sound);
  };

  /* ----------------------------- game lifecycle ------------------------------ */
  const startNewGame = (playerColorInput: 'w' | 'b' | 'random') => {
    const token = ++tokenRef.current;
    activeIdRef.current = newActiveGameId();
    activeCreatedRef.current = Date.now();
    abortRef.current?.abort();
    abortRef.current = null;
    botBusyRef.current = false;
    const playerColor: Color = playerColorInput === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : playerColorInput;
    chessRef.current = new Chess();
    setThinking(false);
    setBotStage('');
    setEngineError(null);
    setBotInfo(null);
    setBotPreview(null);
    setPendingPromotion(null);
    setViewPly(null);
    setShowResult(false);
    setMovesOpen(true);
    setFlipped(false);
    setResignOpen(false);
    setEvalInfo(null);
    hintRequestRef.current++;
    setHint(null);
    setHintError(null);
    setHintLoading(false);
    setThreatsPly(null);
    setTacticsPly(null);
    setTacticsReport(null);
    setTacticsLoading(false);
    setTacticsError(null);
    tacticsRequestRef.current++;
    setBotHold(false);
    setCustomBotMove(false);
    setExplainPly(null);
    setExplanations({});
    setExplainPending({});
    setExplainErrors({});
    explainCacheRef.current = new Map();
    explainPendingRef.current = new Set();
    reviewAbortRef.current?.abort();
    setReview(null);
    setReviewRunning(false);
    setReviewError(null);
    setReviewProgress({ done: 0, total: 0 });
    commit(makeInitialState(playerColor, token));
  };

  const rematch = () => {
    const cur = stateRef.current;
    if (!cur) return;
    const nextColor: 'w' | 'b' = cur.playerColor === 'w' ? 'b' : 'w';
    setSideChoice(nextColor);
    startNewGame(nextColor);
  };

  const selectOpponent = (value: string) => {
    setTcOverrides({});
    if (value.startsWith('legend:')) {
      const legendChoice = getLegend(value.slice('legend:'.length));
      if (!legendChoice) return;
      setLegendId(legendChoice.id);
      setActiveBotName(null);
      setSelectedBotId('');
      setDifficulty(isDifficulty(settings.defaultDifficulty) ? settings.defaultDifficulty : 0);
      try {
        localStorage.setItem(SELECTED_LEGEND_KEY, legendChoice.id);
        localStorage.removeItem(SELECTED_BOT_KEY);
      } catch {
        /* ignore */
      }
      startNewGame(sideChoice);
      return;
    }
    setLegendId(null);
    try {
      localStorage.removeItem(SELECTED_LEGEND_KEY);
    } catch {
      /* ignore */
    }
    if (value.startsWith('bot:')) {
      selectSavedBot(value.slice('bot:'.length));
      return;
    }
    // Back to the current blend.
    try {
      localStorage.removeItem(SELECTED_BOT_KEY);
    } catch {
      /* ignore */
    }
    setSelectedBotId('');
    setActiveBotName(null);
    setConfig(loadBuilderConfig(accounts));
    setDifficulty(isDifficulty(settings.defaultDifficulty) ? settings.defaultDifficulty : 0);
    startNewGame(sideChoice);
  };

  const selectSavedBot = (id: string) => {
    setLegendId(null);
    setTcOverrides({});
    try {
      localStorage.removeItem(SELECTED_LEGEND_KEY);
    } catch {
      /* ignore */
    }
    const bot = bots.find((b) => b.id === id);
    if (!bot) {
      setSelectedBotId('');
      setActiveBotName(null);
      setConfig(loadBuilderConfig(accounts));
      setDifficulty(isDifficulty(settings.defaultDifficulty) ? settings.defaultDifficulty : 0);
      startNewGame(sideChoice);
      return;
    }
    setConfig(normalizeBlendConfig(accounts, bot.config));
    setDifficulty(isDifficulty(bot.difficulty) ? bot.difficulty : 0);
    setActiveBotName(bot.name);
    setSelectedBotId(bot.id);
    try {
      localStorage.setItem(SELECTED_BOT_KEY, bot.id);
    } catch {
      /* ignore */
    }
    startNewGame(sideChoice);
  };

  const resign = () => {
    if (stateRef.current?.status !== 'playing') return;
    setResignOpen(true);
  };

  const confirmResign = () => {
    setResignOpen(false);
    finishWithOutcome('loss', 'You resigned', 'You resigned the game', 'resignation');
  };

  /* ---------------------------- move explanations ---------------------------- */
  const requestExplanation = (ply: number) => {
    const cur = stateRef.current;
    if (!cur || ply < 1 || ply > cur.moves.length) return;
    if (explainCacheRef.current.has(ply) || explainPendingRef.current.has(ply)) return;
    explainPendingRef.current.add(ply);
    const token = cur.token;
    setExplainPending((p) => ({ ...p, [ply]: true }));
    setExplainErrors((p) => {
      if (!(ply in p)) return p;
      const next = { ...p };
      delete next[ply];
      return next;
    });
    let fenBefore: string;
    try {
      fenBefore = replayUcis(cur.historyUcis.slice(0, ply - 1), START_FEN).finalFen;
    } catch {
      explainPendingRef.current.delete(ply);
      setExplainPending((p) => {
        const n = { ...p };
        delete n[ply];
        return n;
      });
      return;
    }
    const openingName = classifyOpening(cur.moves.slice(0, Math.min(ply, 24)).map((m) => m.san))?.name ?? null;
    const move = cur.moves[ply - 1];
    explainMove({
      fenBefore,
      san: move.san,
      uci: move.uci,
      ply,
      openingName,
      mover: move.color === cur.botColor ? 'bot' : 'player',
      moverName: botName,
      evaluate: (fen, depth) => getStockfish().evaluate(fen, depth),
      depth: 9,
    })
      .then((exp) => {
        explainPendingRef.current.delete(ply);
        if (stateRef.current?.token !== token) return;
        explainCacheRef.current.set(ply, exp);
        setExplanations((prev) => ({ ...prev, [ply]: exp }));
        setExplainPending((p) => {
          const n = { ...p };
          delete n[ply];
          return n;
        });
      })
      .catch((err) => {
        explainPendingRef.current.delete(ply);
        if (stateRef.current?.token !== token) return;
        setExplainPending((p) => {
          const n = { ...p };
          delete n[ply];
          return n;
        });
        setExplainErrors((p) => ({ ...p, [ply]: (err as Error).message || 'Stockfish could not evaluate this move.' }));
      });
  };

  // Prepare the explanation for the latest move and for the open balloon.
  useEffect(() => {
    if (state.moves.length > 0) requestExplanation(state.moves.length);
    if (explainPly !== null) requestExplanation(explainPly);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.moves.length, state.token, explainPly]);

  // Find tactics and ideas for the move selected in the tactics finder.
  useEffect(() => {
    if (tacticsPly === null || tacticsPly < 1 || tacticsPly > state.moves.length) {
      tacticsRequestRef.current++;
      setTacticsReport(null);
      setTacticsLoading(false);
      setTacticsError(null);
      return;
    }
    if (!ready || !configReady) return;
    const requestId = ++tacticsRequestRef.current;
    setTacticsLoading(true);
    setTacticsError(null);
    setTacticsReport(null);
    let fen: string;
    try {
      fen = replayUcis(state.historyUcis.slice(0, tacticsPly), START_FEN).finalFen;
    } catch (err) {
      setTacticsError(err instanceof Error ? err.message : 'Could not read this position.');
      setTacticsLoading(false);
      return;
    }
    const movesSan = state.moves.slice(0, tacticsPly).map((m) => m.san);
    const lastMoveSan = state.moves[tacticsPly - 1]?.san ?? null;
    const depth = 12;
    getStockfish()
      .analyze(fen, { depth, multipv: 3 })
      .then((res) => {
        if (tacticsRequestRef.current !== requestId) return;
        setTacticsReport(buildTacticsFinder({ fen, movesSan, lastMoveSan, depth, analysis: res }));
        setTacticsLoading(false);
      })
      .catch((err: unknown) => {
        if (tacticsRequestRef.current !== requestId) return;
        setTacticsError(err instanceof Error ? err.message : 'Stockfish could not analyse tactics.');
        setTacticsLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tacticsPly, state.historyUcis, state.moves, state.token, ready, configReady]);

  /* ------------------------------ saved active game -------------------------- */
  // Keep the ongoing game in the Active games list after each move or setting
  // change. A finished game leaves the list.
  useEffect(() => {
    if (!ready || !configReady) return;
    const id = activeIdRef.current;
    if (!id) return;
    if (state.status === 'over') {
      removeActiveGame(id);
      return;
    }
    // A game is listed after its first move. The one exception is a started
    // game where the bot is already to move (for example you took Black and
    // the bot has not replied yet), so it can still be found and resumed.
    if (state.moves.length === 0 && state.turn !== state.botColor) return;
    saveActiveGame({
      id,
      createdAt: activeCreatedRef.current || Date.now(),
      updatedAt: Date.now(),
      playerColor: state.playerColor,
      botColor: state.botColor,
      moves: state.moves,
      historyUcis: state.historyUcis,
      fen: state.fen,
      turn: state.turn,
      lastMove: state.lastMove,
      botName,
      legendId,
      selectedBotId,
      activeBotName,
      config,
      difficulty,
      tcOverrides,
      sideChoice,
      botInfo,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, botInfo, config, difficulty, tcOverrides, legendId, selectedBotId, activeBotName, botName, sideChoice, ready, configReady]);

  /* ------------------------------ post-game review --------------------------- */
  useEffect(() => {
    if (state.status !== 'over' || !ready || !configReady) return;
    const cur = stateRef.current;
    if (!cur || !cur.result) return;
    const token = cur.token;
    const gameMoves = cur.moves.map((m) => m.san);
    const playerColor = cur.playerColor;
    const gameResult = cur.result;
    const controller = new AbortController();
    reviewAbortRef.current?.abort();
    reviewAbortRef.current = controller;
    setReview(null);
    setReviewError(null);
    setReviewRunning(true);
    setReviewProgress({ done: 0, total: gameMoves.length + 1 });
    if (gameMoves.length === 0) {
      setReviewRunning(false);
      setReviewProgress({ done: 0, total: 0 });
      return;
    }
    const stored: StoredGame = {
      id: `play:${token}`,
      recordId: `play:${token}`,
      accountId: 'play',
      platform: 'pgn',
      opponent: botName,
      playerColor,
      result: gameResult.outcome === 'win' ? 'win' : gameResult.outcome === 'loss' ? 'loss' : 'draw',
      date: Date.now(),
      timeControl: 'untimed',
      timeClass: 'other',
      termination: gameResult.termination,
      moves: gameMoves,
      importedAt: Date.now(),
    };
    const reviewEvaluate = async (fen: string, d: number) => {
      const res = await getStockfish().analyze(fen, { depth: d, multipv: 5 });
      const first = res.lines[0];
      const topMoves = res.lines.map((line) => line.pv[0]).filter(Boolean);
      const best = res.bestMove === '(none)' ? '' : res.bestMove;
      if (best && !topMoves.includes(best)) topMoves.unshift(best);
      return { cp: first ? first.cp : 0, bestMove: best, topMoves: topMoves.slice(0, 5) };
    };
    analyzeGame(stored, 8, reviewEvaluate, {
      signal: controller.signal,
      onProgress: (p) => {
        if (!controller.signal.aborted) setReviewProgress(p);
      },
    })
      .then((analysis) => {
        if (controller.signal.aborted || stateRef.current?.token !== token) return;
        const openingName = classifyOpening(gameMoves)?.name ?? null;
        setReview(
          buildGameReview({
            analysis,
            movesSan: gameMoves,
            playerColor,
            botName,
            resultTitle: gameResult.title,
            resultReason: gameResult.reason,
            openingName,
            book: opponentBook,
          }),
        );
        setReviewRunning(false);
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError' || controller.signal.aborted) return;
        setReviewError((err as Error).message || 'The engine review stopped.');
        setReviewRunning(false);
      });
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, state.token, ready, configReady]);

  /* ------------------------------ finished games ----------------------------- */
  // Keep one compact record for every finished game so History can list it.
  useEffect(() => {
    if (!ready || !configReady) return;
    const cur = stateRef.current;
    if (!cur || cur.status !== 'over' || !cur.result) return;
    const id = activeIdRef.current;
    if (!id) return;
    recordHistoryGame({
      id,
      playedAt: Date.now(),
      createdAt: activeCreatedRef.current || Date.now(),
      botName,
      legendId,
      selectedBotId,
      botConfig: config,
      difficulty,
      playerColor: cur.playerColor,
      result: cur.result.outcome,
      title: cur.result.title,
      reason: cur.result.reason,
      termination: cur.result.termination,
      moves: cur.moves,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, state.token, ready, configReady]);

  /* --------------------------- player move handling -------------------------- */
  const handlePlayerMove = (from: string, to: string) => {
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing' || viewPly !== null) return;
    const custom = cur.turn === cur.botColor;
    if (custom && !customBotMove) return;
    if (!custom && cur.turn !== cur.playerColor) return;
    const chess = chessRef.current;
    const candidates = chess.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
    if (!candidates.length) {
      playSound('illegal', settings.sound);
      return;
    }
    if (candidates.some((m) => m.promotion)) {
      setPendingPromotion({ from, to, custom });
      return;
    }
    commitLocalMove(from, to, undefined, custom);
  };

  /** Commit a move for the player, or for the bot in custom bot move mode. */
  const commitLocalMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n', custom = false) => {
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing') return;
    if (custom ? cur.turn !== cur.botColor : cur.turn !== cur.playerColor) return;
    const chess = chessRef.current;
    let move: Move;
    try {
      move = chess.move({ from, to, promotion } as any);
    } catch {
      playSound('illegal', settings.sound);
      return;
    }
    const next = commitMoveState(cur, chess, move);
    commit(next);
    setTacticsPly(null);
    setBotHold(false);
    if (custom) setCustomBotMove(false);
    const playedPly = next.moves.length;
    if (next.status === 'over' && next.result) {
      tokenRef.current++;
      abortRef.current?.abort();
      botBusyRef.current = false;
      setThinking(false);
      setCustomBotMove(false);
      setBotHold(false);
      const overState = { ...next, token: tokenRef.current };
      commit(overState);
      setExplainPly(playedPly);
      requestExplanation(playedPly);
      setShowResult(true);
      playGameEndSound(next.result.outcome, next.result.termination, settings.sound);
      return;
    }
    // Keep the explanation balloon open after the move too.
    setExplainPly(playedPly);
    requestExplanation(playedPly);
    playMoveSound(chess, move, settings.sound);
  };

  const playMoveSound = (chess: Chess, move: Move, enabled: boolean) => {
    if (move.isPromotion()) playSound('promote', enabled);
    else if (move.isKingsideCastle() || move.isQueensideCastle()) playSound('castle', enabled);
    else if (move.isCapture()) playSound('capture', enabled);
    else if (chess.inCheck()) playSound('check', enabled);
    else playSound('move', enabled);
  };

  const choosePromotion = (piece: 'q' | 'r' | 'b' | 'n') => {
    if (!pendingPromotion) return;
    const { from, to, custom } = pendingPromotion;
    setPendingPromotion(null);
    commitLocalMove(from, to, piece, !!custom);
  };

  /* ------------------------------ premoves ---------------------------------- */
  const handlePremove = (from: string, to: string) => {
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing' || cur.turn !== cur.botColor || customBotMove) return;
    if (from === to) return;
    const move: { from: string; to: string } = { from, to };
    const same = cur.premove?.from === from && cur.premove?.to === to;
    const next = { ...cur, premove: same ? null : move };
    commit(next);
    playSound('notify', settings.sound);
  };

  /* ------------------------------- bot turn --------------------------------- */
  const runBotMove = async (token: number) => {
    if (botBusyRef.current) return;
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing' || cur.turn !== cur.botColor || cur.token !== token) return;
    botBusyRef.current = true;
    setThinking(true);
    setEngineError(null);
    setBotStage('Preparing engines…');
    const abort = new AbortController();
    abortRef.current = abort;
    const chess = chessRef.current;
    try {
      const res = await chooseBotMove({
        chess,
        book: opponentBook,
        difficulty,
        baseElo: baseUsed,
        historyUcis: cur.historyUcis,
        remainingSec: null,
        thinkMode: settings.botThink === 'quick' ? 'quick' : 'realistic',
        signal: abort.signal,
        onStage: (stage) => setBotStage(stage),
        onDecision: (preview) => {
          if (tokenRef.current === token) setBotPreview(preview);
        },
      });
      if (abort.signal.aborted || tokenRef.current !== token || stateRef.current?.token !== token || stateRef.current.status !== 'playing') return;
      const live = stateRef.current;
      const liveChess = chessRef.current;
      const move = liveChess.move(uciToMove(res.uci));
      let finalState = commitMoveState(live, liveChess, move);
      let soundMove: Move = move;

      // Resolve a queued premove after the bot has moved.
      if (finalState.status === 'playing' && live.premove) {
        const { from, to } = live.premove;
        const candidates = liveChess.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
        if (candidates.length) {
          try {
            const pm = liveChess.move({ from, to, promotion: candidates.some((m) => m.promotion) ? 'q' : undefined } as any);
            finalState = commitMoveState({ ...finalState, premove: null }, liveChess, pm);
            soundMove = pm;
          } catch {
            finalState = { ...finalState, premove: null };
          }
        } else {
          finalState = { ...finalState, premove: null };
        }
      }

      setBotInfo({ ...res, warnings: res.warnings });
      setBotPreview(null);
      // The bot move is at this 1-based ply. Open its explanation at once so
      // every bot move shows the surface idea and the deeper idea.
      const botPly = live.moves.length + 1;
      const showBotExplanation = () => {
        // If the player is looking at an older move, return to the live board
        // so every bot move shows its explanation.
        if (viewPlyRef.current !== null) setViewPly(null);
        setExplainPly(botPly);
        requestExplanation(botPly);
      };
      if (finalState.status === 'over' && finalState.result) {
        tokenRef.current++;
        const overState = { ...finalState, token: tokenRef.current, premove: null };
        commit(overState);
        setTacticsPly(null);
        showBotExplanation();
        setShowResult(true);
        setBotStage('');
        setThinking(false);
        playGameEndSound(finalState.result.outcome, finalState.result.termination, settings.sound);
      } else {
        commit(finalState);
        setTacticsPly(null);
        showBotExplanation();
        setBotStage('');
        setThinking(false);
        playMoveSound(liveChess, soundMove, settings.sound);
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError' || abort.signal.aborted || tokenRef.current !== token) return;
      if (stateRef.current?.status === 'over') return;
      setEngineError((err as Error).message || 'The bot could not move.');
      setBotPreview(null);
      setBotStage('');
      setThinking(false);
    } finally {
      if (abortRef.current === abort) abortRef.current = null;
      if (tokenRef.current === token) botBusyRef.current = false;
    }
  };

  // Trigger the bot whenever it is its turn and no request is in flight.
  useEffect(() => {
    if (!ready || !configReady || botHold || customBotMove) return;
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing' || cur.turn !== cur.botColor) return;
    if (botBusyRef.current) return;
    void runBotMove(cur.token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.fen, state.status, state.turn, state.token, configReady, ready, botHold, customBotMove]);

  // Clean up on unmount.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      reviewAbortRef.current?.abort();
      tokenRef.current++;
      tacticsRequestRef.current++;
      botBusyRef.current = false;
    };
  }, []);

  /* ----------------------------- display helpers ----------------------------- */
  const replay = useMemo(() => {
    try {
      return replayUcis(state.historyUcis);
    } catch {
      return { positions: [START_FEN], finalFen: state.fen };
    }
  }, [state.historyUcis, state.fen]);

  const totalPlies = state.moves.length;
  const activeViewPly = viewPly !== null ? Math.min(viewPly, totalPlies) : null;
  const displayFen = activeViewPly !== null ? replay.positions[activeViewPly] ?? state.fen : state.fen;
  const displayLastMove =
    activeViewPly !== null
      ? activeViewPly > 0
        ? { from: state.moves[activeViewPly - 1].uci.slice(0, 2), to: state.moves[activeViewPly - 1].uci.slice(2, 4) }
        : null
      : state.lastMove;
  const viewingHistory = activeViewPly !== null && activeViewPly < totalPlies;
  const live = state.status === 'playing' && activeViewPly === null;
  const customBotActive = customBotMove && live && state.turn === state.botColor;
  const movableColor: Color | null = customBotActive ? state.botColor : live && state.turn === state.playerColor ? state.playerColor : null;
  const premoveColor: Color | null = live && state.turn === state.botColor && !customBotMove ? state.playerColor : null;
  const orientation: Color = flipped ? (state.playerColor === 'w' ? 'b' : 'w') : state.playerColor;

  const pairs: { no: number; white?: { san: string; idx: number }; black?: { san: string; idx: number } }[] = [];
  for (let i = 0; i < state.moves.length; i += 2) {
    pairs.push({
      no: Math.floor(i / 2) + 1,
      white: state.moves[i] ? { san: state.moves[i].san, idx: i + 1 } : undefined,
      black: state.moves[i + 1] ? { san: state.moves[i + 1].san, idx: i + 2 } : undefined,
    });
  }

  const moveOpening = useMemo(() => classifyOpening(state.moves.map((m) => m.san)), [state.moves]);
  const canTakeback = state.moves.length > 0;

  const liveAccuracy = useMemo(() => {
    const totals: Record<Color, { sum: number; count: number }> = {
      w: { sum: 0, count: 0 },
      b: { sum: 0, count: 0 },
    };
    for (const [key, exp] of Object.entries(explanations)) {
      const ply = Number(key);
      if (!exp || ply > state.moves.length) continue;
      totals[exp.turn].sum += moveAccuracy(exp.evalBefore, exp.evalAfter);
      totals[exp.turn].count += 1;
    }
    return {
      w: totals.w.count ? totals.w.sum / totals.w.count : null,
      b: totals.b.count ? totals.b.sum / totals.b.count : null,
    };
  }, [explanations, state.moves.length]);
  const botAccuracy = liveAccuracy[state.botColor];
  const playerAccuracy = liveAccuracy[state.playerColor];

  const toggleFullscreen = async () => {
    const el = pageRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        if (document.fullscreenElement) await document.exitFullscreen();
        await el.requestFullscreen();
      }
    } catch {
      /* Fullscreen can be blocked by the browser or an embedded frame. */
    }
  };

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === pageRef.current);
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const jumpToPly = (ply: number) => {
    setShowResult(false);
    setExplainPly(ply);
    requestExplanation(ply);
    setTacticsPly(ply);
    if (ply >= totalPlies) setViewPly(null);
    else setViewPly(ply);
  };

  const returnToLive = () => {
    setViewPly(null);
    setTacticsPly(null);
    const latest = stateRef.current?.moves.length ?? 0;
    setExplainPly(latest > 0 ? latest : null);
    if (latest > 0) requestExplanation(latest);
  };

  /** Turn custom bot move mode on or off. Turning it on cancels a bot search in flight. */
  const toggleCustomBotMove = () => {
    if (stateRef.current?.status !== 'playing') return;
    setCustomBotMove((on) => {
      const next = !on;
      if (next) {
        abortRef.current?.abort();
        abortRef.current = null;
        botBusyRef.current = false;
        setThinking(false);
        setBotStage('');
        setBotPreview(null);
        setEngineError(null);
        setPendingPromotion(null);
        setBotHold(false);
      }
      return next;
    });
  };

  /** Let the bot move after a takeback paused it. */
  const playHeldBotMove = () => {
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing' || cur.turn !== cur.botColor || customBotMove) return;
    setBotHold(false);
    botBusyRef.current = false;
    void runBotMove(cur.token);
  };

  /** Roll back exactly one move (one ply). If the bot is next, it waits so a second click can undo more. */
  const takeback = () => {
    const cur = stateRef.current;
    if (!cur || cur.moves.length === 0) return;
    const kept = cur.moves.slice(0, -1);
    const chess = new Chess();
    try {
      for (const m of kept) chess.move(uciToMove(m.uci));
    } catch {
      return;
    }
    const token = ++tokenRef.current;
    abortRef.current?.abort();
    abortRef.current = null;
    botBusyRef.current = false;
    setThinking(false);
    setBotStage('');
    setBotPreview(null);
    setEngineError(null);
    setPendingPromotion(null);
    setResignOpen(false);
    setShowResult(false);
    setBotInfo(null);
    setCustomBotMove(false);
    setTacticsPly(null);
    setTacticsReport(null);
    setTacticsLoading(false);
    setTacticsError(null);
    tacticsRequestRef.current++;
    setThreatsPly(null);
    reviewAbortRef.current?.abort();
    setReview(null);
    setReviewRunning(false);
    setReviewError(null);
    setReviewProgress({ done: 0, total: 0 });
    // Drop cached checks for moves that were taken back.
    setExplanations((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) <= kept.length)));
    setExplainPending((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) <= kept.length)));
    setExplainErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) <= kept.length)));
    explainCacheRef.current = new Map([...explainCacheRef.current].filter(([key]) => key <= kept.length));
    for (const key of [...explainPendingRef.current]) if (key > kept.length) explainPendingRef.current.delete(key);
    // A game that was already over must not stay in History when it goes on.
    if (cur.status === 'over') removeHistoryGame(activeIdRef.current);
    const last = kept[kept.length - 1];
    chessRef.current = chess;
    const holdBot = chess.turn() === cur.botColor && kept.length > 0 && !chess.isGameOver();
    setBotHold(holdBot);
    commit({
      ...cur,
      token,
      fen: chess.fen(),
      moves: kept,
      historyUcis: kept.map((m) => m.uci),
      lastMove: last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null,
      turn: chess.turn(),
      status: 'playing',
      result: null,
      premove: null,
    });
    setViewPly(null);
    setExplainPly(kept.length > 0 ? kept.length : null);
    if (kept.length > 0) requestExplanation(kept.length);
    playSound('notify', settings.sound);
  };

  const topActive = state.status === 'playing' && state.turn === state.botColor;
  const bottomActive = state.status === 'playing' && state.turn === state.playerColor;

  /* ----------------------------- evaluation bar ----------------------------- */
  useEffect(() => {
    if (!showEval || !ready || !configReady) return;
    const fen = displayFen;
    let terminalCp: number | null = null;
    try {
      const position = new Chess(fen);
      if (position.isCheckmate()) terminalCp = position.turn() === 'b' ? 10000 : -10000;
      else if (position.isGameOver()) terminalCp = 0;
    } catch {
      terminalCp = null;
    }
    if (terminalCp !== null) {
      setEvalInfo({ fen, cp: terminalCp });
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      getStockfish()
        .evaluate(fen, 8)
        .then((res) => {
          if (cancelled) return;
          const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
          setEvalInfo({ fen, cp: evalForWhite(res.cp, turn) });
        })
        .catch(() => {
          /* The previous value stays when Stockfish is unavailable. */
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showEval, displayFen, ready, configReady]);

  /* --------------------------- top move suggestions --------------------------- */
  useEffect(() => {
    if (!legend || !showTopMoves || !ready || !configReady) return;
    const fen = displayFen;
    let terminal = false;
    try {
      const position = new Chess(fen);
      terminal = position.isCheckmate() || position.isGameOver();
    } catch {
      terminal = true;
    }
    if (terminal) {
      setTopMoves(null);
      setTopMovesError(null);
      setTopMovesLoading(false);
      return;
    }
    let cancelled = false;
    const depth = 12;
    setTopMovesLoading(true);
    setTopMovesError(null);
    const timer = window.setTimeout(() => {
      getStockfish()
        .analyze(fen, { depth, multipv: 3 })
        .then((res) => {
          if (cancelled) return;
          const side: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
          setTopMoves({ fen, depth, side, moves: buildTopMoves(fen, res.lines, 3) });
          setTopMovesLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setTopMoves(null);
          setTopMovesError(err instanceof Error ? err.message : 'Stockfish could not analyse this position.');
          setTopMovesLoading(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [legend, showTopMoves, displayFen, ready, configReady]);

  // Clear a hint when the position changes; late engine results are ignored.
  useEffect(() => {
    hintRequestRef.current++;
    setHint(null);
    setHintError(null);
    setHintLoading(false);
  }, [displayFen]);

  const evalForFen = evalInfo && evalInfo.fen === displayFen ? evalInfo.cp : null;
  const evalWhitePct = evalForFen === null ? 50 : evalBarWhitePercent(evalForFen);
  const positionFactors = useMemo(() => buildPositionFactors(displayFen), [displayFen]);
  const evalLabel = evalForFen === null ? '…' : formatEval(evalForFen);
  const whiteOnTop = orientation === 'b';
  const topMovesForFen = topMoves && topMoves.fen === displayFen ? topMoves : null;
  const lastBotDecisionPly = (() => {
    if (!botInfo) return null;
    for (let i = state.moves.length - 1; i >= 0; i--) {
      const move = state.moves[i];
      if (move.color === state.botColor && move.uci === botInfo.uci) return i + 1;
    }
    return null;
  })();
  const botPreviewLive =
    botPreview && live && state.turn === state.botColor && botPreview.fen === state.fen ? botPreview : null;
  const botThinkingNow = live && state.turn === state.botColor && !customBotMove && !botHold && !botPreviewLive;
  const botTopChoices = botPreviewLive
    ? topBotMoves(botPreviewLive.decision, botPreviewLive.uci, 3)
    : botInfo
      ? topBotMoves(botInfo.decision, botInfo.uci, 3)
      : [];
  const botTopUsedBook = botPreviewLive ? botPreviewLive.usedBook : botInfo?.usedBook ?? false;
  const botTopMode = botPreviewLive ? botPreviewLive.mode : botInfo?.mode ?? null;
  const botTopSourceLabel = botTopUsedBook
    ? 'Opening book'
    : botTopMode === 'maia+stockfish+history'
      ? 'Maia-3 + Stockfish + history'
      : botTopMode === 'maia+history'
        ? 'Maia-3 + history (Stockfish unavailable)'
        : 'Stockfish + history (Maia unavailable)';
  const botTopSubtitle = botPreviewLive
    ? `${botName} is choosing now · ${botTopUsedBook ? 'opening book' : botTopSourceLabel}`
    : botInfo
      ? `${botThinkingNow ? `${botName} is choosing its next move · last turn shown` : `Last bot turn${lastBotDecisionPly ? ` · move ${Math.ceil(lastBotDecisionPly / 2)}${lastBotDecisionPly % 2 === 1 ? '.' : '...'}` : ''}`} · ${botTopUsedBook ? 'opening book' : botTopSourceLabel}`
      : botThinkingNow
        ? `${botName} is choosing its move. The top 3 chances will appear here in a moment.`
        : 'Probabilities appear when the bot has a move to choose.';
  const botTopChosen = botPreviewLive
    ? { san: botPreviewLive.san, uci: botPreviewLive.uci, probability: botPreviewLive.decision.chosen.probability }
    : botInfo
      ? { san: botInfo.san, uci: botInfo.uci, probability: botInfo.decision.chosen.probability }
      : null;
  const botTopChosenInList = botTopChosen ? botTopChoices.some((c) => c.uci === botTopChosen.uci) : true;
  const hintForFen = hint && hint.fen === displayFen ? hint : null;
  const canHint = live && state.turn === state.playerColor;

  const clearHint = () => {
    hintRequestRef.current++;
    setHint(null);
    setHintError(null);
    setHintLoading(false);
  };

  const requestHint = async () => {
    if (!canHint || hintLoading || !ready || !configReady) return;
    const fen = displayFen;
    const requestId = ++hintRequestRef.current;
    setHintError(null);
    const cached = topMovesForFen?.moves[0];
    if (cached) {
      const built = buildHint(fen, cached.uci);
      if (built) {
        setHint(built);
        return;
      }
    }
    setHintLoading(true);
    try {
      const res = await getStockfish().analyze(fen, { depth: 12, multipv: 1 });
      if (hintRequestRef.current !== requestId) return;
      const uci = res.lines[0]?.pv[0] ?? res.bestMove;
      const built = buildHint(fen, uci);
      if (!built) throw new Error('Stockfish did not return a legal move.');
      setHint(built);
    } catch (err) {
      if (hintRequestRef.current !== requestId) return;
      setHintError(err instanceof Error ? err.message : 'Stockfish could not find a hint.');
    } finally {
      if (hintRequestRef.current === requestId) setHintLoading(false);
    }
  };

  // The move explanation shown in the balloon, including the last finished
  // text while the next move is still being checked.
  const explanationView = (() => {
    if (explainPly === null || !state.moves[explainPly - 1]) return null;
    const targetMove = state.moves[explainPly - 1];
    const exp = explanations[explainPly];
    const pending = !!explainPending[explainPly];
    const err = explainErrors[explainPly];
    let shownPly = explainPly;
    let shownExp = exp;
    if (!exp && !err) {
      const ready = Object.keys(explanations)
        .map(Number)
        .filter((p) => p !== explainPly && explanations[p] && state.moves[p - 1]);
      const earlier = ready.filter((p) => p < explainPly);
      const fallback = earlier.length ? Math.max(...earlier) : ready.length ? Math.max(...ready) : null;
      if (fallback !== null && explanations[fallback]) {
        shownPly = fallback;
        shownExp = explanations[fallback];
      }
    }
    return { targetPly: explainPly, targetMove, exp, pending, err, shownPly, shownExp, shownMove: state.moves[shownPly - 1] ?? targetMove };
  })();

  // Threats are tied to the move whose position is on the board, so they clear
  // as soon as a new move is played or another move is selected.
  const threatPly = activeViewPly !== null ? activeViewPly : totalPlies;
  const threatsOpen = threatsPly !== null && threatsPly === threatPly;
  const threatMove = threatPly >= 1 ? state.moves[threatPly - 1] ?? null : null;
  const threatReport: ThreatReport | null = (() => {
    if (!threatsOpen || !threatMove) return null;
    try {
      return buildThreatReport(replay.positions[threatPly - 1] ?? START_FEN, threatMove.uci);
    } catch {
      return null;
    }
  })();
  const threatArrows = threatReport ? threatReport.threats.map((t) => ({ from: t.from, to: t.to, color: t.color })) : [];
  const threatMarkers = threatReport ? threatReport.threats.map((t) => ({ square: t.to, label: '!', color: t.color })) : [];
  const threatSquares = threatReport ? [...new Set(threatReport.threats.map((t) => t.to))] : [];

  // Tactics finder data for the move currently selected in the panel.
  const tacticsMove = tacticsPly !== null && tacticsPly >= 1 ? state.moves[tacticsPly - 1] ?? null : null;
  const tacticsForPly =
    tacticsPly !== null && tacticsReport && tacticsReport.fen === (replay.positions[tacticsPly] ?? '')
      ? tacticsReport
      : null;
  const tacticsArrows = tacticsForPly ? tacticsForPly.arrows : [];
  const currentMovePly = activeViewPly ?? totalPlies;

  // Quality icon for the reviewed move, over the top-right corner of the moved piece.
  const activeReviewBadge = (() => {
    if (!review || currentMovePly < 1) return null;
    const item = review.groups.flatMap((group) => group.items).find((entry) => entry.ply === currentMovePly);
    if (!item) return null;
    const marker = qualityMarkerFor(item.cls);
    const move = state.moves[currentMovePly - 1];
    if (!marker || !move) return null;
    return { square: move.uci.slice(2, 4), cls: item.cls, label: marker.label, color: marker.color };
  })();
  // Quality icon for the move on the board while playing: book, great, blunder, and so on.
  const liveMoveBadge = (() => {
    if (!explanationView?.shownExp) return null;
    const { shownPly, shownExp } = explanationView;
    if (shownPly < 1 || shownPly > totalPlies) return null;
    const move = state.moves[shownPly - 1];
    if (!move) return null;
    let cls: ReviewMarkerClass = shownExp.cls;
    if (shownExp.cpl <= 50 && isKnownOpeningPosition(replay.positions[shownPly] ?? '')) {
      cls = 'book';
    } else if (shownExp.cls === 'best') {
      const swing = shownExp.evalAfter - shownExp.evalBefore;
      if (swing >= 120 || (shownExp.evalBefore <= 50 && shownExp.evalAfter >= 150)) cls = 'great';
    }
    const marker = qualityMarkerFor(cls);
    if (!marker) return null;
    return { square: move.uci.slice(2, 4), cls, label: marker.label, color: marker.color };
  })();
  const activeQualityBadge = activeReviewBadge ?? liveMoveBadge;
  const reviewMarkers: BoardMarker[] = activeQualityBadge
    ? [
        {
          square: activeQualityBadge.square,
          label: activeQualityBadge.label,
          color: activeQualityBadge.color,
          tone: activeQualityBadge.cls,
        },
      ]
    : [];
  const reviewDimmedSquares = activeQualityBadge ? [activeQualityBadge.square] : [];

  const clearPremove = () => {
    const cur = stateRef.current;
    if (cur) commit({ ...cur, premove: null });
  };

  // For the result modal's material count.
  const result = state.result;

  return (
    <div className="page page-play" ref={pageRef}>
      <div className="page-header">
        <div>
          <div className="eyebrow">Play</div>
          <h1 className="page-title">{pageTitle}</h1>
          <p className="page-subtitle">
            {legend
              ? `A stylised legend bot: it opens with ${legend.name}'s signature lines, then plays with Maia-3 human move predictions and a Stockfish quality check at the bot strength of about ${legend.strength} Elo.`
              : `${customBlendName ? `${customBlendName}: ` : ''}${blend.style.summary} Every bot move combines Maia-3 human move predictions at the blended Elo, the players' learned history, and a Stockfish quality check for the chosen difficulty.`}
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="green"><Cpu size={13} /> Stockfish 19 · local</Badge>
          <Badge tone="green"><Sparkles size={13} /> Maia-3 5M · local</Badge>
        </div>
      </div>

      {!ready || !configReady ? (
        <Card><div className="play-loading"><LoaderCircle className="spin" size={22} /> Loading local data and engines…</div></Card>
      ) : (
        <div className="play-layout">
          <div className="play-main">
            <div className="play-stage-group">
            <div className="play-board-card">
              <div className={`player-bar opponent-bar ${topActive ? 'is-active' : ''}`}>
                <Avatar name={botName} size={42} tone={botAccent} image={botPortrait} />
                <div className="player-bar-info">
                  <div className="player-bar-name">
                    <strong>{botName}</strong>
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
                    <Badge tone="green">{effectiveElo} Elo</Badge>
                    <span className="live-accuracy" title="Live accuracy from the moves played so far, using the same Stockfish formula as the game review">
                      Accuracy {botAccuracy === null ? '—' : `${botAccuracy.toFixed(1)}%`}
                    </span>
                    {legend ? (
                      <span className="player-bar-hint">{legend.signature}</span>
                    ) : blend.style.traits.length > 0 && (
                      <span className="player-bar-hint">{blend.style.traits.slice(0, 3).join(' · ')}</span>
                    )}
                    {topActive && thinking && (
                      <span className="thinking-pill">
                        <span className="thinking-dots"><i /><i /><i /></span> thinking
                      </span>
                    )}
                  </div>
                  <span className="player-bar-sub">
                    {state.botColor === 'w' ? 'White' : 'Black'} · {legend
                      ? `${legend.years} · ${legend.lines.length} signature opening lines · ${opponentBook.positionsCount.toLocaleString()} book positions`
                      : `${activeShares.length + activeLegendShares.length ? `${activeShares.length + activeLegendShares.length} player blend` : 'Maia baseline, no imported history'} · ${blend.book.positionsCount.toLocaleString()} book positions`}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn play-fs-btn"
                  onClick={() => void toggleFullscreen()}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                >
                  {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
              </div>

              <div className="move-balloon-slot">
                <MoveExplanationBalloon
                  explanationView={explanationView}
                  botColor={state.botColor}
                  botName={botName}
                  tacticsOpen={currentMovePly >= 1 && tacticsPly === currentMovePly}
                  onToggleTactics={() => {
                    if (currentMovePly < 1) return;
                    setTacticsPly((current) => (current === currentMovePly ? null : currentMovePly));
                  }}
                  threatsOpen={threatsOpen}
                  threatPly={threatPly}
                  onToggleThreats={() => setThreatsPly((current) => (current === threatPly ? null : threatPly))}
                  threatMove={threatMove}
                  threatReport={threatReport}
                  onClose={() => {
                    setExplainPly(null);
                    setThreatsPly(null);
                  }}
                />
              </div>

              <div className="play-board-holder">
                <div className="play-board-stage">
                  <div className={`play-board-main${showEval ? ' has-eval' : ''}`}>
                    {showEval && (
                      <div className="eval-bar" role="img" aria-label={`Stockfish evaluation ${evalLabel} for White`}>
                        <div className="eval-bar-track" style={{ flexDirection: whiteOnTop ? 'column' : 'column-reverse' }}>
                          <div className="eval-bar-white" style={{ height: `${evalWhitePct}%` }} />
                          <div className="eval-bar-black" style={{ height: `${100 - evalWhitePct}%` }} />
                        </div>
                        <span className="eval-bar-value" title="Stockfish 19 evaluation from White's view, depth 8">{evalLabel}</span>
                      </div>
                    )}
                    <PositionFactors factors={positionFactors.factors} />
                    <div className="play-board-canvas">
                    <Board
                      fen={displayFen}
                      orientation={orientation}
                      lastMove={displayLastMove}
                      movableColor={movableColor}
                      premoveColor={premoveColor}
                      premove={live ? state.premove : null}
                      onMove={handlePlayerMove}
                      onPremove={handlePremove}
                      coordinates={settings.coordinates}
                      animations={settings.animations}
                      interactive={live}
                      hintSquare={canHint ? hintForFen?.from ?? null : null}
                      arrows={[...threatArrows, ...tacticsArrows]}
                      markers={[...threatMarkers, ...reviewMarkers]}
                      threatSquares={threatSquares}
                      dimmedSquares={reviewDimmedSquares}
                      size="play"
                      resetKey={`${state.token}-${activeViewPly === null ? 'live' : activeViewPly}-${clearMarksKey}`}
                    />
                    </div>
                  </div>
                </div>
                {viewingHistory && (
                  <div className="history-banner">
                    <span>Viewing move {activeViewPly} of {totalPlies}. Moves are paused while you review.</span>
                    <Button variant="primary" size="sm" onClick={returnToLive}>
                      Back to live
                    </Button>
                  </div>
                )}
                {state.status === 'over' && activeViewPly === null && result && (
                  <div className="result-banner">
                    <div>
                      <strong>{result.title}</strong>
                      <span>{result.reason}</span>
                    </div>
                    <div className="result-banner-actions">
                      <Button variant="primary" size="sm" onClick={rematch}>
                        <RefreshCw size={14} /> Rematch
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => setShowResult(true)}>
                        Details
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <div className={`player-bar player-bar-bottom ${bottomActive ? 'is-active' : ''}`}>
                <Avatar name="You" size={42} tone="linear-gradient(140deg, #3e6b49, #1a2b20)" />
                <div className="player-bar-info">
                  <div className="player-bar-name">
                    <strong>You</strong>
                    <Badge tone="neutral">{state.playerColor === 'w' ? 'White' : 'Black'}</Badge>
                    <span className="live-accuracy" title="Live accuracy from the moves played so far, using the same Stockfish formula as the game review">
                      Accuracy {playerAccuracy === null ? '—' : `${playerAccuracy.toFixed(1)}%`}
                    </span>
                    {live && state.turn === state.botColor && state.premove && (
                      <Badge tone="amber">Premove queued: {state.premove.from}–{state.premove.to}</Badge>
                    )}
                    {live && state.turn === state.botColor && !state.premove && (
                      <span className="player-bar-hint">Bot to move · you can queue a premove</span>
                    )}
                  </div>
                  <span className="player-bar-sub">
                    {state.moves.length ? `Last move: ${state.moves[state.moves.length - 1].san}` : 'Make a move to start'} · no clock
                  </span>
                </div>
              </div>
            </div>
            </div>

            <div className="play-extras-group">
            <PlayUnderboard
              setFlipped={setFlipped}
              showEval={showEval}
              setShowEval={setShowEval}
              legend={legend}
              showTopMoves={showTopMoves}
              setShowTopMoves={setShowTopMoves}
              hintForFen={hintForFen}
              hintLoading={hintLoading}
              clearHint={clearHint}
              requestHint={requestHint}
              canHint={canHint}
              customBotMove={customBotMove}
              toggleCustomBotMove={toggleCustomBotMove}
              state={state}
              activeViewPly={activeViewPly}
              setClearMarksKey={setClearMarksKey}
              resign={resign}
              botName={botName}
              live={live}
              hintError={hintError}
              setCustomBotMove={setCustomBotMove}
            />

            <PositionFactors factors={positionFactors.factors} className="play-fs-factors" />

            <PlayExtrasCards
              tacticsPly={tacticsPly}
              setTacticsPly={setTacticsPly}
              tacticsMove={tacticsMove}
              tacticsLoading={tacticsLoading}
              tacticsForPly={tacticsForPly}
              tacticsError={tacticsError}
              legend={legend}
              showTopMoves={showTopMoves}
              setShowTopMoves={setShowTopMoves}
              topMovesForFen={topMovesForFen}
              topMovesLoading={topMovesLoading}
              topMovesError={topMovesError}
              botName={botName}
              botTopSubtitle={botTopSubtitle}
              botThinkingNow={botThinkingNow}
              botInfo={botInfo}
              customBotMove={customBotMove}
              state={state}
              botTopChoices={botTopChoices}
              botPreviewLive={botPreviewLive !== null}
              botTopUsedBook={botTopUsedBook}
              botTopChosen={botTopChosen}
              botTopChosenInList={botTopChosenInList}
              botTopMode={botTopMode}
            />

            {thinking && (
              <div className="thinking-bar" role="status">
                <span className="thinking-orb" />
                <div>
                  <strong>{botName} is thinking</strong>
                  <span>{botStage || 'Choosing a human-like move…'}</span>
                </div>
              </div>
            )}
            {engineError && (
              <Notice tone="error" icon={<TriangleAlert size={16} />}>
                <strong>Bot could not move:</strong> {engineError}
                <div className="notice-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEngineError(null);
                      const cur = stateRef.current;
                      if (cur && cur.status === 'playing' && cur.turn === cur.botColor) {
                        botBusyRef.current = false;
                        void runBotMove(cur.token);
                      }
                    }}
                  >
                    <RotateCcw size={14} /> Retry bot move
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => onNavigate('settings')}>
                    Board &amp; engine settings
                  </Button>
                </div>
              </Notice>
            )}
            {botInfo && botInfo.warnings.length > 0 && (
              <Notice tone="warn" icon={<TriangleAlert size={16} />}>
                {botInfo.warnings.join(' ')}
              </Notice>
            )}
            {state.status === 'over' && state.result && (
              <Card className="game-review-card">
                <CardHeader
                  icon={<Lightbulb size={18} />}
                  title="Game review"
                  subtitle="Your opponent looks over the finished game. Click a move in the lists to show it on the board and read its explanation."
                />
                <GameReviewPanel
                  review={review}
                  running={reviewRunning}
                  error={reviewError}
                  progress={reviewProgress}
                  botName={botName}
                  accent={botAccent}
                  image={botPortrait}
                  onSelectPly={(ply) => jumpToPly(ply)}
                />
              </Card>
            )}
            </div>
          </div>

          <PlaySidePanel
            botName={botName}
            botAccent={botAccent}
            botPortrait={botPortrait}
            customBlendName={customBlendName}
            blendMembers={blendMembers}
            setBlendInfoOpen={setBlendInfoOpen}
            legend={legend}
            legendBook={legendBook}
            difficulty={difficulty}
            setDifficulty={setDifficulty}
            effectiveElo={effectiveElo}
            baseElo={baseElo}
            baseUsed={baseUsed}
            baseSummary={baseSummary}
            blend={blend}
            activeShares={activeShares}
            activeLegendShares={activeLegendShares}
            selectedTcCount={selectedTcCount}
            playConfig={playConfig}
            toggleTcInPlay={toggleTcInPlay}
            onNavigate={onNavigate}
            state={state}
            movesOpen={movesOpen}
            setMovesOpen={setMovesOpen}
            moveOpening={moveOpening}
            pairs={pairs}
            activeViewPly={activeViewPly}
            totalPlies={totalPlies}
            jumpToPly={jumpToPly}
            returnToLive={returnToLive}
            takeback={takeback}
            canTakeback={canTakeback}
            botHold={botHold}
            playHeldBotMove={playHeldBotMove}
            customBotMove={customBotMove}
            clearPremove={clearPremove}
            botInfo={botInfo}
            bots={bots}
            legendId={legendId}
            selectedBotId={selectedBotId}
            selectOpponent={selectOpponent}
            sideChoice={sideChoice}
            setSideChoice={setSideChoice}
            startNewGame={startNewGame}
            rematch={rematch}
          />
        </div>
      )}

      <PlayModals
        blendInfoOpen={blendInfoOpen}
        setBlendInfoOpen={setBlendInfoOpen}
        customBlendName={customBlendName}
        botName={botName}
        blendMembers={blendMembers}
        pendingPromotion={pendingPromotion}
        setPendingPromotion={setPendingPromotion}
        choosePromotion={choosePromotion}
        playerColor={state.playerColor}
        movesCount={state.moves.length}
        resignOpen={resignOpen}
        setResignOpen={setResignOpen}
        confirmResign={confirmResign}
        showResult={showResult}
        setShowResult={setShowResult}
        result={result}
        onNewGame={() => { setShowResult(false); startNewGame(sideChoice); }}
        onRematch={() => { setShowResult(false); rematch(); }}
        onResultReviewPly={(ply) => { setShowResult(false); jumpToPly(ply); }}
        difficulty={difficulty}
        effectiveElo={effectiveElo}
        legend={legend}
        baseUsed={baseUsed}
        baseSummary={baseSummary}
        botInfo={botInfo}
        review={review}
        reviewRunning={reviewRunning}
        reviewError={reviewError}
        reviewProgress={reviewProgress}
        botAccent={botAccent}
        botPortrait={botPortrait}
      />
    </div>
  );
}
