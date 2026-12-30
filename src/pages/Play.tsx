import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  ArrowUpRight,
  BarChart3,
  Bot,
  Brain,
  Check,
  ChevronRight,
  Clock,
  Cpu,
  Crown,
  Crosshair,
  Eraser,
  FlipVertical2,
  Flag,
  Highlighter,
  Info,
  Lightbulb,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Play as PlayIcon,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Target,
  TriangleAlert,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import {
  DEFAULT_TC_INFLUENCE,
  DIFFICULTIES,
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
import {
  START_FEN,
  describeGameOver,
  formatDate,
  formatEval,
  moveToUci,
  replayUcis,
  uciToMove,
} from '../lib/chess';
import { getStockfish } from '../lib/engine';
import { SELECTED_BOT_KEY, SELECTED_LEGEND_KEY, loadBuilderConfig } from '../lib/blendStorage';
import {
  blendEntryCount,
  buildBlendData,
  normalizeBlendConfig,
  summarizeBlendElo,
} from '../lib/blend';
import {
  DIFFICULTY_INFO,
  chooseBotMove,
  effectiveMaiaElo,
  formatDifficulty,
  isDifficulty,
  topBotMoves,
  type BotDecisionPreview,
  type BotMoveResult,
} from '../lib/bot';
import { LEGENDS, getLegend } from '../data/legends';
import { legendPortrait } from '../lib/legendPortraits';
import { buildLegendBook } from '../lib/legends';
import { playCheckmate, playSound } from '../lib/sounds';
import { GAME_PHASES, PHASE_LABEL, analyzeGame, evalBarWhitePercent, evalForWhite, moveAccuracy, summarizeWeightedElo } from '../lib/analysis';
import { classifyOpening } from '../lib/openings';
import { CHESS_PRINCIPLE_LABEL, MOVE_CLASS_LABEL, explainMove, moveLabel, type MoveExplanation } from '../lib/explain';
import { buildGameReview, type GameReview } from '../lib/review';
import { qualityMarkerFor } from '../lib/moveQuality';
import { buildHint, buildTopMoves, type TopHint, type TopMove } from '../lib/topMoves';
import { buildThreatReport, type ThreatReport } from '../lib/threats';
import { buildPositionFactors, type PositionFactor } from '../lib/positionFactors';
import { buildTacticsFinder, type TacticsFinderReport } from '../lib/tacticsFinder';
import { newActiveGameId, type ActiveGame } from '../lib/activeGames';
import { Board, type AnnotationTool, type BoardMarker } from '../components/Board';
import { GameReviewPanel } from '../components/GameReviewPanel';
import { LegendOpenings } from '../components/LegendOpenings';
import { PieceIcon } from '../components/Pieces';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Modal,
  Notice,
} from '../components/ui';

const TC_LABEL: Record<TimeClass, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Correspondence',
  other: 'Other',
};

type Outcome = 'win' | 'loss' | 'draw';

/** Position factor list shown beside the eval bar, or in the right column in fullscreen. */
function PositionFactors({ factors, className }: { factors: PositionFactor[]; className?: string }) {
  return (
    <div className={className ? `position-factors ${className}` : 'position-factors'} aria-label="Position factors">
      <span className="position-factors-title">Position factors</span>
      {factors.map((factor, index) => (
        <div
          className="position-factor"
          key={factor.key}
          title={`${factor.label}: White ${factor.whiteScore}, Black ${factor.blackScore}`}
        >
          <span className="position-factor-label">
            <i>{index + 1}</i>
            {factor.label}
          </span>
          <span className={`position-factor-verdict is-${factor.verdict}`}>
            {factor.verdict === 'white' ? 'White' : factor.verdict === 'black' ? 'Black' : 'Equal'}
          </span>
        </div>
      ))}
    </div>
  );
}

interface PlayMove {
  san: string;
  uci: string;
  color: Color;
}

interface PlayResult {
  outcome: Outcome;
  title: string;
  reason: string;
  termination: Termination;
}

interface PlayState {
  token: number;
  fen: string;
  moves: PlayMove[];
  historyUcis: string[];
  lastMove: { from: string; to: string } | null;
  turn: Color;
  status: 'playing' | 'over';
  result: PlayResult | null;
  playerColor: Color;
  botColor: Color;
  premove: { from: string; to: string } | null;
}

function makeInitialState(playerColor: Color, token: number): PlayState {
  return {
    token,
    fen: START_FEN,
    moves: [],
    historyUcis: [],
    lastMove: null,
    turn: 'w',
    status: 'playing',
    result: null,
    playerColor,
    botColor: playerColor === 'w' ? 'b' : 'w',
    premove: null,
  };
}

function outcomeForPlayer(chess: Chess, playerColor: Color): PlayResult | null {
  const info = describeGameOver(chess);
  if (!info.over) return null;
  const whiteOutcome = info.result; // from White's point of view
  const outcome: Outcome = playerColor === 'w' ? whiteOutcome ?? 'draw' : whiteOutcome === 'win' ? 'loss' : whiteOutcome === 'loss' ? 'win' : 'draw';
  const reason = info.termination === 'checkmate' ? 'Checkmate' : info.reason;
  return {
    outcome,
    title: outcome === 'win' ? 'You win' : outcome === 'loss' ? 'You lose' : 'Draw',
    reason,
    termination: info.termination,
  };
}

function playGameEndSound(outcome: Outcome, termination: Termination, enabled: boolean) {
  if (outcome === 'win' && termination === 'checkmate') playCheckmate(enabled);
  else playSound(outcome === 'win' ? 'win' : outcome === 'loss' ? 'lose' : 'draw', enabled);
}

function commitMoveState(base: PlayState, chess: Chess, move: Move): PlayState {
  const uci = moveToUci(move);
  const over = outcomeForPlayer(chess, base.playerColor);
  return {
    ...base,
    fen: chess.fen(),
    moves: [...base.moves, { san: move.san, uci, color: move.color }],
    historyUcis: [...base.historyUcis, uci],
    lastMove: { from: move.from, to: move.to },
    turn: chess.turn(),
    status: over ? 'over' : 'playing',
    result: over,
    premove: over ? null : base.premove,
  };
}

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
  const [botInfo, setBotInfo] = useState<(BotMoveResult & { warnings: string[] }) | null>(null);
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
  const [annotationTool, setAnnotationTool] = useState<AnnotationTool>('move');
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
    setAnnotationTool('move');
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
    setAnnotationTool('move');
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
  const reviewMarkers: BoardMarker[] = activeReviewBadge
    ? [
        {
          square: activeReviewBadge.square,
          label: activeReviewBadge.label,
          color: activeReviewBadge.color,
          tone: activeReviewBadge.cls,
        },
      ]
    : [];
  const reviewDimmedSquares = activeReviewBadge ? [activeReviewBadge.square] : [];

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
                        <span className="eyebrow">{shownMove.color === state.botColor ? `${botName} · explanation` : 'Move explanation'}</span>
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
                            className={`balloon-threats-btn ${currentMovePly >= 1 && tacticsPly === currentMovePly ? 'is-active' : ''}`}
                            onClick={() => {
                              if (currentMovePly < 1) return;
                              setTacticsPly((current) => (current === currentMovePly ? null : currentMovePly));
                            }}
                            aria-pressed={currentMovePly >= 1 && tacticsPly === currentMovePly}
                            title="Show tactics and ideas for the position after this move"
                          >
                            <Crosshair size={13} /> Tactics
                          </button>
                        )}
                        {shownExp && (
                          <button
                            type="button"
                            className={`balloon-threats-btn ${threatsOpen ? 'is-active' : ''}`}
                            onClick={() => setThreatsPly((current) => (current === threatPly ? null : threatPly))}
                            aria-pressed={threatsOpen}
                            title="Highlight the threats from this move and show the board dynamics"
                          >
                            <Target size={13} /> Threats
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => {
                            setExplainPly(null);
                            setThreatsPly(null);
                          }}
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
                      annotationTool={annotationTool}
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
            <div className="play-underboard">
              <div className="play-tools">
                <Button variant="ghost" size="sm" onClick={() => setFlipped((f) => !f)}>
                  <FlipVertical2 size={15} /> Flip board
                </Button>
                <Button
                  variant={showEval ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={showEval}
                  onClick={() => setShowEval((v) => !v)}
                  title="Show or hide the Stockfish evaluation bar"
                >
                  <BarChart3 size={15} /> Eval bar
                </Button>
                {legend && (
                  <Button
                    variant={showTopMoves ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={showTopMoves}
                    onClick={() => setShowTopMoves((v) => !v)}
                    title="Show the top 3 recommended moves and their evaluations"
                  >
                    <Lightbulb size={15} /> Top 3 moves
                  </Button>
                )}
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
                  title={canHint ? 'Highlight the piece for Stockfish’s top move' : 'Hint is available on your turn'}
                >
                  {hintLoading ? <LoaderCircle size={15} className="spin" /> : <Lightbulb size={15} />} {hintLoading ? 'Finding hint…' : 'Hint'}
                </Button>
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
                <Button
                  variant={annotationTool === 'arrow' ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={annotationTool === 'arrow'}
                  onClick={() => setAnnotationTool((t) => (t === 'arrow' ? 'move' : 'arrow'))}
                  title="Drag from one square to another to draw an arrow"
                >
                  <ArrowUpRight size={15} /> Arrow
                </Button>
                <Button
                  variant={annotationTool === 'highlight' ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={annotationTool === 'highlight'}
                  onClick={() => setAnnotationTool((t) => (t === 'highlight' ? 'move' : 'highlight'))}
                  title="Click a square to highlight it"
                >
                  <Highlighter size={15} /> Highlight
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setClearMarksKey((k) => k + 1)} title="Remove your arrows and highlights">
                  <Eraser size={15} /> Clear marks
                </Button>
              </div>
              <div className="flex-spacer" />
              <Button variant="danger" size="sm" className="resign-btn" onClick={resign} disabled={state.status !== 'playing'}>
                <Flag size={15} /> Resign
              </Button>
              <span className="play-underboard-hint">
                <Info size={14} />{' '}
                {annotationTool === 'arrow'
                  ? 'Arrow tool is on. Drag from one square to another to draw an arrow. Click Arrow again to move pieces.'
                  : annotationTool === 'highlight'
                    ? 'Highlight tool is on. Click a square to highlight it. Click Highlight again to move pieces.'
                    : 'Drag or tap to move. On the bot\u2019s turn, drag your piece to queue a premove. Right-click a square to highlight; right-drag to draw an arrow. You can also use the Arrow and Highlight tools.'}
              </span>
              {hintForFen && canHint && (
                <span className="hint-note" role="status">
                  <Lightbulb size={14} /> Hint: move the {hintForFen.piece} on {hintForFen.from}.
                </span>
              )}
              {hintError && <span className="hint-error" role="alert">{hintError}</span>}
              {customBotMove && state.status === 'playing' && (
                <span className="custom-move-note" role="status">
                  <Bot size={14} />{' '}
                  {live && state.turn === state.botColor
                    ? `Custom bot move is on. Move a ${botName} piece on the board.`
                    : 'Custom bot move is on. Make your move, then move the bot piece.'}
                  <button type="button" className="link-btn" onClick={() => setCustomBotMove(false)}>
                    Cancel
                  </button>
                </span>
              )}
            </div>

            <PositionFactors factors={positionFactors.factors} className="play-fs-factors" />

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

          <aside className="play-side">
            <Card className="opponent-card">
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
                    {legend ? (
                      <Badge tone="green"><Crown size={12} /> Legend bot</Badge>
                    ) : (
                      <Badge tone="green">Maia-3 + Stockfish</Badge>
                    )}
                    <Badge tone="neutral">{formatDifficulty(difficulty)} offset</Badge>
                  </div>
                </div>
              </div>
              {legend ? (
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
                      <span>Bot strength target</span>
                      <strong>{legend.strength}</strong>
                      <small>engine setting, not a historical rating</small>
                    </div>
                    <ChevronRight size={18} className="elo-arrow" />
                    <div>
                      <span>Maia-3 Elo input</span>
                      <strong>{effectiveElo}</strong>
                      <small>base {legend.strength} {difficulty === 0 ? '±0' : formatDifficulty(difficulty)} · Maia cap 2600</small>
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
                    Stylised legend bot. The opening book follows this player&apos;s signature lines, and the style tags tilt move choice toward attacking or quiet play. Other moves come from Maia-3 and Stockfish at the strength above. It does not replay career games or use real career statistics.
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
                        {blend.style.endgame !== null ? ` · Endgame frequency ${blend.style.endgame}/100` : ''}
                      </small>
                    )}
                  </div>
                  <div className="elo-pair">
                    <div>
                      <span>Blended base Elo</span>
                      <strong>{baseElo ? Math.round(baseElo) : '—'}</strong>
                      <small>{baseSummary ? (baseSummary.games > 0 ? `${baseSummary.games} analyzed of ${blend.rawSelectedGames} selected games` : 'historical player strength targets') : 'no analyzed games: Maia baseline 1500 used'}</small>
                    </div>
                    <ChevronRight size={18} className="elo-arrow" />
                    <div>
                      <span>Maia-3 Elo input</span>
                      <strong>{effectiveElo}</strong>
                      <small>base {Math.round(baseUsed)} {difficulty === 0 ? '±0' : formatDifficulty(difficulty)}</small>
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
                      <strong>{activeShares.length ? activeShares.map((a) => `${a.name.split(' ')[0]} ${(a.share * 100).toFixed(0)}%`).join(' · ') : activeLegendShares.length ? 'None' : 'None — pure Maia + Stockfish'}</strong>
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
                          {blend.style.endgame !== null ? ` · Endgame ${blend.style.endgame}/100` : ''}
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
                      <SlidersHorizontal size={14} /> Edit blend on Players
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => onNavigate('analysis')}>
                      How Elo is estimated
                    </Button>
                  </div>
                </>
              )}
            </Card>

            <Card className="moves-card">
              <CardHeader
                icon={<Clock size={18} />}
                title="Move history"
                subtitle={`${state.moves.length} plies · ${formatDate(Date.now())}`}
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
                    <div className="moves-list">
                      {pairs.map((pair) => (
                        <div className="move-row" key={pair.no}>
                          <span className="move-no">{pair.no}.</span>
                          {pair.white ? (
                            <button
                              type="button"
                              className={`move-san ${(activeViewPly ?? totalPlies) === pair.white.idx ? 'is-active' : ''}`}
                              onClick={() => jumpToPly(pair.white!.idx)}
                            >
                              {pair.white.san}
                            </button>
                          ) : (
                            <span className="move-san is-empty">…</span>
                          )}
                          {pair.black ? (
                            <button
                              type="button"
                              className={`move-san ${(activeViewPly ?? totalPlies) === pair.black.idx ? 'is-active' : ''}`}
                              onClick={() => jumpToPly(pair.black!.idx)}
                            >
                              {pair.black.san}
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
                  <button type="button" className="link-btn" onClick={() => { const cur = stateRef.current; if (cur) commit({ ...cur, premove: null }); }}>
                    Clear
                  </button>
                </div>
              )}
            </Card>

            <Card className="difficulty-card">
              <CardHeader icon={<Brain size={18} />} title="Difficulty" subtitle={`Maia-3 plays at Elo ${effectiveElo}; Stockfish filters unrealistic moves.`} />
              <div className="difficulty-grid" role="group" aria-label="Difficulty offset">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`difficulty-btn ${difficulty === d ? 'is-active' : ''}`}
                    onClick={() => setDifficulty(d)}
                    aria-pressed={difficulty === d}
                  >
                    {formatDifficulty(d)}
                    <span>Elo</span>
                  </button>
                ))}
              </div>
              <p className="difficulty-desc">
                <strong>{DIFFICULTY_INFO[difficulty].title}.</strong> {DIFFICULTY_INFO[difficulty].description}
              </p>
              <div className="difficulty-scale" aria-hidden="true">
                <span>More inaccuracies</span>
                <div><i style={{ width: `${((difficulty + 600) / 1200) * 100}%` }} /></div>
                <span>Sharper play</span>
              </div>
            </Card>

            <Card className="newgame-card">
              <CardHeader icon={<Swords size={18} />} title="New game" subtitle="Settings apply when you start. Difficulty can change at any time." />
              <label className="field">
                <span>Opponent</span>
                <select
                  value={legendId ? `legend:${legendId}` : selectedBotId ? `bot:${selectedBotId}` : ''}
                  onChange={(e) => selectOpponent(e.target.value)}
                >
                  <option value="">{customBlendName ? `${customBlendName} (current blend)` : 'Your blend (not a saved bot)'}</option>
                  {bots.length > 0 && (
                    <optgroup label="Saved bots">
                      {bots.map((b) => (
                        <option key={b.id} value={`bot:${b.id}`}>{b.name} · {formatDifficulty(b.difficulty)}</option>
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
              <div className="field">
                <span>Your side</span>
                <div className="segmented">
                  <button type="button" className={sideChoice === 'w' ? 'is-active' : ''} onClick={() => setSideChoice('w')}>White</button>
                  <button type="button" className={sideChoice === 'b' ? 'is-active' : ''} onClick={() => setSideChoice('b')}>Black</button>
                  <button type="button" className={sideChoice === 'random' ? 'is-active' : ''} onClick={() => setSideChoice('random')}>Random</button>
                </div>
              </div>
              <Button variant="primary" className="newgame-start" onClick={() => startNewGame(sideChoice)}>
                <PlayIcon size={16} /> Start new game
              </Button>
              {state.status === 'over' && (
                <Button variant="secondary" className="newgame-start" onClick={rematch}>
                  <RefreshCw size={16} /> Rematch · swap colors
                </Button>
              )}
            </Card>

            <Card className="bot-decision-card">
              <CardHeader icon={<Bot size={18} />} title="Last bot decision" subtitle="Visible so you can see why the bot chose its move." />
              {!botInfo ? (
                <p className="moves-empty">No bot move yet. Maia-3 and Stockfish run locally in Web Workers; the first bot move may wait a few seconds while Maia loads its model.</p>
              ) : (
                <div className="decision-body">
                  <div className="decision-main">
                    <div className="decision-san">{botInfo.san}</div>
                    <div>
                      <strong>{botInfo.uci.slice(0, 2)} → {botInfo.uci.slice(2, 4)}{botInfo.uci[4] ? `=${botInfo.uci[4].toUpperCase()}` : ''}</strong>
                      <span>{botInfo.mode === 'maia+stockfish+history' ? 'Maia-3 + Stockfish + history' : botInfo.mode === 'maia+history' ? 'Maia-3 + history (Stockfish unavailable)' : 'Stockfish + history (Maia unavailable)'}</span>
                    </div>
                  </div>
                  <div className="decision-grid">
                    <div><span>Maia policy for move</span><strong>{(botInfo.decision.chosen.maiaProb * 100).toFixed(1)}%</strong></div>
                    <div><span>Stockfish loss vs best</span><strong>{botInfo.decision.chosen.cpl} cp</strong></div>
                    <div><span>Final blended weight</span><strong>{(botInfo.decision.chosen.probability * 100).toFixed(1)}%</strong></div>
                    <div><span>History mix λ</span><strong>{(botInfo.decision.lambda * 100).toFixed(0)}%</strong></div>
                    <div><span>Quality cap / temp</span><strong>{botInfo.decision.cplCap} cp / {botInfo.decision.temperature}</strong></div>
                    <div><span>Think target / actual</span><strong>{(botInfo.targetMs / 1000).toFixed(1)}s / {(botInfo.elapsedMs / 1000).toFixed(1)}s</strong></div>
                    <div><span>Book hit</span><strong>{botInfo.usedBook ? `Yes · top ${(botInfo.decision.bookTopProb * 100).toFixed(0)}%` : 'No'}</strong></div>
                    <div><span>Stockfish lines / Maia Elo</span><strong>{botInfo.sfLines} / {botInfo.maiaElo}</strong></div>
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
                          <span className="candidate-meta">Maia {(c.maiaShare * 100).toFixed(0)}% · hist {(c.historyShare * 100).toFixed(0)}% · −{Math.round(c.cpl)} cp</span>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </Card>
          </aside>
        </div>
      )}

      {/* Custom blend breakdown */}
      <Modal
        open={blendInfoOpen}
        onClose={() => setBlendInfoOpen(false)}
        title={customBlendName || botName}
        subtitle="What this custom blend is made of"
        size="md"
      >
        {blendMembers.length === 0 ? (
          <p className="blend-breakdown-note">This blend has no active players right now.</p>
        ) : (
          <div className="blend-breakdown">
            {blendMembers.map((m) => (
              <div className="blend-breakdown-row" key={m.key}>
                <div className="blend-breakdown-who">
                  <strong>{m.name}</strong>
                  <span>{m.kind} · {m.detail}</span>
                </div>
                <div className="blend-breakdown-stat">
                  <span>Elo</span>
                  <strong>{m.elo !== null ? `${m.approx ? '≈ ' : ''}${Math.round(m.elo)}` : '—'}</strong>
                </div>
                <div className="blend-breakdown-stat">
                  <span>Weight</span>
                  <strong>{(m.weight * 100).toFixed(1)}%</strong>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="blend-breakdown-note">
          Weight is the share each player gives to the blend&apos;s games and opening book. Account Elo comes from analyzed games. Historical player Elo is a strength target.
        </p>
      </Modal>

      {/* Promotion */}
      <Modal
        open={!!pendingPromotion}
        onClose={() => setPendingPromotion(null)}
        title="Promote your pawn"
        subtitle="Choose the piece. The move is not played until you pick one."
        size="sm"
      >
        <div className="promotion-grid">
          {(['q', 'r', 'b', 'n'] as const).map((p) => (
            <button type="button" key={p} className="promotion-choice" onClick={() => choosePromotion(p)}>
              <PieceIcon type={p} color={state.playerColor} size={64} />
              <span>{p === 'q' ? 'Queen' : p === 'r' ? 'Rook' : p === 'b' ? 'Bishop' : 'Knight'}</span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Resign confirmation */}
      <Modal
        open={resignOpen}
        onClose={() => setResignOpen(false)}
        title="Resign this game?"
        subtitle="This ends the game as a loss for you."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResignOpen(false)}>Keep playing</Button>
            <Button variant="danger" onClick={confirmResign}>
              <Flag size={15} /> Resign game
            </Button>
          </>
        }
      >
        <p className="resign-modal-text">
          {botName} wins the game. You can review the moves afterward and start a rematch with the colors swapped.
        </p>
      </Modal>

      {/* Result */}
      <Modal
        open={showResult && !!result}
        onClose={() => setShowResult(false)}
        title={result?.title ?? 'Game over'}
        subtitle={result?.reason}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowResult(false)}>Review board</Button>
            <Button variant="secondary" onClick={() => { setShowResult(false); startNewGame(sideChoice); }}>
              New game
            </Button>
            <Button variant="primary" onClick={() => { setShowResult(false); rematch(); }}>
              <RefreshCw size={16} /> Rematch · swap colors
            </Button>
          </>
        }
      >
        {result && (
          <div className={`result-modal-body result-${result.outcome}`}>
            <div className="result-emblem">
              {result.outcome === 'win' ? <Trophy size={30} /> : result.outcome === 'loss' ? <Swords size={30} /> : <RefreshCw size={30} />}
            </div>
            <h3>{result.title}</h3>
            <p>{result.reason} · {state.moves.length} plies · {state.playerColor === 'w' ? 'You were White' : 'You were Black'} · opponent: {botName} ({formatDifficulty(difficulty)} offset, Maia-3 Elo input {effectiveElo}).</p>
            <div className="result-summary">
              <div><span>{legend ? 'Bot strength target' : 'Base Elo used'}</span><strong>{Math.round(baseUsed)}</strong><small>{legend ? 'engine setting, not a historical rating' : baseSummary ? (baseSummary.games > 0 ? 'estimated from analyzed games and legend targets' : 'historical player strength targets') : 'baseline; no analyzed games'}</small></div>
              <div><span>Difficulty</span><strong>{formatDifficulty(difficulty)}</strong><small>{DIFFICULTY_INFO[difficulty].title}</small></div>
              <div><span>Last bot move</span><strong>{botInfo?.san ?? '—'}</strong><small>{botInfo ? `${botInfo.mode} · ${(botInfo.elapsedMs / 1000).toFixed(1)}s` : 'No bot move recorded'}</small></div>
            </div>
            <div className="result-review-wrap">
              <GameReviewPanel
                review={review}
                running={reviewRunning}
                error={reviewError}
                progress={reviewProgress}
                botName={botName}
                accent={botAccent}
                image={botPortrait}
                onSelectPly={(ply) => { setShowResult(false); jumpToPly(ply); }}
              />
            </div>
            {state.moves.length > 0 && (
              <p className="result-review-hint">Tip: close this dialog or choose “Review board”, then click any move in Move history, or in the review, to see the board and its explanation.</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
