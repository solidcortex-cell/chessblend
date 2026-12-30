import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess } from 'chess.js';
import {
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  Crosshair,
  Eraser,
  FlipVertical2,
  Highlighter,
  History,
  Info,
  Landmark,
  Lightbulb,
  LoaderCircle,
  Pencil,
  RotateCcw,
  Star,
  Swords,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { HISTORICAL_GAMES, type HistoricalGame } from '../data/historicalGames';
import { historicalGameUcis } from '../lib/historical';
import {
  NOTATION_SYMBOLS,
  annotationColor,
  boardMarkersForAnnotations,
  pruneAnnotations,
  toggleAnnotation,
  type AnnotationMap,
} from '../lib/annotations';
import {
  buildRepertoireEntry,
  sortRepertoire,
  type RepertoireEntry,
  type RepertoireSort,
} from '../lib/repertoire';
import type { Color } from '../types';
import {
  START_FEN,
  describeGameOver,
  formatEval,
  moveToUci,
  replayUcis,
  replayUcisToSan,
  uciToMove,
} from '../lib/chess';
import { evalBarWhitePercent, evalForWhite } from '../lib/analysis';
import { getStockfish, type StockfishResult } from '../lib/engine';
import { classifyOpening } from '../lib/openings';
import {
  buildCandidateLines,
  buildRefutationReport,
  buildTacticsPlan,
  type AnalysisCandidate,
  type RefutationReport,
  type TacticsPlan,
} from '../lib/analysisBoard';
import { AnalysisInputError, parseAnalysisInput } from '../lib/analysisInput';
import { buildTacticsFinder } from '../lib/tacticsFinder';
import { CHESS_PRINCIPLE_LABEL, principleForMove, type ChessPrinciple } from '../lib/explain';
import { Board, type AnnotationTool } from '../components/Board';
import { PieceIcon } from '../components/Pieces';
import { Badge, Button, Card, CardHeader, Modal, Notice } from '../components/ui';

interface EngineState {
  fen: string;
  depth: number;
  result: StockfishResult | null;
  terminal: string | null;
}

type Tool = 'none' | 'refute' | 'plan';

interface LoadedGameInfo {
  title: string;
  white: string;
  black: string;
  year: number | null;
  event: string;
  result: string;
}

interface NotationMenuState {
  x: number;
  y: number;
  ply: number;
  label: string;
}

const ENGINE_DEPTHS = [8, 10, 12, 14];

function CandidateCard({
  candidate,
  showIdea,
  onPlay,
}: {
  candidate: AnalysisCandidate;
  showIdea: boolean;
  onPlay: (uci: string) => void;
}) {
  const tone = candidate.cpWhite >= 30 ? 'green' : candidate.cpWhite <= -30 ? 'red' : 'neutral';
  return (
    <div className="analysis-line">
      <div className="analysis-line-head">
        <Badge tone={tone} className="analysis-line-eval">{candidate.evalText}</Badge>
        <strong>{candidate.label}</strong>
        <Button
          variant="ghost"
          size="sm"
          className="analysis-play-btn"
          onClick={() => onPlay(candidate.uci)}
          title={`Play ${candidate.san} on the board`}
        >
          Play
        </Button>
      </div>
      {showIdea && <p className="analysis-line-idea">{candidate.idea}</p>}
      {candidate.pvSan && <p className="analysis-line-pv">{candidate.pvSan}</p>}
    </div>
  );
}

function RefutationView({ report, onPlay }: { report: RefutationReport; onPlay: (uci: string) => void }) {
  return (
    <div className="analysis-tool-body">
      <div className="analysis-tool-head">
        <span className="eyebrow">Refutation finder</span>
        <h4>
          {report.lastMoveSan
            ? `Reply to ${report.lastMoveSan}`
            : `Top choices for ${report.sideName}`}
        </h4>
      </div>
      <p className="analysis-tool-summary">{report.summary}</p>
      {report.lines.length > 0 && (
        <div className="analysis-line-list">
          {report.lines.map((candidate) => (
            <CandidateCard key={candidate.rank} candidate={candidate} showIdea onPlay={onPlay} />
          ))}
        </div>
      )}
    </div>
  );
}

function TacticsPlanView({ plan, onPlay }: { plan: TacticsPlan; onPlay: (uci: string) => void }) {
  return (
    <div className="analysis-tool-body">
      <div className="analysis-tool-head">
        <span className="eyebrow">Tactics planner</span>
        <h4>{plan.opening.name}</h4>
      </div>
      <p className="analysis-tool-summary">{plan.summary}</p>

      <section className="analysis-plan-section">
        <h5>
          Opening plan
          {plan.opening.eco ? ` · ${plan.opening.eco}` : ''}
        </h5>
        {plan.opening.known && plan.opening.variation && plan.opening.variation !== plan.opening.name && (
          <p className="analysis-plan-variation">{plan.opening.variation}</p>
        )}
        <ul className="analysis-plan-list">
          {plan.opening.plans.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      </section>

      <section className="analysis-plan-section">
        <h5>Ideas on this board</h5>
        <ul className="analysis-plan-list">
          {plan.positionIdeas.map((idea, i) => (
            <li key={i}>
              <strong>{idea.title}:</strong> {idea.detail}
            </li>
          ))}
        </ul>
      </section>

      {plan.engineMoves.length > 0 && (
        <section className="analysis-plan-section">
          <h5>Engine candidates</h5>
          <div className="analysis-line-list">
            {plan.engineMoves.map((candidate) => (
              <CandidateCard key={candidate.rank} candidate={candidate} showIdea onPlay={onPlay} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function AnalysisBoard() {
  const { settings, repertoire, saveRepertoire, updateRepertoire, removeRepertoire, pushToast } = useApp();

  const [baseFen, setBaseFen] = useState(START_FEN);
  const [historyUcis, setHistoryUcis] = useState<string[]>([]);
  const [viewPly, setViewPly] = useState(0);
  const [orientation, setOrientation] = useState<Color>('w');
  const [annotationTool, setAnnotationTool] = useState<AnnotationTool>('move');
  const [clearMarksKey, setClearMarksKey] = useState(0);
  const [engineOn, setEngineOn] = useState(true);
  const [depth, setDepth] = useState(12);
  const [engine, setEngine] = useState<EngineState | null>(null);
  const [engineLoading, setEngineLoading] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('none');
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(null);
  const [loadInput, setLoadInput] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const pgnFileRef = useRef<HTMLInputElement>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveBookmarked, setSaveBookmarked] = useState(false);
  const [repertoireSort, setRepertoireSort] = useState<RepertoireSort>('recent');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [loadedGame, setLoadedGame] = useState<LoadedGameInfo | null>(null);
  const [annotations, setAnnotations] = useState<AnnotationMap>({});
  const [annotationsHidden, setAnnotationsHidden] = useState(false);
  const [notationMenu, setNotationMenu] = useState<NotationMenuState | null>(null);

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

  const gamePrinciples = useMemo(() => {
    const out: { ply: number; san: string; principle: ChessPrinciple; label: string }[] = [];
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

  const uniquePrinciples = useMemo(() => {
    const byPrinciple = new Map<ChessPrinciple, { principle: ChessPrinciple; label: string; count: number }>();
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
    getStockfish()
      .analyze(fen, { depth: reqDepth, multipv: 3 })
      .then((result) => {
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
          setEngineError((err as Error).message || 'Stockfish could not analyze this position.');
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
  const topMoveInsights = useMemo(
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

  const refutation = useMemo(
    () =>
      tool === 'refute' && engineOn && engineReady && engine
        ? buildRefutationReport({
            fen: displayFen,
            lastMoveSan: safePly > 0 ? line.san[safePly - 1] ?? null : null,
            depth,
            analysis: engine.result,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tool, engineOn, engineReady, engine, displayFen, safePly, line.san, depth],
  );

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

  /* --------------------------------- Moves --------------------------------- */
  const applyUciFromView = (uci: string) => {
    const prefix = line.ucis.slice(0, safePly);
    const chess = new Chess(baseFen);
    try {
      for (const prev of prefix) chess.move(uciToMove(prev));
      const move = chess.move(uciToMove(uci));
      const next = [...prefix, moveToUci(move)];
      setHistoryUcis(next);
      setViewPly(next.length);
      setPendingPromotion(null);
      setLoadError(null);
      setAnnotations((prev) => pruneAnnotations(prev, safePly));
      setNotationMenu(null);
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
    setSaveBookmarked(false);
    setSaveOpen(true);
  };

  const saveRepertoirePosition = () => {
    const name = saveName.trim();
    if (!name) return;
    const entry = buildRepertoireEntry({
      name,
      fen: displayFen,
      baseFen,
      historyUcis: line.ucis.slice(0, safePly),
      opening: opening?.name ?? null,
      eco: opening?.eco ?? null,
      bookmarked: saveBookmarked,
    });
    saveRepertoire(entry);
    setSaveOpen(false);
    setSaveName('');
    setSaveBookmarked(false);
    pushToast(`Saved “${name}” to your repertoire.`, 'success');
  };

  const loadRepertoireEntry = (entry: RepertoireEntry) => {
    setBaseFen(entry.baseFen);
    setHistoryUcis([...entry.historyUcis]);
    setViewPly(entry.historyUcis.length);
    setPendingPromotion(null);
    setLoadError(null);
    setLoadInput('');
    setClearMarksKey((k) => k + 1);
    setLoadedGame(null);
    setAnnotations({});
    setAnnotationsHidden(false);
    setNotationMenu(null);
    pushToast(`Loaded “${entry.name}”. Play new moves to build a new position from here.`, 'info');
  };

  const startRename = (entry: RepertoireEntry) => {
    setEditingId(entry.id);
    setEditName(entry.name);
  };

  const commitRename = () => {
    if (!editingId) return;
    const name = editName.trim();
    if (!name) return;
    updateRepertoire(editingId, { name });
    setEditingId(null);
    setEditName('');
    pushToast(`Renamed the repertoire position to “${name}”.`, 'success');
  };

  const toggleBookmark = (entry: RepertoireEntry) => {
    updateRepertoire(entry.id, { bookmarked: !entry.bookmarked });
  };

  const deleteRepertoireEntry = (entry: RepertoireEntry) => {
    removeRepertoire(entry.id);
    if (editingId === entry.id) setEditingId(null);
    pushToast(`Deleted “${entry.name}” from your repertoire.`, 'info');
  };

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

  const visibleRepertoire = useMemo(
    () => sortRepertoire(repertoire, repertoireSort).filter((entry) => !bookmarkedOnly || entry.bookmarked),
    [repertoire, repertoireSort, bookmarkedOnly],
  );

  // Annotations already on the board show as badges on their destination squares.
  const boardMarkers = useMemo(
    () => boardMarkersForAnnotations(annotations, line.ucis, safePly, annotationsHidden),
    [annotations, line.ucis, safePly, annotationsHidden],
  );

  /* -------------------------- Notation annotations ------------------------- */
  const openNotationMenu = (e: React.MouseEvent, ply: number, label: string) => {
    e.preventDefault();
    const menuWidth = 232;
    const menuHeight = 390;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    setNotationMenu({ x, y, ply, label });
  };

  const pairs: { no: number; white?: { san: string; idx: number }; black?: { san: string; idx: number } }[] = [];
  for (let i = 0; i < line.san.length; i += 2) {
    pairs.push({
      no: i / 2 + 1,
      white: line.san[i] ? { san: line.san[i], idx: i + 1 } : undefined,
      black: line.san[i + 1] ? { san: line.san[i + 1], idx: i + 2 } : undefined,
    });
  }

  const sideName = sideToMove === 'w' ? 'White' : 'Black';

  return (
    <div className="page page-analysis-board">
      <div className="page-header">
        <div>
          <div className="eyebrow">Analysis board</div>
          <h1 className="page-title">Analysis</h1>
          <p className="page-subtitle">
            Play moves for either side on an open board. The top 3 engine moves, tactics finder and key principles
            stay under the board, and the Refutation finder and Tactics planner suggest deeper ideas.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="green"><Cpu size={13} /> Stockfish 19 · local</Badge>
          <Badge tone="neutral">{opening ? `${opening.eco} · ${opening.name}` : safePly === 0 ? 'Starting position' : 'Opening not in the table'}</Badge>
        </div>
      </div>

      <div className="play-layout analysis-layout">
        <div className="play-main">
          <div className="play-board-card">
            {loadedGame && (
              <div className="historical-game-banner">
                <div className="historical-game-players">
                  <span className="historical-player">
                    <i className="historical-dot is-white" aria-hidden="true" /> White: <strong>{loadedGame.white}</strong>
                  </span>
                  <span className="historical-player">
                    <i className="historical-dot is-black" aria-hidden="true" /> Black: <strong>{loadedGame.black}</strong>
                  </span>
                </div>
                <div className="historical-game-meta">
                  {loadedGame.title} · {loadedGame.event}{loadedGame.year ? `, ${loadedGame.year}` : ''} · {loadedGame.result}
                </div>
              </div>
            )}
            <div className="analysis-board-head">
              <Badge tone={sideToMove === 'w' ? 'neutral' : 'blue'}>{sideName} to move</Badge>
              <span className="analysis-board-opening">
                {opening ? `${opening.name}${opening.eco ? ` (${opening.eco})` : ''}` : safePly === 0 ? 'Starting position' : 'No named opening for this line'}
              </span>
            </div>

            <div className="play-board-holder">
              <div className="play-board-stage">
                {engineOn && (
                  <div className="eval-bar" role="img" aria-label={`Stockfish evaluation ${evalLabel} for White`}>
                    <div className="eval-bar-track" style={{ flexDirection: whiteOnTop ? 'column' : 'column-reverse' }}>
                      <div className="eval-bar-white" style={{ height: `${evalPct}%` }} />
                      <div className="eval-bar-black" style={{ height: `${100 - evalPct}%` }} />
                    </div>
                    <span className="eval-bar-value" title="Stockfish 19 evaluation from White's view">
                      {evalLabel}
                    </span>
                  </div>
                )}
                <div className="play-board-canvas">
                  <Board
                    fen={displayFen}
                    orientation={orientation}
                    lastMove={displayLastMove}
                    movableColor={sideToMove}
                    onMove={handleBoardMove}
                    coordinates={settings.coordinates}
                    animations={settings.animations}
                    interactive
                    annotationTool={annotationTool}
                    arrows={arrows}
                    markers={boardMarkers}
                    resetKey={`${baseFen}-${safePly}-${clearMarksKey}`}
                    size="play"
                  />
                </div>
              </div>
            </div>

            <div className="play-underboard">
              <div className="play-tools">
                <Button variant="ghost" size="sm" onClick={() => setViewPly(0)} disabled={safePly === 0} title="Start of the line" aria-label="Start of the line">
                  <ChevronsLeft size={15} />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setViewPly(Math.max(0, safePly - 1))} disabled={safePly === 0} title="Previous move" aria-label="Previous move">
                  <ChevronLeft size={15} />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setViewPly(Math.min(totalPlies, safePly + 1))} disabled={safePly >= totalPlies} title="Next move" aria-label="Next move">
                  <ChevronRight size={15} />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setViewPly(totalPlies)} disabled={safePly >= totalPlies} title="End of the line" aria-label="End of the line">
                  <ChevronsRight size={15} />
                </Button>
                <span className="analysis-ply-indicator">{safePly} / {totalPlies}</span>
                <Button variant="ghost" size="sm" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}>
                  <FlipVertical2 size={15} /> Flip
                </Button>
                <Button variant="ghost" size="sm" onClick={resetBoard}>
                  <RotateCcw size={15} /> Reset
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
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setClearMarksKey((k) => k + 1)}
                  title="Remove your arrows and highlights"
                >
                  <Eraser size={15} /> Clear marks
                </Button>
              </div>
              <span className="play-underboard-hint">
                <Info size={14} />{' '}
                {annotationTool === 'arrow'
                  ? 'Arrow tool is on. Drag from one square to another to draw an arrow. Click Arrow again to move pieces.'
                  : annotationTool === 'highlight'
                    ? 'Highlight tool is on. Click a square to highlight it. Click Highlight again to move pieces.'
                    : 'Drag or tap to play a move for the side to move. Right-click a square to highlight; right-drag to draw an arrow. Right-click a move in the move list to add an annotation symbol; the symbol also shows on the board at that move’s square. The board shows the best engine move as an arrow.'}
              </span>
            </div>

            <div className="repertoire-save-row">
              <Button variant="primary" onClick={openSaveModal}>
                <Bookmark size={15} /> Save to repertoire
              </Button>
              <span className="repertoire-save-hint">
                Saves the position on the board with its line. Load it from the Repertoire list to study it and build a new position.
              </span>
            </div>

            <div className="analysis-fen-row">
              <label className="field field-grow">
                <span>Load a position (FEN) or a game (PGN)</span>
                <textarea
                  className="analysis-load-input"
                  value={loadInput}
                  onChange={(e) => {
                    setLoadInput(e.target.value);
                    if (loadError) setLoadError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && (e.ctrlKey || e.metaKey || !loadInput.includes('\n'))) {
                      e.preventDefault();
                      applyAnalysisInput();
                    }
                  }}
                  placeholder={`Paste a FEN, or paste PGN headers and moves. Example:\n[Event "Club game"]\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`}
                  spellCheck={false}
                  rows={3}
                  aria-label="FEN position or PGN game to load"
                />
              </label>
              <div className="analysis-load-actions">
                <Button variant="secondary" size="sm" onClick={() => applyAnalysisInput()} disabled={!loadInput.trim()}>
                  Load
                </Button>
                <Button variant="ghost" size="sm" onClick={() => pgnFileRef.current?.click()}>
                  Choose PGN file
                </Button>
                <input
                  ref={pgnFileRef}
                  type="file"
                  accept=".pgn,.txt,application/x-chess-pgn,text/plain"
                  hidden
                  onChange={(e) => void loadPgnFile(e)}
                />
              </div>
            </div>
            {loadError && <p className="analysis-inline-error">{loadError}</p>}
          </div>

          <Card className="analysis-top-moves-card">
            <CardHeader
              icon={<Lightbulb size={18} />}
              title="Top 3 engine moves"
              subtitle={
                !engineOn
                  ? 'Engine is off'
                  : engineReady
                    ? `Stockfish 19 · depth ${depth} · ${sideName} to move`
                    : `Stockfish 19 · depth ${depth}`
              }
              action={<Badge tone={engineReady ? 'green' : 'neutral'}>{engineReady ? '3 lines' : engineOn ? 'Loading' : 'Off'}</Badge>}
            />
            {!engineOn ? (
              <p className="analysis-muted">Turn the engine on to see the top 3 engine moves.</p>
            ) : engineError ? (
              <Notice tone="error" icon={<TriangleAlert size={16} />}>
                <strong>Engine error:</strong> {engineError}
              </Notice>
            ) : !engineReady || engineLoading ? (
              <div className="analysis-loading" role="status">
                <LoaderCircle size={15} className="spin" /> Stockfish is finding the top 3 moves at depth {depth}…
              </div>
            ) : engine?.terminal ? (
              <p className="analysis-muted">Game over: {engine.terminal}. There are no engine moves.</p>
            ) : topMoveInsights.length === 0 ? (
              <p className="analysis-muted">Stockfish did not return a move for this position.</p>
            ) : (
              <ol className="analysis-engine-list">
                {topMoveInsights.map((candidate) => (
                  <li className="analysis-engine-row" key={`${candidate.rank}-${candidate.uci}`}>
                    <span className="analysis-engine-rank">{candidate.rank}</span>
                    <div className="analysis-engine-main">
                      <div className="analysis-engine-head">
                        <strong>{candidate.label}</strong>
                        <Badge tone={candidate.cpWhite >= 30 ? 'green' : candidate.cpWhite <= -30 ? 'red' : 'neutral'}>
                          {candidate.evalText}
                        </Badge>
                        {candidate.principle && (
                          <Badge tone="blue" title={`Chess principle: ${CHESS_PRINCIPLE_LABEL[candidate.principle]}`}>
                            {CHESS_PRINCIPLE_LABEL[candidate.principle]}
                          </Badge>
                        )}
                      </div>
                      {candidate.idea && <p className="analysis-engine-idea">{candidate.idea}</p>}
                      {candidate.pvSan && <p className="analysis-engine-pv">{candidate.pvSan}</p>}
                      {candidate.tags.length > 0 && (
                        <div className="analysis-engine-tags">
                          {candidate.tags.map((tag) => (
                            <span key={tag}>{tag}</span>
                          ))}
                        </div>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="analysis-play-btn"
                      onClick={() => applyUciFromView(candidate.uci)}
                      title={`Play ${candidate.san} on the board`}
                    >
                      Play
                    </Button>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card className="analysis-insights-card">
            <CardHeader
              icon={<Crosshair size={18} />}
              title="Tactics finder & key principles"
              subtitle="Live for the position and moves shown on the board."
            />
            <div className="analysis-insights-grid">
              <section className="analysis-insight-section">
                <span className="eyebrow">Tactics finder</span>
                {!engineOn ? (
                  <p className="analysis-muted">Turn the engine on to see tactical chances in this position.</p>
                ) : engineError ? (
                  <Notice tone="error" icon={<TriangleAlert size={16} />}>
                    <strong>Engine error:</strong> {engineError}
                  </Notice>
                ) : !engineReady || engineLoading ? (
                  <div className="analysis-loading" role="status">
                    <LoaderCircle size={15} className="spin" /> Stockfish is finding tactics at depth {depth}…
                  </div>
                ) : tacticsReport ? (
                  <>
                    <p className="analysis-insight-summary">{tacticsReport.summary}</p>
                    {tacticsReport.motifs.length > 0 && (
                      <ul className="analysis-motif-list">
                        {tacticsReport.motifs.map((motif, index) => (
                          <li key={`${motif.kind}-${index}`} className={`tactics-motif is-${motif.kind}`}>
                            <strong>{motif.title}:</strong> {motif.detail}
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : null}
              </section>

              <section className="analysis-insight-section">
                <span className="eyebrow">Key principles</span>
                {gamePrinciples.length === 0 ? (
                  <p className="analysis-muted">Play a move or load a PGN game to see the principles used during the game.</p>
                ) : (
                  <>
                    {currentMovePrinciple && (
                      <p className="analysis-principle-current">
                        <span>Move</span>
                        <strong>{currentMovePrinciple.san}</strong>
                        <Badge tone="blue">{currentMovePrinciple.label}</Badge>
                      </p>
                    )}
                    <ul className="analysis-principle-list">
                      {uniquePrinciples.map((item) => (
                        <li key={item.principle}>
                          <span>{item.label}</span>
                          <strong>{item.count} {item.count === 1 ? 'move' : 'moves'}</strong>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {topMoveInsights.some((candidate) => candidate.principle) && (
                  <div className="analysis-next-principles">
                    <span className="eyebrow">Top move principles</span>
                    <div className="analysis-principle-chips">
                      {topMoveInsights.map((candidate) =>
                        candidate.principle ? (
                          <Badge key={candidate.uci} tone="blue">
                            {candidate.san}: {CHESS_PRINCIPLE_LABEL[candidate.principle]}
                          </Badge>
                        ) : null,
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </Card>
        </div>

        <aside className="play-side">
          <Card className="moves-card analysis-moves-card">
            <CardHeader
              icon={<History size={18} />}
              title="Moves"
              subtitle="Click a move to jump to that position. Right-click a move to add a symbol."
            />
            <div className="moves-opening">
              <span className="moves-opening-label">Opening</span>
              <strong>
                {opening
                  ? opening.name
                  : safePly === 0 && baseFen === START_FEN
                    ? 'Waiting for the first move'
                    : 'Opening not in the table yet'}
              </strong>
              {opening && <span className="eco-code">{opening.eco}</span>}
            </div>
            {line.san.length === 0 ? (
              <p className="moves-empty">No moves yet. Play a move on the board or load a FEN or PGN.</p>
            ) : (
              <div className="moves-list">
                {pairs.map((pair) => (
                  <div className="move-row" key={pair.no}>
                    <span className="move-no">{pair.no}.</span>
                    {pair.white ? (
                      <button
                        type="button"
                        className={`move-san ${safePly === pair.white.idx ? 'is-active' : ''}`}
                        onClick={() => setViewPly(pair.white!.idx)}
                        onContextMenu={(e) => openNotationMenu(e, pair.white!.idx, `${pair.no}. ${pair.white!.san}`)}
                      >
                        {pair.white.san}
                        {!annotationsHidden && annotations[pair.white.idx] && (
                          <span className="move-annotation" style={{ color: annotationColor(annotations[pair.white.idx]) }}>
                            {annotations[pair.white.idx]}
                          </span>
                        )}
                      </button>
                    ) : (
                      <span className="move-san is-empty">…</span>
                    )}
                    {pair.black ? (
                      <button
                        type="button"
                        className={`move-san ${safePly === pair.black.idx ? 'is-active' : ''}`}
                        onClick={() => setViewPly(pair.black!.idx)}
                        onContextMenu={(e) => openNotationMenu(e, pair.black!.idx, `${pair.no}... ${pair.black!.san}`)}
                      >
                        {pair.black.san}
                        {!annotationsHidden && annotations[pair.black.idx] && (
                          <span className="move-annotation" style={{ color: annotationColor(annotations[pair.black.idx]) }}>
                            {annotations[pair.black.idx]}
                          </span>
                        )}
                      </button>
                    ) : (
                      <span className="move-san is-empty" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="analysis-engine-card">
            <CardHeader
              icon={<Cpu size={18} />}
              title="Stockfish 19"
              subtitle={engineOn ? `Board evaluation at depth ${depth}` : 'Engine is off'}
              action={
                <div className="analysis-engine-actions">
                  <select
                    className="analysis-depth-select"
                    value={depth}
                    onChange={(e) => setDepth(Number(e.target.value))}
                    disabled={!engineOn}
                    aria-label="Engine depth"
                  >
                    {ENGINE_DEPTHS.map((d) => (
                      <option key={d} value={d}>Depth {d}</option>
                    ))}
                  </select>
                  <Button
                    variant={engineOn ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-pressed={engineOn}
                    onClick={() => setEngineOn((v) => !v)}
                  >
                    {engineOn ? 'Engine on' : 'Engine off'}
                  </Button>
                </div>
              }
            />
            {!engineOn ? (
              <p className="analysis-muted">Turn the engine on to see the evaluation, the best lines and the tools.</p>
            ) : engineError ? (
              <Notice tone="error" icon={<TriangleAlert size={16} />}>
                <strong>Engine error:</strong> {engineError}
              </Notice>
            ) : !engineReady || engineLoading ? (
              <div className="analysis-loading" role="status">
                <LoaderCircle size={15} className="spin" /> Stockfish is analysing this position at depth {depth}…
              </div>
            ) : engine?.terminal ? (
              <p className="analysis-muted">Game over: {engine.terminal}. There are no engine lines.</p>
            ) : engineCandidates.length === 0 ? (
              <p className="analysis-muted">Stockfish did not return a line for this position.</p>
            ) : (
              <div className="analysis-eval-row">
                <div className="analysis-eval-big">{evalLabel}</div>
                <div className="analysis-eval-meta">
                  <strong>{formatEval(whiteCp ?? 0)} for White</strong>
                  <span>Depth {depth} · {engineCandidates.length} line{engineCandidates.length === 1 ? '' : 's'} · evaluations from White&apos;s side</span>
                </div>
              </div>
            )}
          </Card>

          <Card className="analysis-tools-card">
            <CardHeader
              icon={<Lightbulb size={18} />}
              title="Tools"
              subtitle="They use the position shown on the board."
            />
            <div className="analysis-tool-buttons" role="group" aria-label="Analysis tools">
              <Button
                variant={tool === 'refute' ? 'secondary' : 'ghost'}
                className="analysis-tool-btn"
                aria-pressed={tool === 'refute'}
                onClick={() => setTool((t) => (t === 'refute' ? 'none' : 'refute'))}
              >
                <Swords size={15} /> Refutation finder
              </Button>
              <Button
                variant={tool === 'plan' ? 'secondary' : 'ghost'}
                className="analysis-tool-btn"
                aria-pressed={tool === 'plan'}
                onClick={() => setTool((t) => (t === 'plan' ? 'none' : 'plan'))}
              >
                <Lightbulb size={15} /> Tactics planner
              </Button>
            </div>
            {tool !== 'none' && (
              <div className="analysis-tool-result">
                {!engineOn ? (
                  <p className="analysis-muted">Turn the engine on to use this tool.</p>
                ) : engineError ? (
                  <Notice tone="error" icon={<TriangleAlert size={16} />}>
                    <strong>Engine error:</strong> {engineError}
                  </Notice>
                ) : !engineReady || engineLoading ? (
                  <div className="analysis-loading" role="status">
                    <LoaderCircle size={15} className="spin" /> Stockfish is checking this position at depth {depth}…
                  </div>
                ) : tool === 'refute' && refutation ? (
                  <RefutationView report={refutation} onPlay={(uci) => applyUciFromView(uci)} />
                ) : tool === 'plan' && plan ? (
                  <TacticsPlanView plan={plan} onPlay={(uci) => applyUciFromView(uci)} />
                ) : null}
              </div>
            )}
          </Card>

          <Card className="repertoire-card">
            <CardHeader
              icon={<Bookmark size={18} />}
              title="Repertoire"
              subtitle="Saved positions. Select one to load it on the board, study it and add more moves."
              action={<Badge tone="neutral">{repertoire.length} saved</Badge>}
            />
            {repertoire.length === 0 ? (
              <p className="analysis-muted">
                No saved positions yet. Use “Save to repertoire” under the board to keep the position shown here.
              </p>
            ) : (
              <>
                <div className="repertoire-controls">
                  <label className="repertoire-sort">
                    <span>Sort by</span>
                    <select
                      value={repertoireSort}
                      onChange={(e) => setRepertoireSort(e.target.value as RepertoireSort)}
                      aria-label="Sort repertoire"
                    >
                      <option value="recent">Newest first</option>
                      <option value="oldest">Oldest first</option>
                      <option value="name">Name A–Z</option>
                      <option value="bookmarked">Bookmarked first</option>
                    </select>
                  </label>
                  <label className="repertoire-filter">
                    <input
                      type="checkbox"
                      checked={bookmarkedOnly}
                      onChange={(e) => setBookmarkedOnly(e.target.checked)}
                    />
                    Bookmarked only
                  </label>
                </div>
                {visibleRepertoire.length === 0 ? (
                  <p className="analysis-muted">No bookmarked positions yet. Select the star on a position to bookmark it.</p>
                ) : (
                  <div className="repertoire-list">
                    {visibleRepertoire.map((entry) => (
                      <div className={`repertoire-item ${entry.bookmarked ? 'is-bookmarked' : ''}`} key={entry.id}>
                        {editingId === entry.id ? (
                          <div className="repertoire-edit-row">
                            <input
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              maxLength={80}
                              aria-label="Repertoire name"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitRename();
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                            />
                            <Button variant="primary" size="sm" onClick={commitRename} disabled={!editName.trim()}>
                              Save
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="repertoire-main"
                              onClick={() => loadRepertoireEntry(entry)}
                              title="Load this position on the board"
                            >
                              <span className="repertoire-name">
                                {entry.bookmarked && <Star size={13} fill="currentColor" aria-hidden="true" />}
                                {entry.name}
                              </span>
                              <span className="repertoire-meta">
                                {entry.opening ? `${entry.opening}${entry.eco ? ` (${entry.eco})` : ''}` : 'Custom position'} ·{' '}
                                {entry.historyUcis.length} {entry.historyUcis.length === 1 ? 'move' : 'moves'}
                              </span>
                            </button>
                            <div className="repertoire-item-actions">
                              <Button
                                variant="ghost"
                                size="sm"
                                className={`repertoire-icon ${entry.bookmarked ? 'is-on' : ''}`}
                                onClick={() => toggleBookmark(entry)}
                                aria-pressed={entry.bookmarked}
                                aria-label={entry.bookmarked ? `Remove bookmark from ${entry.name}` : `Bookmark ${entry.name}`}
                                title={entry.bookmarked ? 'Remove bookmark' : 'Bookmark this position'}
                              >
                                <Star size={15} fill={entry.bookmarked ? 'currentColor' : 'none'} />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="repertoire-icon"
                                onClick={() => startRename(entry)}
                                aria-label={`Rename ${entry.name}`}
                                title="Rename"
                              >
                                <Pencil size={14} />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="repertoire-icon repertoire-icon-danger"
                                onClick={() => deleteRepertoireEntry(entry)}
                                aria-label={`Delete ${entry.name}`}
                                title="Delete"
                              >
                                <Trash2 size={14} />
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </Card>

          <Card className="historical-card">
            <CardHeader
              icon={<Landmark size={18} />}
              title="Historical games"
              subtitle="Seven famous games. Select one to load its moves on the board and study it."
            />
            <div className="historical-list">
              {HISTORICAL_GAMES.map((game) => (
                <button
                  type="button"
                  key={game.id}
                  className="historical-item"
                  onClick={() => loadHistoricalGame(game)}
                  title={`Load ${game.title} on the board`}
                >
                  <span className="historical-item-head">
                    <strong>{game.title}</strong>
                    <span
                      className={`historical-result is-${game.result === '1-0' ? 'white' : game.result === '0-1' ? 'black' : 'draw'}`}
                    >
                      {game.result}
                    </span>
                  </span>
                  <span className="historical-players">
                    {game.white} vs {game.black} · {game.year}
                  </span>
                  <span className="historical-note">{game.note}</span>
                  <span className="historical-key">Key move: {game.keyMove}</span>
                </button>
              ))}
            </div>
          </Card>
        </aside>
      </div>

      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save to repertoire"
        subtitle="Keep this position with its move line. You can load it again, study it and play new moves from here."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSaveOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={saveRepertoirePosition} disabled={!saveName.trim()}>
              <Bookmark size={15} /> Save position
            </Button>
          </>
        }
      >
        <label className="field">
          <span>Repertoire name</span>
          <input
            type="text"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder="e.g. Italian Game, main line"
            maxLength={80}
            autoFocus
            onKeyDown={(e) => e.key === 'Enter' && saveRepertoirePosition()}
          />
        </label>
        <label className="repertoire-bookmark-toggle">
          <input
            type="checkbox"
            checked={saveBookmarked}
            onChange={(e) => setSaveBookmarked(e.target.checked)}
          />
          <Star size={14} fill={saveBookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
          <span>Bookmark this repertoire position</span>
        </label>
        <div className="repertoire-save-summary">
          <span>
            <strong>Opening:</strong>{' '}
            {opening
              ? `${opening.name}${opening.eco ? ` (${opening.eco})` : ''}`
              : safePly === 0 && baseFen === START_FEN
                ? 'Starting position'
                : 'Custom position'}
          </span>
          <span>
            <strong>Board:</strong> {sideName} to move · {safePly} {safePly === 1 ? 'move' : 'moves'} in the line
          </span>
          <code>{displayFen}</code>
        </div>
      </Modal>

      {notationMenu &&
        createPortal(
          <div
            className="notation-menu"
            style={{ left: notationMenu.x, top: notationMenu.y }}
            role="dialog"
            aria-label={`Annotation symbols for ${notationMenu.label}`}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="notation-menu-title">
              Annotate <strong>{notationMenu.label}</strong>
            </div>
            <div className="notation-menu-grid" role="group" aria-label="Annotation symbols">
              {NOTATION_SYMBOLS.map((item) => {
                const active = annotations[notationMenu.ply] === item.symbol;
                return (
                  <button
                    key={item.symbol}
                    type="button"
                    className={`notation-symbol ${active ? 'is-active' : ''}`}
                    style={{ color: item.color }}
                    title={item.label}
                    aria-label={item.label}
                    aria-pressed={active}
                    onClick={() => {
                      setAnnotations((prev) => toggleAnnotation(prev, notationMenu.ply, item.symbol));
                      setNotationMenu(null);
                    }}
                  >
                    {item.symbol}
                  </button>
                );
              })}
            </div>
            <div className="notation-menu-sep" />
            <button
              type="button"
              className="notation-menu-action"
              disabled={!annotations[notationMenu.ply]}
              onClick={() => {
                setAnnotations((prev) => {
                  const next = { ...prev };
                  delete next[notationMenu.ply];
                  return next;
                });
                setNotationMenu(null);
              }}
            >
              Remove symbol from this move
            </button>
            <button
              type="button"
              className="notation-menu-action"
              onClick={() => {
                setAnnotationsHidden((v) => !v);
                setNotationMenu(null);
              }}
            >
              {annotationsHidden ? 'Show all annotations' : 'Hide all annotations'}
            </button>
            <button
              type="button"
              className="notation-menu-action"
              disabled={Object.keys(annotations).length === 0}
              onClick={() => {
                setAnnotations({});
                setAnnotationsHidden(false);
                setNotationMenu(null);
              }}
            >
              Clear all annotations
            </button>
          </div>,
          document.body,
        )}

      <Modal
        open={!!pendingPromotion}
        onClose={() => setPendingPromotion(null)}
        title="Promote the pawn"
        subtitle="Choose the piece. The move is not played until you pick one."
        size="sm"
      >
        <div className="promotion-grid">
          {(['q', 'r', 'b', 'n'] as const).map((p) => (
            <button type="button" key={p} className="promotion-choice" onClick={() => choosePromotion(p)}>
              <PieceIcon type={p} color={sideToMove} size={64} />
              <span>{p === 'q' ? 'Queen' : p === 'r' ? 'Rook' : p === 'b' ? 'Bishop' : 'Knight'}</span>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
