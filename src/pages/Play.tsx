import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  Bot,
  Cpu,
  Eraser,
  FlipVertical2,
  Lightbulb,
  LoaderCircle,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_TC_INFLUENCE,
  TIME_CLASSES,
  defaultBlendConfig,
  type BlendConfig,
  type Color,
  type StoredGame,
  type Termination,
  type TimeClass,
} from '../types';
import { useApp } from '../state/AppContext';
import type { NavOptions, PageId } from '../nav';
import { START_FEN, replayUcis, uciToMove } from '../lib/chess';
import { getReckless } from '../lib/engine';
import { SELECTED_BOT_KEY, SELECTED_LEGEND_KEY, loadBuilderConfig } from '../lib/blendStorage';
import {
  blendEntryCount,
  buildBlendData,
  normalizeBlendConfig,
  summarizeBlendElo,
} from '../lib/blend';
import { actualMaiaElo, chooseBotMove, topBotMoves, type BotDecisionPreview } from '../lib/bot';
import { getLegend } from '../data/legends';
import {
  COACH_FEN,
  defaultCoachOpeningForPlayerColor,
  getCoachOpening,
  playerColorForOpening,
  sideName,
} from '../data/coachFen';
import { legendPortrait } from '../lib/legendPortraits';
import { buildLegendBook } from '../lib/legends';
import { buildCoachBook, coachUpdateFor } from '../lib/coachFen';
import { playGameEndSound, playHikaruCastle, playMoveSound, playSound } from '../lib/sounds';
import { pickSpecialAnimation } from '../lib/specialAnimations';
import { useSpecialAnimations } from '../components/SpecialAnimationsControl';
import { analyzeGame, recklessAccuracy, summarizeWeightedElo } from '../lib/analysis';
import { classifyOpening, isKnownOpeningPosition } from '../lib/openings';
import { explainMove, type MoveExplanation } from '../lib/explain';
import { buildGameReview, type GameReview } from '../lib/review';
import { liveQualityClass, qualityMarkerFor } from '../lib/moveQuality';
import { buildHint, buildTopMoves, type TopHint, type TopMove } from '../lib/topMoves';
import { buildThreatReport, type ThreatReport } from '../lib/threats';
import { buildPositionFactors } from '../lib/positionFactors';
import { buildTacticsFinder, type TacticsFinderReport } from '../lib/tacticsFinder';
import { newActiveGameId, type ActiveGame } from '../lib/activeGames';
import { boardMarkersForAnnotations, pruneAnnotations, type AnnotationMap } from '../lib/annotations';
import { NotationMenu } from './analysis-board/NotationMenu';
import type { NotationMenuState } from './analysis-board/types';
import { AccuracyMeter, AccuracyToggle } from '../components/AccuracyMeter';
import { MatchTools } from '../components/MatchTools';
import { Board, type BoardMarker } from '../components/Board';
import { GameReviewPanel } from '../components/GameReviewPanel';
import { Avatar, Badge, Button, Card, CardHeader, Notice } from '../components/ui';

import {
  BOARD_ZOOM_MAX,
  BOARD_ZOOM_MIN,
  BOARD_ZOOM_STEP,
  boardZoomPercent,
  stepBoardZoom,
  type BotInfo,
  type Outcome,
  type PlayState,
  commitMoveState,
  makeInitialState,
  outcomeForSelfResignation,
} from './play/playCore';
import { EvalBar, EvalSymbolsToggle, EvalToggle, PositionFactors, PositionFactorsToggle, useBoardEval } from '../components/BoardEval';
import { MoveExplanationBalloon, type ExplanationTab } from './play/MoveExplanationBalloon';
import { SpecialAnimationsControl } from '../components/SpecialAnimationsControl';
import { PlayUnderboard } from './play/PlayUnderboard';
import { PlayExtrasCards } from './play/PlayExtrasCards';
import { PlaySidePanel } from './play/PlaySidePanel';
import { PlayModals } from './play/PlayModals';
import { NewGameSetup, type NewGameStartInput } from './play/NewGameSetup';
/** The "I'm just gonna castle" clip plays when the player draws more arrows than this. */
const ARROW_VOICE_LIMIT = 5;

export function Play({
  onNavigate,
  initialLegendId,
  initialColor,
  initialGameId,
  initialBotId,
  initialBlend,
  initialSelfPlay,
  initialSetupCategory,
}: {
  onNavigate: (page: PageId, opts?: NavOptions) => void;
  initialLegendId?: string;
  initialColor?: 'w' | 'b' | 'random';
  initialGameId?: string;
  initialBotId?: string;
  initialBlend?: boolean;
  initialSelfPlay?: boolean;
  initialSetupCategory?: 'coach' | 'legend' | 'blend' | 'self';
}) {
  const {
    accounts,
    bots,
    settings,
    updateSettings,
    ready,
    activeGames,
    saveActiveGame,
    removeActiveGame,
    recordHistoryGame,
    removeHistoryGame,
  } = useApp();

  // Plain Play navigation (sidebar New Game, New game buttons) opens setup.
  // Explicit options resume a game or start one directly.
  const hasDirectStart = Boolean(initialGameId || initialLegendId || initialBotId || initialSelfPlay || initialBlend);

  const [config, setConfig] = useState<BlendConfig>(() => defaultBlendConfig());
  const [configReady, setConfigReady] = useState(false);
  const [activeBotName, setActiveBotName] = useState<string | null>(null);
  const [selectedBotId, setSelectedBotId] = useState('');
  const [blendInfoOpen, setBlendInfoOpen] = useState(false);
  const [legendId, setLegendId] = useState<string | null>(null);
  const [coachOpeningId, setCoachOpeningId] = useState('');
  const [selfPlay, setSelfPlay] = useState(false);
  const [setupMode, setSetupMode] = useState(!hasDirectStart);
  const [sideChoice, setSideChoice] = useState<'w' | 'b' | 'random'>('w');
  const [flipped, setFlipped] = useState(false);

  const tokenRef = useRef(1);
  const chessRef = useRef(new Chess());
  const abortRef = useRef<AbortController | null>(null);
  const botBusyRef = useRef(false);
  const stateRef = useRef<PlayState | null>(null);
  const selfPlayRef = useRef(false);
  selfPlayRef.current = selfPlay;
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
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string; custom?: boolean; color?: Color } | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const viewPlyRef = useRef<number | null>(null);
  viewPlyRef.current = viewPly;
  const [showResult, setShowResult] = useState(false);
  const [resultPending, setResultPending] = useState(false);
  const [movesOpen, setMovesOpen] = useState(true);
  const [showEval, setShowEval] = useState(true);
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
  const arrowCountRef = useRef(0);
  const [showTopMoves, setShowTopMoves] = useState(false);
  const [topMoves, setTopMoves] = useState<{ fen: string; depth: number; side: Color; moves: TopMove[] } | null>(null);
  const [topMovesLoading, setTopMovesLoading] = useState(false);
  const [topMovesError, setTopMovesError] = useState<string | null>(null);
  const [hint, setHint] = useState<TopHint | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);
  const hintRequestRef = useRef(0);
  const [tacticsReport, setTacticsReport] = useState<TacticsFinderReport | null>(null);
  const [tacticsLoading, setTacticsLoading] = useState(false);
  const [tacticsError, setTacticsError] = useState<string | null>(null);
  const tacticsRequestRef = useRef(0);
  const [botHold, setBotHold] = useState(false);
  const [customBotMove, setCustomBotMove] = useState(false);
  const [clearMarksKey, setClearMarksKey] = useState(0);
  const [annotations, setAnnotations] = useState<AnnotationMap>({});
  const [annotationsHidden, setAnnotationsHidden] = useState(false);
  const [notationMenu, setNotationMenu] = useState<NotationMenuState | null>(null);
  const [resignOpen, setResignOpen] = useState(false);
  const [tcOverrides, setTcOverrides] = useState<Partial<Record<TimeClass, boolean>>>({});
  const [explainPly, setExplainPly] = useState<number | null>(null);
  const [explanationCollapsed, setExplanationCollapsed] = useState(false);
  const [explanationTab, setExplanationTab] = useState<ExplanationTab>('surface');
  const [boardZoom, setBoardZoom] = useState(1);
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
  const resultDelayRef = useRef(false);
  const resultReadyAtRef = useRef(0);

  const commit = (next: PlayState) => {
    stateRef.current = next;
    setState(next);
    return next;
  };

  /**
   * Open the post-game review dialog at once for a resignation or other
   * non-move ending. A move that ends the game waits until it is graded and
   * any special animation has finished, with a 2 second minimum for checkmate
   * so the board badge is visible.
   */
  const openResultAfterGameEnd = (termination: Termination, afterMove = false) => {
    clearSpecialAnimation();
    const minimumDelay = termination === 'checkmate' ? 2000 : 0;
    resultDelayRef.current = afterMove;
    resultReadyAtRef.current = Date.now() + minimumDelay;
    if (!afterMove && minimumDelay === 0) {
      setResultPending(false);
      setShowResult(true);
      return;
    }
    setShowResult(false);
    setResultPending(true);
  };

  // More than five arrows on the board play the "just gonna castle" voice clip once.
  const handleUserArrowCount = useCallback(
    (count: number) => {
      const previous = arrowCountRef.current;
      arrowCountRef.current = count;
      if (previous <= ARROW_VOICE_LIMIT && count > ARROW_VOICE_LIMIT) playHikaruCastle(settings.sound);
    },
    [settings.sound],
  );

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
    setActiveBotName(saved.activeBotName);
    setSelectedBotId(saved.selectedBotId);
    const savedSelfPlay = saved.selfPlay === true;
    selfPlayRef.current = savedSelfPlay;
    setSelfPlay(savedSelfPlay);
    const savedLegend = getLegend(saved.legendId);
    setLegendId(savedLegend ? savedLegend.id : null);
    const savedCoachOpening = getCoachOpening(saved.coachOpeningId);
    setCoachOpeningId(savedCoachOpening ? savedCoachOpening.id : '');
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
    setResultPending(false);
    clearSpecialAnimation();
    setMovesOpen(true);
    setFlipped(false);
    setAnnotations({});
    setAnnotationsHidden(false);
    setNotationMenu(null);
    setResignOpen(false);
    hintRequestRef.current++;
    setHint(null);
    setHintError(null);
    setHintLoading(false);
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

  /** Apply a chosen opponent (legend, saved blend or current builder blend). */
  const applyOpponent = (
    choice:
      | { kind: 'legend'; legendId: string; coachOpeningId?: string }
      | { kind: 'blend'; botId?: string },
  ): boolean => {
    setTcOverrides({});
    if (choice.kind === 'legend') {
      const chosen = getLegend(choice.legendId);
      if (!chosen) return false;
      setLegendId(chosen.id);
      if (chosen.isCoach) {
        const opening = getCoachOpening(choice.coachOpeningId) ?? getCoachOpening(coachOpeningId) ?? defaultCoachOpeningForPlayerColor('w');
        setCoachOpeningId(opening.id);
      } else {
        setCoachOpeningId('');
      }
      setActiveBotName(null);
      setSelectedBotId('');
      setConfig(loadBuilderConfig(accounts));
      try {
        localStorage.setItem(SELECTED_LEGEND_KEY, chosen.id);
        localStorage.removeItem(SELECTED_BOT_KEY);
      } catch {
        /* ignore storage errors */
      }
      return true;
    }
    setLegendId(null);
    try {
      localStorage.removeItem(SELECTED_LEGEND_KEY);
    } catch {
      /* ignore storage errors */
    }
    if (choice.botId) {
      const bot = bots.find((item) => item.id === choice.botId);
      if (!bot) return false;
      const cleaned = normalizeBlendConfig(accounts, bot.config);
      if (!blendEntryCount(cleaned)) return false;
      setConfig(cleaned);
      setActiveBotName(bot.name);
      setSelectedBotId(bot.id);
      try {
        localStorage.setItem(SELECTED_BOT_KEY, bot.id);
      } catch {
        /* ignore storage errors */
      }
      return true;
    }
    // Current builder blend, including its excluded time controls.
    setSelectedBotId('');
    setActiveBotName(null);
    setConfig(loadBuilderConfig(accounts));
    try {
      localStorage.removeItem(SELECTED_BOT_KEY);
    } catch {
      /* ignore storage errors */
    }
    return true;
  };

  /* ------------------------- bot configuration loading ------------------------ */
  useEffect(() => {
    if (!ready || configReady) return;
    const showSetup = () => {
      selfPlayRef.current = false;
      setSelfPlay(false);
      setSetupMode(true);
      setConfigReady(true);
    };
    if (!hasDirectStart) {
      // New Game shows only the match setup. Do not load or resume an ongoing game here.
      showSetup();
      return;
    }
    if (initialGameId) {
      const saved = activeGames.find((g) => g.id === initialGameId);
      if (saved && !saved.arena && resumeActiveGame(saved)) {
        setConfigReady(true);
        return;
      }
      showSetup();
      return;
    }
    if (initialSelfPlay) {
      const color = initialColor ?? 'w';
      selfPlayRef.current = true;
      setSelfPlay(true);
      setSideChoice(color);
      setConfigReady(true);
      startNewGame(color, true);
      return;
    }
    let applied = false;
    if (initialBlend) {
      setTcOverrides({});
      setLegendId(null);
      setSelectedBotId('');
      setActiveBotName(null);
      try {
        localStorage.removeItem(SELECTED_BOT_KEY);
        localStorage.removeItem(SELECTED_LEGEND_KEY);
      } catch {
        /* ignore storage errors */
      }
      let nextConfig = loadBuilderConfig(accounts);
      if (!blendEntryCount(nextConfig) && accounts.length) nextConfig = defaultBlendConfig(accounts);
      setConfig(nextConfig);
      applied = true;
    } else if (initialLegendId) {
      if (initialLegendId === COACH_FEN.id) {
        const playerColor = initialColor === 'b' ? 'b' : 'w';
        const opening = defaultCoachOpeningForPlayerColor(playerColor);
        applied = applyOpponent({ kind: 'legend', legendId: initialLegendId, coachOpeningId: opening.id });
      } else {
        applied = applyOpponent({ kind: 'legend', legendId: initialLegendId });
      }
    } else if (initialBotId) {
      applied = applyOpponent({ kind: 'blend', botId: initialBotId });
    }
    if (!applied) {
      showSetup();
      return;
    }
    selfPlayRef.current = false;
    setSelfPlay(false);
    const color =
      initialLegendId === COACH_FEN.id
        ? initialColor === 'b'
          ? 'b'
          : 'w'
        : initialColor ?? 'w';
    setSideChoice(color);
    setConfigReady(true);
    startNewGame(color, false);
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
  const coachOpening = legend?.isCoach ? getCoachOpening(coachOpeningId) : null;
  const coachUpdate = useMemo(
    () => (coachOpening ? coachUpdateFor(coachOpening, state.botColor, state.moves.map((move) => move.san)) : null),
    [coachOpening, state.botColor, state.moves],
  );
  const legendBook = useMemo(
    () =>
      legend
        ? legend.isCoach
          ? buildCoachBook(coachOpening, state.botColor)
          : buildLegendBook(legend, state.botColor)
        : null,
    [legend, coachOpening, state.botColor],
  );
  const opponentBook = legendBook ?? blend.book;
  const baseSummary = useMemo(() => summarizeBlendElo(blend), [blend]);
  const baseElo = legend ? legend.strength : baseSummary?.elo ?? null;
  const baseUsed = baseElo ?? 1500;
  const strengthElo = actualMaiaElo(baseUsed);
  const activeShares = blend.accountShares.filter((a) => a.share > 0);
  const activeLegendShares = blend.legendShares.filter((l) => l.share > 0);
  const blendNames = [...activeLegendShares.map((l) => l.name), ...activeShares.map((a) => a.name)];
  const customBlendName = legend || selfPlay ? '' : activeBotName?.trim() || config.name?.trim() || '';
  const botName = selfPlay
    ? 'Yourself'
    : legend
      ? legend.name
      : customBlendName ||
        (blendNames.length === 0
          ? 'Maia baseline'
          : blendNames.length === 1
            ? blendNames[0]
            : `${blendNames[0]} + ${blendNames.length - 1} more`);
  const pageTitle = selfPlay ? 'Play yourself' : legend ? `Face ${legend.name}` : customBlendName ? `Face ${customBlendName}` : 'Face your blend';
  const botPortrait = selfPlay ? undefined : legend ? legendPortrait(legend.id) : legendPortrait(activeLegendShares[0]?.legendId);
  const botAccent = selfPlay ? undefined : legend?.accent ?? activeLegendShares[0]?.accent;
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
    openResultAfterGameEnd(termination);
    playGameEndSound(outcome, termination, settings.sound);
  };

  /* ----------------------------- game lifecycle ------------------------------ */
  const startNewGame = (playerColorInput: 'w' | 'b' | 'random', mode: boolean = selfPlayRef.current) => {
    const token = ++tokenRef.current;
    activeIdRef.current = newActiveGameId();
    activeCreatedRef.current = Date.now();
    abortRef.current?.abort();
    abortRef.current = null;
    botBusyRef.current = false;
    selfPlayRef.current = mode;
    setSelfPlay(mode);
    if (mode) {
      setLegendId(null);
      setSelectedBotId('');
      setActiveBotName(null);
    }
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
    setResultPending(false);
    clearSpecialAnimation();
    setMovesOpen(true);
    setFlipped(false);
    setAnnotations({});
    setAnnotationsHidden(false);
    setNotationMenu(null);
    setResignOpen(false);
    hintRequestRef.current++;
    setHint(null);
    setHintError(null);
    setHintLoading(false);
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
    if (legend?.isCoach && coachOpening) {
      const coachColor = playerColorForOpening(coachOpening);
      setSideChoice(coachColor);
      startNewGame(coachColor);
      return;
    }
    const nextColor: 'w' | 'b' = cur.playerColor === 'w' ? 'b' : 'w';
    setSideChoice(nextColor);
    startNewGame(nextColor);
  };

  /** Start a fresh match from the New Game setup screen. */
  const startFromSetup = (input: NewGameStartInput) => {
    if (input.kind === 'self') {
      setSideChoice(input.color);
      setLegendId(null);
      setSelectedBotId('');
      setActiveBotName(null);
      setConfig(loadBuilderConfig(accounts));
      startNewGame(input.color, true);
      setSetupMode(false);
      return;
    }
    if (input.kind === 'coach') {
      const opening = getCoachOpening(input.openingId);
      if (!opening) return;
      const playerColor = playerColorForOpening(opening);
      setSideChoice(playerColor);
      const applied = applyOpponent({
        kind: 'legend',
        legendId: COACH_FEN.id,
        coachOpeningId: opening.id,
      });
      if (!applied) return;
      startNewGame(playerColor, false);
      setSetupMode(false);
      return;
    }
    setSideChoice(input.color);
    const applied =
      input.kind === 'legend'
        ? applyOpponent({ kind: 'legend', legendId: input.legendId })
        : applyOpponent({ kind: 'blend', botId: input.botId });
    if (!applied) return;
    startNewGame(input.color, false);
    setSetupMode(false);
  };

  const selectOpponent = (value: string) => {
    if (value === `legend:${COACH_FEN.id}`) {
      const playerColor = sideChoice === 'b' ? 'b' : 'w';
      const opening = getCoachOpening(coachOpeningId) && playerColorForOpening(getCoachOpening(coachOpeningId)!) === playerColor
        ? getCoachOpening(coachOpeningId)!
        : defaultCoachOpeningForPlayerColor(playerColor);
      if (!applyOpponent({ kind: 'legend', legendId: COACH_FEN.id, coachOpeningId: opening.id })) return;
      setSideChoice(playerColor);
      startNewGame(playerColor, false);
      return;
    }
    const applied = value.startsWith('legend:')
      ? applyOpponent({ kind: 'legend', legendId: value.slice('legend:'.length) })
      : value.startsWith('bot:')
        ? applyOpponent({ kind: 'blend', botId: value.slice('bot:'.length) })
        : applyOpponent({ kind: 'blend' });
    if (!applied) return;
    startNewGame(sideChoice, false);
  };

  /** Change Coach Fen's opening from the New game card and start a fresh game with it. */
  const changeCoachOpening = (id: string) => {
    const opening = getCoachOpening(id);
    if (!opening) return;
    const playerColor = playerColorForOpening(opening);
    setSideChoice(playerColor);
    if (!applyOpponent({ kind: 'legend', legendId: COACH_FEN.id, coachOpeningId: opening.id })) return;
    startNewGame(playerColor, false);
  };

  const retryCoachOpening = () => {
    if (!coachOpening) return;
    const playerColor = playerColorForOpening(coachOpening);
    setSideChoice(playerColor);
    startNewGame(playerColor, false);
  };

  const resign = () => {
    if (stateRef.current?.status !== 'playing') return;
    setResignOpen(true);
  };

  const confirmResign = () => {
    setResignOpen(false);
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing') return;
    if (selfPlayRef.current) {
      const outcome = outcomeForSelfResignation(cur.turn, cur.playerColor);
      finishWithOutcome(outcome.outcome, outcome.title, outcome.reason, outcome.termination);
      return;
    }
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
      setExplainErrors((p) => ({ ...p, [ply]: 'Could not rebuild the position before this move.' }));
      return;
    }
    const openingName = classifyOpening(cur.moves.slice(0, Math.min(ply, 24)).map((m) => m.san))?.name ?? null;
    const move = cur.moves[ply - 1];
    const self = selfPlayRef.current;
    explainMove({
      fenBefore,
      san: move.san,
      uci: move.uci,
      ply,
      openingName,
      mover: !self && move.color === cur.botColor ? 'bot' : 'player',
      moverName: botName,
      voiceId: legend?.id ?? null,
      evaluate: (fen, depth) => getReckless().evaluate(fen, depth),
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
        setExplainErrors((p) => ({ ...p, [ply]: (err as Error).message || 'Reckless could not evaluate this move.' }));
      });
  };

  // Prepare the explanation for the latest move and for the open balloon.
  useEffect(() => {
    if (state.moves.length > 0) requestExplanation(state.moves.length);
    if (explainPly !== null) requestExplanation(explainPly);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.moves.length, state.token, explainPly]);

  // Find tactics and ideas for the current move when the Tactics tab is open.
  useEffect(() => {
    const targetPly = explanationTab === 'tactics'
      ? viewPly !== null
        ? Math.min(viewPly, state.moves.length)
        : state.moves.length
      : 0;
    if (targetPly < 1) {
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
      fen = replayUcis(state.historyUcis.slice(0, targetPly), START_FEN).finalFen;
    } catch (err) {
      setTacticsError(err instanceof Error ? err.message : 'Could not read this position.');
      setTacticsLoading(false);
      return;
    }
    const movesSan = state.moves.slice(0, targetPly).map((m) => m.san);
    const lastMoveSan = state.moves[targetPly - 1]?.san ?? null;
    const depth = 12;
    getReckless()
      .analyze(fen, { depth, multipv: 3 })
      .then((res) => {
        if (tacticsRequestRef.current !== requestId) return;
        setTacticsReport(buildTacticsFinder({ fen, movesSan, lastMoveSan, depth, analysis: res }));
        setTacticsLoading(false);
      })
      .catch((err: unknown) => {
        if (tacticsRequestRef.current !== requestId) return;
        setTacticsError(err instanceof Error ? err.message : 'Reckless could not analyse tactics.');
        setTacticsLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [explanationTab, viewPly, state.historyUcis, state.moves, state.token, ready, configReady]);

  /* ------------------------------ saved active game -------------------------- */
  // Keep the ongoing game in the Active games list after each move or setting
  // change. A finished game leaves the list.
  useEffect(() => {
    if (!ready || !configReady || setupMode) return;
    const id = activeIdRef.current;
    if (!id) return;
    if (state.status === 'over') {
      removeActiveGame(id);
      return;
    }
    // A game is listed after its first move. The one exception is a bot game
    // where the bot is already to move, so it can still be found and resumed.
    if (selfPlay) {
      if (state.moves.length === 0) return;
    } else if (state.moves.length === 0 && state.turn !== state.botColor) {
      return;
    }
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
      ...(coachOpening ? { coachOpeningId: coachOpening.id } : {}),
      selectedBotId,
      activeBotName,
      config,
      tcOverrides,
      sideChoice,
      botInfo,
      selfPlay,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, botInfo, config, tcOverrides, legendId, coachOpening, selectedBotId, activeBotName, botName, sideChoice, ready, configReady, selfPlay, setupMode]);

  /* ------------------------------ post-game review --------------------------- */
  useEffect(() => {
    if (state.status !== 'over' || !ready || !configReady || selfPlay || setupMode) return;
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
      const res = await getReckless().analyze(fen, { depth: d, multipv: 5 });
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
  }, [state.status, state.token, ready, configReady, selfPlay]);

  /* ------------------------------ finished games ----------------------------- */
  // Keep one compact record for every finished game so History can list it.
  useEffect(() => {
    if (!ready || !configReady || setupMode) return;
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
      playerColor: cur.playerColor,
      result: cur.result.outcome,
      title: cur.result.title,
      reason: cur.result.reason,
      termination: cur.result.termination,
      moves: cur.moves,
      selfPlay,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, state.token, ready, configReady, selfPlay]);

  /* --------------------------- player move handling -------------------------- */
  const handlePlayerMove = (from: string, to: string) => {
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing' || viewPly !== null) return;
    const self = selfPlayRef.current;
    const custom = !self && cur.turn === cur.botColor;
    if (custom && !customBotMove) return;
    if (!self && !custom && cur.turn !== cur.playerColor) return;
    const chess = chessRef.current;
    const candidates = chess.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
    if (!candidates.length) {
      playSound('illegal', settings.sound);
      return;
    }
    if (candidates.some((m) => m.promotion)) {
      setPendingPromotion({ from, to, custom, color: cur.turn });
      return;
    }
    commitLocalMove(from, to, undefined, custom);
  };

  /** Commit a move for the player, or for the bot in custom bot move mode. */
  const commitLocalMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n', custom = false) => {
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing') return;
    const self = selfPlayRef.current;
    if (!self && (custom ? cur.turn !== cur.botColor : cur.turn !== cur.playerColor)) return;
    const chess = chessRef.current;
    if (self && cur.turn !== chess.turn()) return;
    let move: Move;
    try {
      move = chess.move({ from, to, promotion } as any);
    } catch {
      playSound('illegal', settings.sound);
      return;
    }
    const next = commitMoveState(cur, chess, move, self);
    clearSpecialAnimation();
    commit(next);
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
      openResultAfterGameEnd(next.result.termination, true);
      playGameEndSound(next.result.outcome, next.result.termination, settings.sound);
      return;
    }
    // Keep the explanation balloon open after the move too.
    setExplainPly(playedPly);
    requestExplanation(playedPly);
    playMoveSound(chess, move, settings.sound);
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
    if (!cur || cur.status !== 'playing' || cur.turn !== cur.botColor || customBotMove || selfPlayRef.current) return;
    if (from === to) return;
    const move: { from: string; to: string } = { from, to };
    const same = cur.premove?.from === from && cur.premove?.to === to;
    const next = { ...cur, premove: same ? null : move };
    commit(next);
    playSound('notify', settings.sound);
  };

  /* ------------------------------- bot turn --------------------------------- */
  const runBotMove = async (token: number) => {
    if (botBusyRef.current || selfPlayRef.current) return;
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
      clearSpecialAnimation();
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
        showBotExplanation();
        openResultAfterGameEnd(finalState.result.termination, true);
        setBotStage('');
        setThinking(false);
        playGameEndSound(finalState.result.outcome, finalState.result.termination, settings.sound);
      } else {
        commit(finalState);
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
    if (selfPlay || !ready || !configReady || botHold || customBotMove) return;
    const cur = stateRef.current;
    if (!cur || cur.status !== 'playing' || cur.turn !== cur.botColor) return;
    if (botBusyRef.current) return;
    void runBotMove(cur.token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.fen, state.status, state.turn, state.token, configReady, ready, botHold, customBotMove, selfPlay]);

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

  // Close the annotation menu on an outside press, Escape, or a window resize.
  useEffect(() => {
    if (!notationMenu) return;
    const close = () => setNotationMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotationMenu(null);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [notationMenu]);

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
  const evalView = useBoardEval(displayFen, showEval && ready && configReady && !setupMode);
  const displayLastMove =
    activeViewPly !== null
      ? activeViewPly > 0
        ? { from: state.moves[activeViewPly - 1].uci.slice(0, 2), to: state.moves[activeViewPly - 1].uci.slice(2, 4) }
        : null
      : state.lastMove;
  const viewingHistory = activeViewPly !== null && activeViewPly < totalPlies;
  const live = state.status === 'playing' && activeViewPly === null;
  const customBotActive = !selfPlay && customBotMove && live && state.turn === state.botColor;
  const movableColor: Color | null = live
    ? selfPlay
      ? state.turn
      : customBotActive
        ? state.botColor
        : state.turn === state.playerColor
          ? state.playerColor
          : null
    : null;
  const premoveColor: Color | null = !selfPlay && live && state.turn === state.botColor && !customBotMove ? state.playerColor : null;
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
      totals[exp.turn].sum += recklessAccuracy(exp.evalBefore, exp.evalAfter, exp.isBest);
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

  const openNotationMenu = (e: MouseEvent, ply: number, label: string) => {
    e.preventDefault();
    const menuWidth = 232;
    const menuHeight = 390;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    setNotationMenu({ x, y, ply, label });
  };

  const jumpToPly = (ply: number) => {
    clearSpecialAnimation();
    setShowResult(false);
    setResultPending(false);
    setExplainPly(ply);
    requestExplanation(ply);
    if (ply >= totalPlies) setViewPly(null);
    else setViewPly(ply);
  };

  const returnToLive = () => {
    setViewPly(null);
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
    // The kept move already has its grade; do not replay its animation.
    specialPlyRef.current = `${token}:${kept.length}`;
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
    setResultPending(false);
    clearSpecialAnimation();
    setBotInfo(null);
    setCustomBotMove(false);
    setTacticsReport(null);
    setTacticsLoading(false);
    setTacticsError(null);
    tacticsRequestRef.current++;
    reviewAbortRef.current?.abort();
    setReview(null);
    setReviewRunning(false);
    setReviewError(null);
    setReviewProgress({ done: 0, total: 0 });
    // Drop cached checks for moves that were taken back.
    setAnnotations((prev) => pruneAnnotations(prev, kept.length));
    setNotationMenu(null);
    setExplanations((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) <= kept.length)));
    setExplainPending((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) <= kept.length)));
    setExplainErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => Number(key) <= kept.length)));
    explainCacheRef.current = new Map([...explainCacheRef.current].filter(([key]) => key <= kept.length));
    for (const key of [...explainPendingRef.current]) if (key > kept.length) explainPendingRef.current.delete(key);
    // A game that was already over must not stay in History when it goes on.
    if (cur.status === 'over') removeHistoryGame(activeIdRef.current);
    const last = kept[kept.length - 1];
    chessRef.current = chess;
    const holdBot = !selfPlayRef.current && chess.turn() === cur.botColor && kept.length > 0 && !chess.isGameOver();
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
      getReckless()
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
          setTopMovesError(err instanceof Error ? err.message : 'Reckless could not analyse this position.');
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

  const positionFactors = useMemo(() => buildPositionFactors(displayFen), [displayFen]);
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
  const botThinkingNow = !selfPlay && live && state.turn === state.botColor && !customBotMove && !botHold && !botPreviewLive;
  const botTopChoices = botPreviewLive
    ? topBotMoves(botPreviewLive.decision, botPreviewLive.uci, 3)
    : botInfo
      ? topBotMoves(botInfo.decision, botInfo.uci, 3)
      : [];
  const botTopUsedBook = botPreviewLive ? botPreviewLive.usedBook : botInfo?.usedBook ?? false;
  const botTopMode = botPreviewLive ? botPreviewLive.mode : botInfo?.mode ?? null;
  const botTopSourceLabel = botTopUsedBook
    ? 'Opening book'
    : botTopMode === 'maia+reckless+history'
      ? 'Maia-3 + Reckless + history'
      : botTopMode === 'maia+history'
        ? 'Maia-3 + history (Reckless unavailable)'
        : 'Reckless + history (Maia unavailable)';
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
  const canHint = live && (selfPlay || state.turn === state.playerColor);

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
      const res = await getReckless().analyze(fen, { depth: 12, multipv: 1 });
      if (hintRequestRef.current !== requestId) return;
      const uci = res.lines[0]?.pv[0] ?? res.bestMove;
      const built = buildHint(fen, uci);
      if (!built) throw new Error('Reckless did not return a legal move.');
      setHint(built);
    } catch (err) {
      if (hintRequestRef.current !== requestId) return;
      setHintError(err instanceof Error ? err.message : 'Reckless could not find a hint.');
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

  // Threats follow the move whose position is on the board.
  const currentMovePly = activeViewPly ?? totalPlies;
  const annotationMarkers = boardMarkersForAnnotations(annotations, state.historyUcis, currentMovePly, annotationsHidden);
  const threatPly = currentMovePly;
  const threatsOpen = explanationTab === 'threats' && threatPly >= 1;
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

  // Tactics data for the move currently shown in the explanation panel.
  const tacticsOpen = explanationTab === 'tactics' && currentMovePly >= 1;
  const tacticsMove = tacticsOpen ? state.moves[currentMovePly - 1] ?? null : null;
  const tacticsForPly =
    tacticsOpen && tacticsReport && tacticsReport.fen === (replay.positions[currentMovePly] ?? '')
      ? tacticsReport
      : null;
  const tacticsArrows = tacticsForPly ? tacticsForPly.arrows : [];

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
    const cls = liveQualityClass({
      cls: shownExp.cls,
      cpl: shownExp.cpl,
      evalBefore: shownExp.evalBefore,
      evalAfter: shownExp.evalAfter,
      knownOpening: isKnownOpeningPosition(replay.positions[shownPly] ?? ''),
    });
    const marker = qualityMarkerFor(cls);
    if (!marker) return null;
    return { square: move.uci.slice(2, 4), cls, label: marker.label, color: marker.color };
  })();
  const activeQualityBadge = settings.evalSymbols ? activeReviewBadge ?? liveMoveBadge : null;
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

  // Trigger the 3D special moment when the latest live move is graded.
  // A game-ending move still gets its moment while the result dialog waits.
  const latestGradedPly =
    activeViewPly === null && totalPlies > 0 && explanations[totalPlies] ? totalPlies : null;
  useEffect(() => {
    if (latestGradedPly === null) return;
    const key = `${state.token}:${latestGradedPly}`;
    if (specialPlyRef.current === key) return;
    specialPlyRef.current = key;
    cancelPreview();
    if (!specialAnimations) return;
    const exp = explanations[latestGradedPly];
    const move = state.moves[latestGradedPly - 1];
    const fenBefore = replay.positions[latestGradedPly - 1];
    if (!exp || !move || !fenBefore) return;
    const cls = liveQualityClass({
      cls: exp.cls,
      cpl: exp.cpl,
      evalBefore: exp.evalBefore,
      evalAfter: exp.evalAfter,
      knownOpening: isKnownOpeningPosition(replay.positions[latestGradedPly] ?? ''),
    });
    const next = pickSpecialAnimation({
      cls,
      fenBefore,
      uci: move.uci,
      evalBefore: exp.evalBefore,
      evalAfter: exp.evalAfter,
      cpl: exp.cpl,
      bestSan: exp.bestSan,
    });
    if (!next) return;
    triggerSpecialAnimation(next);
  }, [specialAnimations, latestGradedPly, state.token, state.moves, explanations, replay.positions, triggerSpecialAnimation, cancelPreview]);

  // Hold the result dialog while a game-ending move is graded and any special
  // animation plays, so the dialog never covers that moment.
  useEffect(() => {
    if (!resultPending || state.status !== 'over') return;
    const finalPly = state.moves.length;
    if (resultDelayRef.current) {
      const graded = finalPly > 0 && (!!explanations[finalPly] || !!explainErrors[finalPly]);
      if (!graded || specialAnimation) return;
    }
    const open = () => {
      setResultPending(false);
      if (stateRef.current?.status === 'over') setShowResult(true);
    };
    const wait = resultReadyAtRef.current - Date.now();
    if (wait <= 0) {
      open();
      return;
    }
    const timer = window.setTimeout(open, wait);
    return () => window.clearTimeout(timer);
    // specialAnimation is a dependency so the effect runs again when it ends.
  }, [resultPending, state.status, state.moves.length, explanations, explainErrors, specialAnimation]);

  const clearPremove = () => {
    const cur = stateRef.current;
    if (cur) commit({ ...cur, premove: null });
  };

  // For the result modal's material count.
  const result = state.result;
  const playExtrasProps = {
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
    botPreviewLive: botPreviewLive !== null,
    botTopUsedBook,
    botTopChosen,
    botTopChosenInList,
    botTopMode,
    selfPlay,
  };

  if (setupMode) {
    return (
      <NewGameSetup
        accounts={accounts}
        bots={bots}
        initialCategory={initialSetupCategory}
        onStart={startFromSetup}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div className="page page-play" ref={pageRef}>
      <div className="page-header">
        <div>
          <div className="eyebrow">New Game</div>
          <h1 className="page-title">{pageTitle}</h1>
          <p className="page-subtitle">
            {selfPlay
              ? 'Two-player local game. You control both White and Black on this device.'
              : legend?.isCoach && coachOpening
                ? `Coach Fen plays ${coachOpening.name} against you (${sideName(coachOpening.side)}) and explains the plan move by move. The opening follows a curated book, then normal Maia and Reckless play takes over.`
                : legend
                ? `A stylised legend bot: it opens with ${legend.name}'s signature lines, then plays with Maia-3 human move predictions and a Reckless quality check at the bot strength of about ${legend.strength} Elo.`
                : `${customBlendName ? `${customBlendName}: ` : ''}${blend.style.summary} Every bot move combines Maia-3 human move predictions at the blended Elo, the players' learned history, and a Reckless quality check at a fixed quality bar.`}
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="green"><Cpu size={13} /> Reckless · local</Badge>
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
                <Avatar
                  name={selfPlay ? 'You' : botName}
                  size={42}
                  tone={selfPlay ? 'linear-gradient(140deg, #56647c, #1a2230)' : botAccent}
                  image={botPortrait}
                />
                <div className="player-bar-info">
                  <div className="player-bar-name">
                    <strong>{selfPlay ? 'You' : botName}</strong>
                    {selfPlay ? (
                      <Badge tone="neutral">{state.botColor === 'w' ? 'White' : 'Black'}</Badge>
                    ) : (
                      <>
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
                        <Badge tone="green">{strengthElo} Elo</Badge>
                      </>
                    )}
                    {selfPlay ? (
                      <span className="player-bar-hint">Both sides are yours</span>
                    ) : legend ? (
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
                    {state.botColor === 'w' ? 'White' : 'Black'} ·{' '}
                    {selfPlay
                      ? 'You control both sides'
                      : legend?.isCoach && coachOpening
                        ? `${coachOpening.name} · Coach Fen plays ${sideName(coachOpening.side)} · ${opponentBook.positionsCount.toLocaleString()} book positions`
                        : legend
                        ? `${legend.years} · ${legend.lines.length} signature opening lines · ${opponentBook.positionsCount.toLocaleString()} book positions`
                        : `${activeShares.length + activeLegendShares.length ? `${activeShares.length + activeLegendShares.length} player blend` : 'Maia baseline, no imported history'} · ${blend.book.positionsCount.toLocaleString()} book positions`}
                  </span>
                </div>
                {settings.accuracyMeters && <AccuracyMeter accuracy={botAccuracy} />}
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

              <div className="play-board-holder">
                <div className="play-board-stage">
                  <div className={`play-board-main${showEval ? ' has-eval' : ''}${settings.positionFactors ? ' has-factors' : ''}`}>
                    {showEval && (
                      <EvalBar label={evalView.label} pct={evalView.pct} whiteOnTop={whiteOnTop} title="Reckless evaluation from White's view, depth 8" />
                    )}
                    {settings.positionFactors && <PositionFactors factors={positionFactors.factors} />}
                    <div className={`play-board-canvas${boardZoom > 1 ? ' is-zoomed' : ''}`}>
                      <div className="play-board-zoom" style={{ width: `${boardZoomPercent(boardZoom)}%` }}>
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
                          markers={[...threatMarkers, ...reviewMarkers, ...annotationMarkers]}
                          threatSquares={threatSquares}
                          dimmedSquares={reviewDimmedSquares}
                          size="play"
                          specialAnimation={specialAnimation}
                          onUserArrowsChange={handleUserArrowCount}
                          resetKey={`${state.token}-${activeViewPly === null ? 'live' : activeViewPly}-${clearMarksKey}`}
                        />
                      </div>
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
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setResultPending(false);
                          setShowResult(true);
                        }}
                      >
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
                    {!selfPlay && live && state.turn === state.botColor && state.premove && (
                      <Badge tone="amber">Premove queued: {state.premove.from}–{state.premove.to}</Badge>
                    )}
                    {!selfPlay && live && state.turn === state.botColor && !state.premove && (
                      <span className="player-bar-hint">Bot to move · you can queue a premove</span>
                    )}
                    {selfPlay && live && <span className="player-bar-hint">Both sides are yours</span>}
                  </div>
                  <span className="player-bar-sub">
                    {state.moves.length
                      ? `Last move: ${state.moves[state.moves.length - 1].san}`
                      : selfPlay
                        ? 'Make a move for White to start'
                        : 'Make a move to start'} · no clock
                  </span>
                </div>
                {settings.accuracyMeters && <AccuracyMeter accuracy={playerAccuracy} />}
              </div>
            </div>
            </div>

            <div className="play-extras-group">
            <PlayUnderboard
              hintForFen={hintForFen}
              hintLoading={hintLoading}
              canHint={canHint}
              customBotMove={customBotMove}
              selfPlay={selfPlay}
              state={state}
              resign={resign}
              botName={botName}
              live={live}
              hintError={hintError}
              setCustomBotMove={setCustomBotMove}
              canShowTopMoves={!!legend}
              showTopMoves={showTopMoves}
              onToggleTopMoves={() => setShowTopMoves((value) => !value)}
            />

            {settings.positionFactors && <PositionFactors factors={positionFactors.factors} className="play-fs-factors" />}

            <PlayExtrasCards {...playExtrasProps} part="topMoves" />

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
            {!selfPlay && state.status === 'over' && state.result && (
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

          <div className="play-side-column">
          <PlaySidePanel
            moveExplanation={
              <div className={`move-balloon-slot${explanationCollapsed ? ' is-collapsed' : ''}`}>
                <MoveExplanationBalloon
                  explanationView={explanationView}
                  selfPlay={selfPlay}
                  botColor={state.botColor}
                  botName={botName}
                  botPortrait={botPortrait}
                  botAccent={botAccent}
                  activeTab={explanationTab}
                  onTabChange={setExplanationTab}
                  tacticsPly={currentMovePly >= 1 ? currentMovePly : null}
                  tacticsMove={tacticsMove}
                  tacticsLoading={tacticsLoading}
                  tacticsReport={tacticsForPly}
                  tacticsError={tacticsError}
                  threatPly={threatPly}
                  threatMove={threatMove}
                  threatReport={threatReport}
                  collapsed={explanationCollapsed}
                  onToggleCollapsed={() => setExplanationCollapsed((value) => !value)}
                  onClose={() => {
                    setExplainPly(null);
                  }}
                />
              </div>
            }
            botTop={<PlayExtrasCards {...playExtrasProps} part="botTop" />}
            tools={
              <MatchTools subtitle="Board and match options. Hide this list to focus on the game.">
                <div className="match-tools-grid">
                  <Button variant="ghost" size="sm" onClick={() => setFlipped((f) => !f)}>
                    <FlipVertical2 size={15} /> Flip board
                  </Button>
                  <div className="board-zoom" role="group" aria-label="Board zoom">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setBoardZoom((value) => stepBoardZoom(value, -BOARD_ZOOM_STEP))}
                      disabled={boardZoom <= BOARD_ZOOM_MIN}
                      aria-label="Zoom out"
                      title="Zoom out"
                    >
                      <ZoomOut size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="board-zoom-value"
                      onClick={() => setBoardZoom(1)}
                      aria-label={`Board zoom ${boardZoomPercent(boardZoom)} percent. Reset to 100 percent.`}
                      title="Reset board zoom to 100%"
                    >
                      {boardZoomPercent(boardZoom)}%
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setBoardZoom((value) => stepBoardZoom(value, BOARD_ZOOM_STEP))}
                      disabled={boardZoom >= BOARD_ZOOM_MAX}
                      aria-label="Zoom in"
                      title="Zoom in"
                    >
                      <ZoomIn size={15} aria-hidden="true" />
                    </button>
                  </div>
                  <EvalToggle showEval={showEval} onToggle={() => setShowEval((v) => !v)} />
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
                <div className="match-tools-grid">
                  <Button
                    variant={hintForFen ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={!!hintForFen}
                    aria-busy={hintLoading}
                    onClick={() => {
                      if (hintForFen) clearHint();
                      else void requestHint();
                    }}
                    disabled={!canHint && !hintForFen}
                    title={canHint ? 'Highlight the piece for Reckless’s top move' : 'Hint is available on your turn'}
                  >
                    {hintLoading ? <LoaderCircle size={15} className="spin" /> : <Lightbulb size={15} />}{' '}
                    {hintLoading ? 'Finding hint…' : 'Hint'}
                  </Button>
                  {!selfPlay && (
                    <Button
                      variant={customBotMove ? 'secondary' : 'ghost'}
                      size="sm"
                      aria-pressed={customBotMove}
                      onClick={toggleCustomBotMove}
                      disabled={state.status !== 'playing' || activeViewPly !== null}
                      title="Make the bot's next move yourself"
                    >
                      <Bot size={15} /> Custom bot move
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setClearMarksKey((k) => k + 1)}
                    title="Remove your arrows and highlights"
                  >
                    <Eraser size={15} /> Clear marks
                  </Button>
                </div>
                <span className="match-tools-subhead">Move explanation</span>
                <p className="match-tools-note">
                  Use the Surface, Deeper, Tactics and Threats tabs in the Move explanation card.
                </p>
              </MatchTools>
            }
            selfPlay={selfPlay}
            botName={botName}
            botAccent={botAccent}
            botPortrait={botPortrait}
            customBlendName={customBlendName}
            blendMembers={blendMembers}
            setBlendInfoOpen={setBlendInfoOpen}
            legend={legend}
            legendBook={legendBook}
            coachOpening={coachOpening}
            coachUpdate={coachUpdate}
            coachOpeningId={coachOpeningId}
            onChangeCoachOpening={changeCoachOpening}
            onRetryCoach={retryCoachOpening}
            strengthElo={strengthElo}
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
            annotations={annotations}
            annotationsHidden={annotationsHidden}
            onOpenNotationMenu={openNotationMenu}
          />
          </div>
        </div>
      )}

      <PlayModals
        selfPlay={selfPlay}
        blendInfoOpen={blendInfoOpen}
        setBlendInfoOpen={setBlendInfoOpen}
        customBlendName={customBlendName}
        botName={botName}
        blendMembers={blendMembers}
        pendingPromotion={pendingPromotion}
        setPendingPromotion={setPendingPromotion}
        choosePromotion={choosePromotion}
        playerColor={state.playerColor}
        turn={state.turn}
        movesCount={state.moves.length}
        resignOpen={resignOpen}
        setResignOpen={setResignOpen}
        confirmResign={confirmResign}
        showResult={showResult}
        setShowResult={setShowResult}
        result={result}
        onNewGame={() => { setShowResult(false); onNavigate('play'); }}
        onRematch={() => { setShowResult(false); rematch(); }}
        onResultReviewPly={(ply) => { setShowResult(false); jumpToPly(ply); }}
        strengthElo={strengthElo}
        legend={legend}
        baseSummary={baseSummary}
        botInfo={botInfo}
        review={review}
        reviewRunning={reviewRunning}
        reviewError={reviewError}
        reviewProgress={reviewProgress}
        botAccent={botAccent}
        botPortrait={botPortrait}
      />
      {notationMenu && (
        <NotationMenu
          menu={notationMenu}
          annotations={annotations}
          annotationsHidden={annotationsHidden}
          setAnnotations={setAnnotations}
          setAnnotationsHidden={setAnnotationsHidden}
          onClose={() => setNotationMenu(null)}
        />
      )}
    </div>
  );
}
