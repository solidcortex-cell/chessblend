import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move, type Square } from 'chess.js';
import { Cpu, Eraser, FlipVertical2, RotateCcw, Target } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { HistoricalGame } from '../data/historicalGames';
import { historicalGameUcis } from '../lib/historical';
import {
  boardMarkersForAnnotations,
  pruneAnnotations,
  type AnnotationMap,
} from '../lib/annotations';
import {
  buildRepertoireEntry,
  formatRepertoireLabels,
  parseRepertoireLabels,
  sortRepertoire,
  type RepertoireEntry,
  type RepertoireSort,
} from '../lib/repertoire';
import type { Color, MoveAssessment } from '../types';
import {
  START_FEN,
  clamp,
  describeGameOver,
  formatDate,
  formatEval,
  moveToUci,
  replayUcis,
  replayUcisToSan,
  seeGain,
  uciToMove,
} from '../lib/chess';
import { MATE_CP, classifyMove, evalBarWhitePercent, evalForWhite, recklessAccuracy } from '../lib/analysis';
import { getReckless, type RecklessResult } from '../lib/engine';
import { classifyReviewMove } from '../lib/review';
import { qualityMarkerFor } from '../lib/moveQuality';
import { classifyOpening } from '../lib/openings';
import { buildCandidateLines, buildTacticsPlan, type AnalysisCandidate } from '../lib/analysisBoard';
import { AnalysisInputError, parseAnalysisInput } from '../lib/analysisInput';
import { buildTacticsFinder } from '../lib/tacticsFinder';
import { buildThreatReport } from '../lib/threats';
import type { HistoryGame } from '../lib/gameHistory';
import { CHESS_PRINCIPLE_LABEL, principleForMove, type ChessPrinciple } from '../lib/explain';
import { playGameEndSound, playMoveSound } from '../lib/sounds';
import { SpecialAnimationsControl, useSpecialAnimations } from '../components/SpecialAnimationsControl';
import { AccuracyToggle } from '../components/AccuracyMeter';
import { EvalSymbolsToggle, EvalToggle, PositionFactorsToggle } from '../components/BoardEval';
import { MatchTools } from '../components/MatchTools';
import type { BoardMarker } from '../components/Board';
import { Badge, Button } from '../components/ui';
import { BoardCard } from './analysis-board/BoardCard';
import { MovesCard } from './analysis-board/MovesCard';
import { ToolsCard } from './analysis-board/EngineCards';
import { InsightsCard, TopMovesCard, type TopMoveInsight } from './analysis-board/AnalysisMainCards';
import { RepertoireCard } from './analysis-board/RepertoireCard';
import { HistoricalGamesCard } from './analysis-board/HistoricalGamesCard';
import { NotationMenu } from './analysis-board/NotationMenu';
import { PromotionDialog, SaveRepertoireDialog } from './analysis-board/AnalysisDialogs';
import type {
  AnalysisTool,
  EngineState,
  GamePrincipleItem,
  LoadedGameInfo,
  MovePair,
  NotationMenuState,
  UniquePrincipleItem,
} from './analysis-board/types';

export function AnalysisBoard({ initialHistoryGameId }: { initialHistoryGameId?: string } = {}) {
  const { settings, repertoire, saveRepertoire, updateRepertoire, removeRepertoire, pushToast, historyGames } = useApp();

  const [baseFen, setBaseFen] = useState(START_FEN);
  const [historyUcis, setHistoryUcis] = useState<string[]>([]);
  const [viewPly, setViewPly] = useState(0);
  const [orientation, setOrientation] = useState<Color>('w');
  const [showEval, setShowEval] = useState(true);
  const [showPositionFactors, setShowPositionFactors] = useState(true);
  const [showThreats, setShowThreats] = useState(false);
  const [showEvalSymbols, setShowEvalSymbols] = useState(true);
  const [showAccuracyMeters, setShowAccuracyMeters] = useState(true);
  const [clearMarksKey, setClearMarksKey] = useState(0);
  const {
    specialAnimations,
    toggleSpecialAnimations,
    specialAnimation,
    previewLabel,
    playPreview,
    stopPreview,
  } = useSpecialAnimations(settings.sound);
  const loadedHistoryRef = useRef<string | null>(null);
  // A custom move during review keeps the real game here; the active line holds the branch.
  const [variation, setVariation] = useState<{ fromPly: number; mainUcis: string[] } | null>(null);
  // Reckless always runs on the analysis board at depth 12.
  const engineOn = true;
  const depth = 12;
  const [engine, setEngine] = useState<EngineState | null>(null);
  const [engineLoading, setEngineLoading] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [tool, setTool] = useState<AnalysisTool>('none');
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(null);
  const [loadInput, setLoadInput] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const pgnFileRef = useRef<HTMLInputElement>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveCategory, setSaveCategory] = useState('');
  const [saveLabels, setSaveLabels] = useState('');
  const [saveSequence, setSaveSequence] = useState<{ label: string; ucis: string[]; san: string } | null>(null);
  const [saveBookmarked, setSaveBookmarked] = useState(false);
  const [repertoireSort, setRepertoireSort] = useState<RepertoireSort>('recent');
  const [repertoireCategoryFilter, setRepertoireCategoryFilter] = useState('all');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editLabels, setEditLabels] = useState('');
  const [loadedGame, setLoadedGame] = useState<LoadedGameInfo | null>(null);
  const [annotations, setAnnotations] = useState<AnnotationMap>({});
  const [annotationsHidden, setAnnotationsHidden] = useState(false);
  const [notationMenu, setNotationMenu] = useState<NotationMenuState | null>(null);

  // Load a finished game from the History tab when the page opens with one.
  useEffect(() => {
    if (!initialHistoryGameId || loadedHistoryRef.current === initialHistoryGameId) return;
    const game = historyGames.find((item) => item.id === initialHistoryGameId);
    if (!game) return;
    loadedHistoryRef.current = initialHistoryGameId;
    loadHistoryGame(game);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialHistoryGameId, historyGames]);

  // Close the notation menu on an outside press, Escape, or a window resize.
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

  // The engine runs one search at a time. If the board changes while a search
  // runs, keep only the latest request instead of building a queue.
  const engineBusyRef = useRef(false);
  const enginePendingRef = useRef<{ fen: string; depth: number } | null>(null);
  const engineDesiredRef = useRef<{ fen: string; depth: number; engineOn: boolean }>({
    fen: START_FEN,
    depth: 12,
    engineOn: true,
  });
  // Engine results cached by FEN at the fixed analysis depth, used to grade moves.
  const engineCacheRef = useRef<Map<string, RecklessResult>>(new Map());

  const line = useMemo(() => {
    try {
      const replay = replayUcisToSan(historyUcis, baseFen);
      return { san: replay.san, ucis: replay.ucis };
    } catch {
      return { san: [] as string[], ucis: [] as string[] };
    }
  }, [historyUcis, baseFen]);

  const replay = useMemo(() => {
    try {
      return replayUcis(line.ucis, baseFen);
    } catch {
      return { positions: [baseFen], finalFen: baseFen };
    }
  }, [line.ucis, baseFen]);

  const totalPlies = line.ucis.length;
  const safePly = Math.min(viewPly, totalPlies);
  const displayFen = replay.positions[safePly] ?? replay.finalFen;
  const sideToMove: Color = displayFen.split(' ')[1] === 'b' ? 'b' : 'w';
  const displayLastMove =
    safePly > 0 && line.ucis[safePly - 1]
      ? { from: line.ucis[safePly - 1].slice(0, 2), to: line.ucis[safePly - 1].slice(2, 4) }
      : null;

  const opening = useMemo(
    () => classifyOpening(line.san.slice(0, safePly), baseFen),
    [line.san, safePly, baseFen],
  );

  const gamePrinciples = useMemo<GamePrincipleItem[]>(() => {
    const out: GamePrincipleItem[] = [];
    for (let i = 0; i < line.ucis.length; i++) {
      const fenBefore = replay.positions[i];
      const uci = line.ucis[i];
      if (!fenBefore || !uci) continue;
      const principle = principleForMove(fenBefore, uci, i + 1);
      if (!principle) continue;
      out.push({
        ply: i + 1,
        san: line.san[i] ?? '',
        principle,
        label: CHESS_PRINCIPLE_LABEL[principle],
      });
    }
    return out;
  }, [replay.positions, line.ucis, line.san]);

  const uniquePrinciples = useMemo<UniquePrincipleItem[]>(() => {
    const byPrinciple = new Map<ChessPrinciple, UniquePrincipleItem>();
    for (const item of gamePrinciples) {
      const existing = byPrinciple.get(item.principle);
      if (existing) existing.count += 1;
      else byPrinciple.set(item.principle, { principle: item.principle, label: item.label, count: 1 });
    }
    return [...byPrinciple.values()].sort((a, b) => b.count - a.count);
  }, [gamePrinciples]);
  const currentMovePrinciple = safePly > 0 ? gamePrinciples.find((item) => item.ply === safePly) ?? null : null;

  engineDesiredRef.current = { fen: displayFen, depth, engineOn };

  /* --------------------------------- Engine -------------------------------- */
  function runEngineRequest(fen: string, reqDepth: number): void {
    if (engineBusyRef.current) {
      enginePendingRef.current = { fen, depth: reqDepth };
      return;
    }
    engineBusyRef.current = true;
    setEngineLoading(true);
    getReckless()
      .analyze(fen, { depth: reqDepth, multipv: 3 })
      .then((result) => {
        engineCacheRef.current.set(fen, result);
        engineBusyRef.current = false;
        const desired = engineDesiredRef.current;
        if (desired.engineOn && desired.fen === fen && desired.depth === reqDepth) {
          setEngine({ fen, depth: reqDepth, result, terminal: null });
          setEngineLoading(false);
        }
        const pending = enginePendingRef.current;
        enginePendingRef.current = null;
        const current = engineDesiredRef.current;
        if (
          pending &&
          current.engineOn &&
          pending.fen === current.fen &&
          pending.depth === current.depth &&
          (pending.fen !== fen || pending.depth !== reqDepth)
        ) {
          runEngineRequest(pending.fen, pending.depth);
        }
      })
      .catch((err) => {
        engineBusyRef.current = false;
        const desired = engineDesiredRef.current;
        if (desired.engineOn && desired.fen === fen && desired.depth === reqDepth) {
          setEngineError((err as Error).message || 'Reckless could not analyze this position.');
          setEngineLoading(false);
        }
        const pending = enginePendingRef.current;
        enginePendingRef.current = null;
        const current = engineDesiredRef.current;
        if (pending && current.engineOn && pending.fen === current.fen && pending.depth === current.depth) {
          runEngineRequest(pending.fen, pending.depth);
        }
      });
  }

  useEffect(() => {
    setEngineError(null);
    if (!engineOn) {
      enginePendingRef.current = null;
      setEngine(null);
      setEngineLoading(false);
      return;
    }
    let cancelled = false;
    let terminal: string | null = null;
    try {
      const chess = new Chess(displayFen);
      if (chess.isGameOver()) terminal = describeGameOver(chess).reason || 'Game over';
    } catch {
      terminal = null;
    }
    if (terminal) {
      enginePendingRef.current = null;
      setEngine({ fen: displayFen, depth, result: null, terminal });
      setEngineLoading(false);
      return;
    }
    // Drop any request for an older position before waiting for this one.
    enginePendingRef.current = null;
    setEngineLoading(true);
    const timer = window.setTimeout(() => {
      if (!cancelled) runEngineRequest(displayFen, depth);
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayFen, depth, engineOn]);

  const engineReady = !!engine && engine.fen === displayFen && engine.depth === depth && !engineLoading;
  const engineResult = engineReady && engine ? engine.result : null;
  const engineCandidates = useMemo(
    () => (engineResult ? buildCandidateLines(displayFen, engineResult, 3) : []),
    [engineResult, displayFen],
  );
  const tacticsReport = useMemo(
    () =>
      engineReady && engine
        ? buildTacticsFinder({
            fen: displayFen,
            movesSan: line.san.slice(0, safePly),
            lastMoveSan: safePly > 0 ? line.san[safePly - 1] ?? null : null,
            depth,
            analysis: engine.result,
          })
        : null,
    [engineReady, engine, displayFen, line.san, safePly, depth],
  );
  const topMoveInsights = useMemo<TopMoveInsight[]>(
    () =>
      engineCandidates.map((candidate) => ({
        ...candidate,
        principle: principleForMove(displayFen, candidate.uci, safePly + 1),
        tags: tacticsReport?.candidates.find((item) => item.uci === candidate.uci)?.tags ?? [],
      })),
    [engineCandidates, displayFen, safePly, tacticsReport],
  );

  let whiteCp: number | null = null;
  if (engineReady && engine) {
    if (engine.terminal) {
      try {
        const chess = new Chess(displayFen);
        whiteCp = chess.isCheckmate() ? (chess.turn() === 'b' ? 10000 : -10000) : 0;
      } catch {
        whiteCp = 0;
      }
    } else if (engine.result?.lines[0]) {
      const top = engine.result.lines[0];
      whiteCp = evalForWhite(top.cp, sideToMove);
    }
  }
  const evalPct = whiteCp === null ? 50 : evalBarWhitePercent(whiteCp);
  const evalLabel = whiteCp === null ? '…' : formatEval(whiteCp);
  const whiteOnTop = orientation === 'b';

  const plan = useMemo(
    () =>
      tool === 'plan' && engineOn && engineReady && engine
        ? buildTacticsPlan({
            fen: displayFen,
            movesSan: line.san.slice(0, safePly),
            depth,
            analysis: engine.result,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tool, engineOn, engineReady, engine, displayFen, safePly, line.san, depth],
  );

  const arrows = useMemo(() => {
    const top = engineCandidates[0];
    if (!top || !engineOn) return [];
    return [{ from: top.uci.slice(0, 2), to: top.uci.slice(2, 4), color: '#8be36b' }];
  }, [engineCandidates, engineOn]);

  const lastMoveUci = safePly > 0 ? line.ucis[safePly - 1] ?? null : null;
  const canShowThreats = safePly > 0 && !!lastMoveUci;
  const threatReport = useMemo(() => {
    if (!showThreats || !canShowThreats || !lastMoveUci) return null;
    const fenBefore = replay.positions[safePly - 1];
    return fenBefore ? buildThreatReport(fenBefore, lastMoveUci) : null;
  }, [showThreats, canShowThreats, lastMoveUci, replay.positions, safePly]);
  const threatArrows = threatReport ? threatReport.threats.map((t) => ({ from: t.from, to: t.to, color: t.color })) : [];
  const threatMarkers: BoardMarker[] = threatReport
    ? threatReport.threats.map((t) => ({ square: t.to, label: '!', color: t.color }))
    : [];
  const threatSquares = threatReport ? [...new Set(threatReport.threats.map((t) => t.to))] : [];

  /* --------------------------------- Moves --------------------------------- */
  const applyUciFromView = (uci: string) => {
    const prefix = line.ucis.slice(0, safePly);
    const chess = new Chess(baseFen);
    try {
      for (const prev of prefix) chess.move(uciToMove(prev));
      const move = chess.move(uciToMove(uci));
      const info = describeGameOver(chess);
      if (info.over) playGameEndSound(info.result === 'draw' || !info.result ? 'draw' : 'win', info.termination, settings.sound);
      else playMoveSound(chess, move, settings.sound);
      const playedUci = moveToUci(move);
      const next = [...prefix, playedUci];
      setPendingPromotion(null);
      setLoadError(null);
      if (safePly < line.ucis.length && line.ucis[safePly] === playedUci) {
        // The same move as the line: keep the rest of the line and step forward.
        setViewPly(safePly + 1);
        return;
      }
      setAnnotations((prev) => pruneAnnotations(prev, safePly));
      setNotationMenu(null);
      if (variation) {
        const main = variation.mainUcis;
        if (safePly < variation.fromPly) {
          // A new deviation before the current branch replaces it.
          setVariation({ fromPly: safePly, mainUcis: main });
          setHistoryUcis(next);
          setViewPly(next.length);
          return;
        }
        if (safePly === variation.fromPly && safePly < main.length && main[safePly] === playedUci) {
          // The real game move: rejoin the main line.
          setVariation(null);
          setHistoryUcis(main);
          setViewPly(safePly + 1);
          return;
        }
        // Continue or shorten the branch; the real game stays in variation.mainUcis.
        setHistoryUcis(next);
        setViewPly(next.length);
        return;
      }
      if (safePly < line.ucis.length) {
        // Custom move during review: keep the real game and show this as a branch.
        setVariation({ fromPly: safePly, mainUcis: line.ucis });
        setHistoryUcis(next);
        setViewPly(next.length);
        const lastSan = line.san[safePly - 1];
        const label =
          safePly === 0
            ? 'the start'
            : `${Math.ceil(safePly / 2)}${safePly % 2 === 1 ? '.' : '…'} ${lastSan ?? ''}`.trim();
        pushToast(`Branch created after ${label}. The real game is unchanged.`, 'info');
        return;
      }
      // Extend the line at its end.
      setHistoryUcis(next);
      setViewPly(next.length);
    } catch {
      setPendingPromotion(null);
    }
  };

  const handleBoardMove = (from: string, to: string) => {
    const prefix = line.ucis.slice(0, safePly);
    const chess = new Chess(baseFen);
    try {
      for (const prev of prefix) chess.move(uciToMove(prev));
    } catch {
      return;
    }
    const candidates = chess.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
    if (!candidates.length) return;
    if (candidates.some((m) => m.promotion)) {
      setPendingPromotion({ from, to });
      return;
    }
    applyUciFromView(`${from}${to}`);
  };

  const choosePromotion = (piece: 'q' | 'r' | 'b' | 'n') => {
    if (!pendingPromotion) return;
    const { from, to } = pendingPromotion;
    applyUciFromView(`${from}${to}${piece}`);
  };

  const resetBoard = () => {
    setBaseFen(START_FEN);
    setHistoryUcis([]);
    setViewPly(0);
    setLoadInput('');
    setLoadError(null);
    setPendingPromotion(null);
    setClearMarksKey((k) => k + 1);
    setLoadedGame(null);
    setVariation(null);
    setAnnotations({});
    setAnnotationsHidden(false);
    setNotationMenu(null);
  };

  const applyAnalysisInput = (rawOverride?: string) => {
    const raw = (rawOverride ?? loadInput).trim();
    if (!raw) return;
    try {
      const parsed = parseAnalysisInput(raw);
      if (parsed.kind === 'fen') {
        setBaseFen(parsed.fen);
        setHistoryUcis([]);
        setViewPly(0);
        setLoadedGame(null);
      } else {
        setBaseFen(parsed.baseFen);
        setHistoryUcis([...parsed.ucis]);
        setViewPly(0);
        setLoadedGame({
          title: parsed.title,
          white: parsed.white,
          black: parsed.black,
          year: parsed.year,
          event: parsed.event,
          result: parsed.result,
        });
        pushToast(
          `Loaded PGN: ${parsed.ucis.length} move${parsed.ucis.length === 1 ? '' : 's'}, ${parsed.white} vs ${parsed.black}. Use the move arrows or the move list to study it.`,
          'info',
        );
      }
      setLoadInput('');
      setLoadError(null);
      setPendingPromotion(null);
      setClearMarksKey((k) => k + 1);
      setVariation(null);
      setAnnotations({});
      setAnnotationsHidden(false);
      setNotationMenu(null);
    } catch (err) {
      setLoadError(err instanceof AnalysisInputError ? err.message : 'That FEN or PGN could not be loaded.');
    }
  };

  const loadPgnFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setLoadError('That PGN file is too large. Use a file up to 10 MB.');
      return;
    }
    try {
      const text = await file.text();
      setLoadInput(text);
      applyAnalysisInput(text);
    } catch {
      setLoadError('That PGN file could not be read.');
    }
  };

  /* ------------------------------ Repertoire ------------------------------- */
  const openSaveModal = () => {
    const fallback = opening
      ? opening.name
      : safePly === 0
        ? 'Starting position'
        : `Position after ${safePly} ${safePly === 1 ? 'ply' : 'plies'}`;
    setSaveName(fallback);
    setSaveCategory(opening ? 'Openings' : 'General');
    setSaveLabels('');
    setSaveSequence(null);
    setSaveBookmarked(false);
    setSaveOpen(true);
  };

  const openSaveSequenceModal = (candidate: AnalysisCandidate) => {
    const name = `${opening ? `${opening.name}: ` : ''}${candidate.label}`;
    setSaveName(name.slice(0, 80));
    setSaveCategory('Tactics');
    setSaveLabels('');
    setSaveSequence({
      label: candidate.label,
      ucis: candidate.pvUci.length ? [...candidate.pvUci] : [candidate.uci],
      san: candidate.pvSan || candidate.label,
    });
    setSaveBookmarked(true);
    setSaveOpen(true);
  };

  const saveRepertoirePosition = () => {
    const name = saveName.trim();
    if (!name) return;
    const sequenceUcis = saveSequence?.ucis ?? [];
    const entry = buildRepertoireEntry({
      name,
      fen: displayFen,
      baseFen,
      historyUcis: line.ucis.slice(0, safePly),
      opening: opening?.name ?? null,
      eco: opening?.eco ?? null,
      bookmarked: saveBookmarked,
      kind: sequenceUcis.length ? 'tactic' : 'opening',
      category: saveCategory,
      labels: parseRepertoireLabels(saveLabels),
      sequenceUcis,
    });
    saveRepertoire(entry);
    setSaveOpen(false);
    setSaveName('');
    setSaveCategory('');
    setSaveLabels('');
    setSaveSequence(null);
    setSaveBookmarked(false);
    pushToast(
      sequenceUcis.length ? `Saved sequence “${name}” to your repertoire.` : `Saved “${name}” to your repertoire.`,
      'success',
    );
  };

  const loadRepertoireEntry = (entry: RepertoireEntry) => {
    const prefix = [...entry.historyUcis];
    const sequence = entry.kind === 'tactic' ? entry.sequenceUcis : [];
    let fullUcis = prefix;
    if (sequence.length) {
      try {
        fullUcis = replayUcisToSan([...prefix, ...sequence], entry.baseFen).ucis;
      } catch {
        fullUcis = prefix;
      }
    }
    setBaseFen(entry.baseFen);
    setHistoryUcis(fullUcis);
    setViewPly(Math.min(prefix.length, fullUcis.length));
    setPendingPromotion(null);
    setLoadError(null);
    setLoadInput('');
    setClearMarksKey((k) => k + 1);
    setLoadedGame(null);
    setVariation(null);
    setAnnotations({});
    setAnnotationsHidden(false);
    setNotationMenu(null);
    pushToast(
      sequence.length
        ? `Loaded sequence “${entry.name}”. Use the next-move button or the move list to step through it.`
        : `Loaded “${entry.name}”. Play new moves to build a new position from here.`,
      'info',
    );
  };

  const startRename = (entry: RepertoireEntry) => {
    setEditingId(entry.id);
    setEditName(entry.name);
    setEditCategory(entry.category);
    setEditLabels(formatRepertoireLabels(entry.labels));
  };

  const commitRename = () => {
    if (!editingId) return;
    const name = editName.trim();
    if (!name) return;
    updateRepertoire(editingId, {
      name,
      category: editCategory,
      labels: parseRepertoireLabels(editLabels),
    });
    setEditingId(null);
    setEditName('');
    setEditCategory('');
    setEditLabels('');
    pushToast(`Updated “${name}” in your repertoire.`, 'success');
  };

  const toggleBookmark = (entry: RepertoireEntry) => {
    updateRepertoire(entry.id, { bookmarked: !entry.bookmarked });
  };

  const deleteRepertoireEntry = (entry: RepertoireEntry) => {
    removeRepertoire(entry.id);
    if (editingId === entry.id) setEditingId(null);
    pushToast(`Deleted “${entry.name}” from your repertoire.`, 'info');
  };

  function loadHistoryGame(game: HistoryGame) {
    try {
      const parsed = replayUcisToSan(game.moves.map((move) => move.uci), START_FEN);
      setBaseFen(START_FEN);
      setHistoryUcis(parsed.ucis);
      setViewPly(0);
      setOrientation(game.playerColor === 'b' ? 'b' : 'w');
      setPendingPromotion(null);
      setLoadError(null);
      setLoadInput('');
      setClearMarksKey((k) => k + 1);
      const arenaWhite = game.arenaWhite?.name ?? 'White';
      const arenaBlack = game.arenaBlack?.name ?? 'Black';
      const whiteName = game.selfPlay
        ? 'White'
        : game.arena
          ? arenaWhite
          : game.spectator
            ? game.playerColor === 'w'
              ? 'Your friend'
              : game.botName
            : game.playerColor === 'w'
              ? 'You'
              : game.botName;
      const blackName = game.selfPlay
        ? 'Black'
        : game.arena
          ? arenaBlack
          : game.spectator
            ? game.playerColor === 'b'
              ? 'Your friend'
              : game.botName
            : game.playerColor === 'b'
              ? 'You'
              : game.botName;
      const gameLabel = game.arena
        ? 'AI vs AI game'
        : game.selfPlay
          ? 'self-play game'
          : game.online === 'friend'
            ? 'friend match'
            : `game vs ${game.botName}`;
      setLoadedGame({
        title: game.arena
          ? `${arenaWhite} vs ${arenaBlack}`
          : game.selfPlay
            ? 'Self-play game'
            : game.online === 'friend'
              ? 'Friend match'
              : `Game vs ${game.botName}`,
        white: whiteName,
        black: blackName,
        year: null,
        event: `Played ${formatDate(game.playedAt)}`,
        result: game.title,
      });
      setVariation(null);
      setAnnotations({});
      setAnnotationsHidden(false);
      setNotationMenu(null);
      pushToast(
        game.moves.length
          ? `Loaded ${gameLabel} from History with ${parsed.ucis.length} moves. Step through it with the move arrows or the move list.`
          : `Loaded ${gameLabel} from History. No moves were played.`,
        'info',
      );
    } catch {
      pushToast('This history game could not be loaded.', 'error');
    }
  }

  const loadHistoricalGame = (game: HistoricalGame) => {
    try {
      const ucis = historicalGameUcis(game);
      setBaseFen(START_FEN);
      setHistoryUcis(ucis);
      setViewPly(0);
      setPendingPromotion(null);
      setLoadError(null);
      setLoadInput('');
      setClearMarksKey((k) => k + 1);
      setLoadedGame({
        title: game.title,
        white: game.white,
        black: game.black,
        year: game.year,
        event: game.event,
        result: game.result,
      });
      setVariation(null);
      setAnnotations({});
      setAnnotationsHidden(false);
      setNotationMenu(null);
      pushToast(
        `Loaded ${game.title}: ${game.white} vs ${game.black}, ${game.year}. Use the move arrows or the move list to study it.`,
        'info',
      );
    } catch {
      pushToast('This historical game could not be loaded.', 'error');
    }
  };

  const repertoireCategories = useMemo(
    () => [...new Set(repertoire.map((entry) => entry.category))].sort((a, b) => a.localeCompare(b)),
    [repertoire],
  );
  const activeCategoryFilter =
    repertoireCategoryFilter === 'all' || repertoireCategories.includes(repertoireCategoryFilter)
      ? repertoireCategoryFilter
      : 'all';
  const visibleRepertoire = useMemo(
    () =>
      sortRepertoire(repertoire, repertoireSort)
        .filter((entry) => !bookmarkedOnly || entry.bookmarked)
        .filter((entry) => activeCategoryFilter === 'all' || entry.category === activeCategoryFilter),
    [repertoire, repertoireSort, bookmarkedOnly, activeCategoryFilter],
  );

  // Annotations already on the board show as badges on their destination squares.
  const boardMarkers = useMemo(
    () => boardMarkersForAnnotations(annotations, line.ucis, safePly, annotationsHidden),
    [annotations, line.ucis, safePly, annotationsHidden],
  );

  // Grade for the move that led to the shown position. The engine cache keeps
  // results for visited positions, so both sides of the move can be compared.
  const qualityBadge = useMemo(() => {
    if (safePly < 1) return null;
    const uci = line.ucis[safePly - 1];
    const san = line.san[safePly - 1] ?? '';
    const fenBefore = replay.positions[safePly - 1];
    const fenAfter = replay.positions[safePly];
    if (!uci || !fenBefore || !fenAfter) return null;
    const before = engineCacheRef.current.get(fenBefore);
    const lineBefore = before?.lines[0];
    if (!before || !lineBefore) return null;
    const checkmate = san.endsWith('#');
    const after = engineCacheRef.current.get(fenAfter);
    const lineAfter = after?.lines[0];
    if (!checkmate && (!after || !lineAfter)) return null;
    const evalBefore = clamp(Math.round(lineBefore.cp), -MATE_CP, MATE_CP);
    const evalAfter = checkmate ? MATE_CP : -clamp(Math.round(lineAfter!.cp), -MATE_CP, MATE_CP);
    const cpl = clamp(evalBefore - evalAfter, 0, 1000);
    const bestUci = before.bestMove && before.bestMove !== '(none)' ? before.bestMove : '';
    const isBest = bestUci !== '' && bestUci === uci;
    let baseCls = classifyMove(cpl, isBest);
    let move: Move | undefined;
    try {
      move = new Chess(fenBefore).move(uciToMove(uci));
    } catch {
      move = undefined;
    }
    const sacrifice =
      !(checkmate && safePly === totalPlies) && move ? seeGain(fenAfter, move.to as Square) >= 1.5 : false;
    if (sacrifice && cpl <= 20 && evalAfter >= 100) baseCls = 'brilliant';
    const assessment: MoveAssessment = {
      ply: safePly - 1,
      uci,
      san,
      cpl,
      cls: baseCls,
      evalBefore,
      evalAfter,
      sacrifice,
    };
    const topUci = [
      ...new Set(
        [bestUci, ...before.lines.map((l) => l.pv[0])].filter((m): m is string => !!m && m !== '(none)'),
      ),
    ].slice(0, 5);
    const cls = classifyReviewMove({
      a: assessment,
      move,
      fenBefore,
      fenAfter,
      bestUci,
      topUci,
    });
    const marker = qualityMarkerFor(cls);
    if (!marker) return null;
    return { cls, marker, square: uci.slice(2, 4) };
    // The engine state changes when a new cached result arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safePly, line.ucis, line.san, replay.positions, totalPlies, engine, engineLoading, depth]);

  const accuracyByColor = useMemo(() => {
    const totals: Record<Color, { sum: number; count: number }> = {
      w: { sum: 0, count: 0 },
      b: { sum: 0, count: 0 },
    };
    for (let ply = 1; ply <= totalPlies; ply++) {
      const beforeFen = replay.positions[ply - 1];
      const afterFen = replay.positions[ply];
      const uci = line.ucis[ply - 1];
      const san = line.san[ply - 1] ?? '';
      if (!beforeFen || !afterFen || !uci) continue;
      const beforeResult = engineCacheRef.current.get(beforeFen);
      const before = beforeResult?.lines[0];
      const checkmate = san.endsWith('#');
      const after = engineCacheRef.current.get(afterFen)?.lines[0];
      if (!before || (!checkmate && !after)) continue;
      const evalBefore = clamp(Math.round(before.cp), -MATE_CP, MATE_CP);
      const evalAfter = checkmate ? MATE_CP : -clamp(Math.round(after!.cp), -MATE_CP, MATE_CP);
      const color: Color = ply % 2 === 1 ? 'w' : 'b';
      totals[color].sum += recklessAccuracy(evalBefore, evalAfter, beforeResult?.bestMove === uci);
      totals[color].count += 1;
    }
    return {
      w: totals.w.count ? totals.w.sum / totals.w.count : null,
      b: totals.b.count ? totals.b.sum / totals.b.count : null,
    } as Record<Color, number | null>;
    // The cache updates when the engine result changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, line.ucis, line.san, replay.positions, totalPlies]);

  const qualityMarkers: BoardMarker[] = showEvalSymbols && qualityBadge
    ? [
        {
          square: qualityBadge.square,
          label: qualityBadge.marker.label,
          color: qualityBadge.marker.color,
          tone: qualityBadge.cls,
        },
      ]
    : [];
  const boardMarkersAll = [...boardMarkers, ...qualityMarkers];
  const qualityDimmedSquares = qualityMarkers.map((m) => m.square);

  /* -------------------------- Notation annotations ------------------------- */
  const openNotationMenu = (e: React.MouseEvent, ply: number, label: string) => {
    e.preventDefault();
    const menuWidth = 232;
    const menuHeight = 390;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    setNotationMenu({ x, y, ply, label });
  };

  const selectMainPly = (ply: number) => {
    if (variation && ply > variation.fromPly) {
      setHistoryUcis(variation.mainUcis);
      setVariation(null);
    }
    setViewPly(ply);
  };

  const selectBranchPly = (branchPly: number) => {
    if (!variation) return;
    setViewPly(variation.fromPly + branchPly);
  };

  const backToGame = () => {
    if (!variation) return;
    setHistoryUcis(variation.mainUcis);
    setViewPly(variation.fromPly);
    setVariation(null);
  };

  // The move list always shows the real game; the branch shows the custom line.
  const mainLine = useMemo(() => {
    if (!variation) return { san: line.san, ucis: line.ucis };
    try {
      const mainReplay = replayUcisToSan(variation.mainUcis, baseFen);
      return { san: mainReplay.san, ucis: mainReplay.ucis };
    } catch {
      return { san: [] as string[], ucis: variation.mainUcis };
    }
  }, [variation, line.san, line.ucis, baseFen]);

  const pairs: MovePair[] = [];
  for (let i = 0; i < mainLine.san.length; i += 2) {
    pairs.push({
      no: i / 2 + 1,
      white: mainLine.san[i] ? { san: mainLine.san[i], idx: i + 1 } : undefined,
      black: mainLine.san[i + 1] ? { san: mainLine.san[i + 1], idx: i + 2 } : undefined,
    });
  }

  const branch = variation
    ? {
        fromPly: variation.fromPly,
        moves: line.san.slice(variation.fromPly),
        activePly: safePly > variation.fromPly ? safePly - variation.fromPly : null,
      }
    : null;
  const activeMainPly = variation && safePly > variation.fromPly ? null : safePly;

  const sideName = sideToMove === 'w' ? 'White' : 'Black';

  return (
    <div className="page page-analysis-board">
      <div className="page-header">
        <div>
          <div className="eyebrow">Analysis board</div>
          <h1 className="page-title">Analysis</h1>
          <p className="page-subtitle">
            Play moves for either side on an open board. The top engine moves sit beside the board, the Tools list
            holds every board option and the Threats panel, and the Tactics planner suggests deeper ideas and saves sequences to your repertoire.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="green"><Cpu size={13} /> Reckless · local</Badge>
          <Badge tone="neutral">{opening ? `${opening.eco} · ${opening.name}` : safePly === 0 ? 'Starting position' : 'Opening not in the table'}</Badge>
        </div>
      </div>

      <div className="play-layout analysis-layout">
        <div className="play-main">
          <BoardCard
            loadedGame={loadedGame}
            sideToMove={sideToMove}
            sideName={sideName}
            opening={opening}
            safePly={safePly}
            totalPlies={totalPlies}
            displayFen={displayFen}
            displayLastMove={displayLastMove}
            orientation={orientation}
            engineOn={engineOn}
            showEval={showEval}
            showPositionFactors={showPositionFactors}
            evalLabel={evalLabel}
            whiteOnTop={whiteOnTop}
            evalPct={evalPct}
            showThreats={showThreats}
            canShowThreats={canShowThreats}
            threatReport={threatReport}
            threatSquares={threatSquares}
            showAccuracyMeters={showAccuracyMeters}
            accuracyByColor={accuracyByColor}
            arrows={[...threatArrows, ...arrows]}
            boardMarkers={[...threatMarkers, ...boardMarkersAll]}
            dimmedSquares={qualityDimmedSquares}
            coordinates={settings.coordinates}
            animations={settings.animations}
            baseFen={baseFen}
            clearMarksKey={clearMarksKey}
            onBoardMove={handleBoardMove}
            onViewPly={setViewPly}
            onOpenSaveModal={openSaveModal}
            loadInput={loadInput}
            onLoadInputChange={setLoadInput}
            loadError={loadError}
            onLoadErrorChange={setLoadError}
            onApplyAnalysisInput={applyAnalysisInput}
            pgnFileRef={pgnFileRef}
            onLoadPgnFile={loadPgnFile}
            specialAnimation={specialAnimation}
          />

          <InsightsCard
            engineOn={engineOn}
            engineReady={engineReady}
            engineLoading={engineLoading}
            engineError={engineError}
            depth={depth}
            tacticsReport={tacticsReport}
            gamePrinciples={gamePrinciples}
            currentMovePrinciple={currentMovePrinciple}
            uniquePrinciples={uniquePrinciples}
            topMoveInsights={topMoveInsights}
          />
        </div>

        <aside className="play-side">
          <MatchTools subtitle="Board options. Hide this list to focus on the analysis board.">
            <div className="match-tools-grid">
              <Button variant="ghost" size="sm" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}>
                <FlipVertical2 size={15} /> Flip board
              </Button>
              <Button variant="ghost" size="sm" onClick={resetBoard}>
                <RotateCcw size={15} /> Reset board
              </Button>
              <EvalToggle showEval={showEval} onToggle={() => setShowEval((value) => !value)} />
              <PositionFactorsToggle show={showPositionFactors} onToggle={() => setShowPositionFactors((value) => !value)} />
              <EvalSymbolsToggle show={showEvalSymbols} onToggle={() => setShowEvalSymbols((value) => !value)} />
              <AccuracyToggle show={showAccuracyMeters} onToggle={() => setShowAccuracyMeters((value) => !value)} />
              <Button
                variant={showThreats && canShowThreats ? 'secondary' : 'ghost'}
                size="sm"
                aria-pressed={showThreats && canShowThreats}
                onClick={() => setShowThreats((value) => !value)}
                disabled={!canShowThreats}
                title={canShowThreats ? 'Show or hide threats from the last move' : 'Play a move to see threats'}
              >
                <Target size={15} /> Threats
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setClearMarksKey((k) => k + 1)} title="Remove your arrows and highlights">
                <Eraser size={15} /> Clear marks
              </Button>
            </div>
            <SpecialAnimationsControl
              specialAnimations={specialAnimations}
              onToggleSpecialAnimations={toggleSpecialAnimations}
              exampleStatus={previewLabel ? `Example: ${previewLabel}` : null}
              onPlayExample={playPreview}
              onStopExample={stopPreview}
            />
          </MatchTools>

          <TopMovesCard
            engineOn={engineOn}
            engineReady={engineReady}
            engineLoading={engineLoading}
            engineError={engineError}
            depth={depth}
            sideName={sideName}
            terminal={engine?.terminal}
            topMoveInsights={topMoveInsights}
            onPlayUci={applyUciFromView}
          />

          <MovesCard
            opening={opening}
            baseFen={baseFen}
            safePly={safePly}
            activePly={activeMainPly}
            hasMoves={mainLine.san.length > 0 || line.san.length > 0}
            pairs={pairs}
            branch={branch}
            annotations={annotations}
            annotationsHidden={annotationsHidden}
            onSelectPly={selectMainPly}
            onSelectBranchPly={selectBranchPly}
            onBackToGame={backToGame}
            onOpenNotationMenu={openNotationMenu}
          />

          <ToolsCard
            tool={tool}
            onToolChange={setTool}
            engineOn={engineOn}
            engineError={engineError}
            engineReady={engineReady}
            engineLoading={engineLoading}
            depth={depth}
            plan={plan}
            onPlayUci={applyUciFromView}
            onSaveSequence={openSaveSequenceModal}
          />

          <RepertoireCard
            repertoireCount={repertoire.length}
            visibleRepertoire={visibleRepertoire}
            repertoireSort={repertoireSort}
            onSortChange={setRepertoireSort}
            categories={repertoireCategories}
            categoryFilter={activeCategoryFilter}
            onCategoryFilterChange={setRepertoireCategoryFilter}
            bookmarkedOnly={bookmarkedOnly}
            onBookmarkedOnlyChange={setBookmarkedOnly}
            editingId={editingId}
            editName={editName}
            onEditNameChange={setEditName}
            editCategory={editCategory}
            onEditCategoryChange={setEditCategory}
            editLabels={editLabels}
            onEditLabelsChange={setEditLabels}
            onCommitRename={commitRename}
            onCancelRename={() => setEditingId(null)}
            onLoadEntry={loadRepertoireEntry}
            onToggleBookmark={toggleBookmark}
            onStartRename={startRename}
            onDelete={deleteRepertoireEntry}
          />

          <HistoricalGamesCard onLoadGame={loadHistoricalGame} />
        </aside>
      </div>

      <SaveRepertoireDialog
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        mode={saveSequence ? 'sequence' : 'position'}
        name={saveName}
        onNameChange={setSaveName}
        category={saveCategory}
        onCategoryChange={setSaveCategory}
        labels={saveLabels}
        onLabelsChange={setSaveLabels}
        categories={repertoireCategories}
        bookmarked={saveBookmarked}
        onBookmarkedChange={setSaveBookmarked}
        onSave={saveRepertoirePosition}
        sequenceSan={saveSequence?.san ?? null}
        openingLabel={
          opening
            ? `${opening.name}${opening.eco ? ` (${opening.eco})` : ''}`
            : safePly === 0 && baseFen === START_FEN
              ? 'Starting position'
              : 'Custom position'
        }
        sideName={sideName}
        safePly={safePly}
        displayFen={displayFen}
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

      <PromotionDialog
        open={!!pendingPromotion}
        onClose={() => setPendingPromotion(null)}
        onChoose={choosePromotion}
        sideToMove={sideToMove}
      />
    </div>
  );
}
