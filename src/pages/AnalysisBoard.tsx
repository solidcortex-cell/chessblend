import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Cpu } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { HistoricalGame } from '../data/historicalGames';
import { historicalGameUcis } from '../lib/historical';
import {
  boardMarkersForAnnotations,
  pruneAnnotations,
  type AnnotationMap,
} from '../lib/annotations';
import { buildRepertoireEntry, sortRepertoire, type RepertoireEntry, type RepertoireSort } from '../lib/repertoire';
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
import { getStockfish } from '../lib/engine';
import { classifyOpening } from '../lib/openings';
import { buildCandidateLines, buildRefutationReport, buildTacticsPlan } from '../lib/analysisBoard';
import { AnalysisInputError, parseAnalysisInput } from '../lib/analysisInput';
import { buildTacticsFinder } from '../lib/tacticsFinder';
import { CHESS_PRINCIPLE_LABEL, principleForMove, type ChessPrinciple } from '../lib/explain';
import type { AnnotationTool } from '../components/Board';
import { Badge } from '../components/ui';
import { BoardCard } from './analysis-board/BoardCard';
import { MovesCard } from './analysis-board/MovesCard';
import { StockfishCard, ToolsCard } from './analysis-board/EngineCards';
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
  const [tool, setTool] = useState<AnalysisTool>('none');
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

  const pairs: MovePair[] = [];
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
            evalLabel={evalLabel}
            whiteOnTop={whiteOnTop}
            evalPct={evalPct}
            arrows={arrows}
            boardMarkers={boardMarkers}
            annotationTool={annotationTool}
            coordinates={settings.coordinates}
            animations={settings.animations}
            baseFen={baseFen}
            clearMarksKey={clearMarksKey}
            onBoardMove={handleBoardMove}
            onViewPly={setViewPly}
            onFlip={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
            onReset={resetBoard}
            onAnnotationToolChange={setAnnotationTool}
            onClearMarks={() => setClearMarksKey((k) => k + 1)}
            onOpenSaveModal={openSaveModal}
            loadInput={loadInput}
            onLoadInputChange={setLoadInput}
            loadError={loadError}
            onLoadErrorChange={setLoadError}
            onApplyAnalysisInput={applyAnalysisInput}
            pgnFileRef={pgnFileRef}
            onLoadPgnFile={loadPgnFile}
          />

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
          <MovesCard
            opening={opening}
            baseFen={baseFen}
            safePly={safePly}
            hasMoves={line.san.length > 0}
            pairs={pairs}
            annotations={annotations}
            annotationsHidden={annotationsHidden}
            onSelectPly={setViewPly}
            onOpenNotationMenu={openNotationMenu}
          />

          <StockfishCard
            engineOn={engineOn}
            onToggleEngine={() => setEngineOn((v) => !v)}
            depth={depth}
            onDepthChange={setDepth}
            engineError={engineError}
            engineReady={engineReady}
            engineLoading={engineLoading}
            terminal={engine?.terminal}
            engineCandidates={engineCandidates}
            evalLabel={evalLabel}
            whiteCp={whiteCp}
          />

          <ToolsCard
            tool={tool}
            onToolChange={setTool}
            engineOn={engineOn}
            engineError={engineError}
            engineReady={engineReady}
            engineLoading={engineLoading}
            depth={depth}
            refutation={refutation}
            plan={plan}
            onPlayUci={applyUciFromView}
          />

          <RepertoireCard
            repertoireCount={repertoire.length}
            visibleRepertoire={visibleRepertoire}
            repertoireSort={repertoireSort}
            onSortChange={setRepertoireSort}
            bookmarkedOnly={bookmarkedOnly}
            onBookmarkedOnlyChange={setBookmarkedOnly}
            editingId={editingId}
            editName={editName}
            onEditNameChange={setEditName}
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
        name={saveName}
        onNameChange={setSaveName}
        bookmarked={saveBookmarked}
        onBookmarkedChange={setSaveBookmarked}
        onSave={saveRepertoirePosition}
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
