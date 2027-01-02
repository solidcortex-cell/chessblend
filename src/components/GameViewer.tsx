import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Chess } from 'chess.js';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FlipVertical2,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react';
import type { Color, StoredGame } from '../types';
import { formatDate, formatEval, moveToUci, replayMoves, uciToMove } from '../lib/chess';
import { CHESS_PRINCIPLE_LABEL, buildTacticalSequence, describeBrilliantMove, type TacticalSequenceStep } from '../lib/explain';
import { getReckless } from '../lib/engine';
import { evalBarWhitePercent, evalForWhite } from '../lib/analysis';
import { classifyOpening } from '../lib/openings';
import { qualityMarkerFor } from '../lib/moveQuality';
import { buildPositionFactors } from '../lib/positionFactors';
import { reviewClassesForReplay, type ReviewClass } from '../lib/review';
import { annotationColor, boardMarkersForAnnotations, type AnnotationMap } from '../lib/annotations';
import { NotationMenu } from '../pages/analysis-board/NotationMenu';
import type { NotationMenuState } from '../pages/analysis-board/types';
import { Board, type BoardMarker } from './Board';
import { EvalBar, EvalToggle, PositionFactors, PositionFactorsToggle, useBoardEval } from './BoardEval';
import { Badge, Button, Modal, PlatformBadge, ResultPill } from './ui';

const CLASS_LABEL: Record<ReviewClass, string> = {
  book: 'Book',
  brilliant: 'Brilliant',
  great: 'Great',
  best: 'Best',
  tricky: 'Tricky',
  excellent: 'Excellent',
  inaccuracy: 'Inaccuracy',
  miss: 'Miss',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

const CLASS_TONE: Record<ReviewClass, 'green' | 'blue' | 'neutral' | 'amber' | 'red' | 'purple'> = {
  book: 'blue',
  brilliant: 'purple',
  great: 'green',
  best: 'green',
  tricky: 'amber',
  excellent: 'green',
  inaccuracy: 'amber',
  miss: 'amber',
  mistake: 'red',
  blunder: 'red',
};

export function GameViewer({
  game,
  onClose,
  title,
  initialPly = null,
  brilliantPly = null,
}: {
  game: StoredGame | null;
  onClose: () => void;
  title?: string;
  /** 1-based ply to show when the game opens. Null opens at the start. */
  initialPly?: number | null;
  /** 1-based ply of a brilliant move. The "!!" marker shows when this ply is on the board. */
  brilliantPly?: number | null;
}) {
  const [ply, setPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [showArrow, setShowArrow] = useState(true);
  const [showEval, setShowEval] = useState(true);
  const [showPositionFactors, setShowPositionFactors] = useState(true);
  const [showSequence, setShowSequence] = useState(false);
  const [annotations, setAnnotations] = useState<AnnotationMap>({});
  const [annotationsHidden, setAnnotationsHidden] = useState(false);
  const [notationMenu, setNotationMenu] = useState<NotationMenuState | null>(null);
  const [sequence, setSequence] = useState<TacticalSequenceStep[] | null>(null);
  const [sequenceLoading, setSequenceLoading] = useState(false);
  const [sequenceError, setSequenceError] = useState<string | null>(null);
  const [sequenceTerminal, setSequenceTerminal] = useState(false);
  const [sequenceIndex, setSequenceIndex] = useState<number | null>(null);
  const [sequenceDepth, setSequenceDepth] = useState<number | null>(null);
  const sequenceRequestRef = useRef(0);
  const sequenceKeyRef = useRef<string>('');

  const replay = useMemo(() => {
    if (!game) return null;
    try {
      return replayMoves(game.moves, game.startFen);
    } catch {
      return null;
    }
  }, [game]);

  const openingInfo = useMemo(
    () => (replay ? classifyOpening(replay.moves.map((m) => m.san), game?.startFen) : null),
    [replay, game?.startFen],
  );

  // Review grade for every move (book, great, blunder, ...) for the piece overlay.
  const reviewClasses = useMemo(
    () => (game?.analysis && replay ? reviewClassesForReplay(game.analysis, replay) : {}),
    [game, replay],
  );

  const brilliantIdx =
    brilliantPly && brilliantPly > 0 && replay && brilliantPly <= replay.moves.length ? brilliantPly : null;
  const brilliantMove = brilliantIdx && replay ? replay.moves[brilliantIdx - 1] : null;
  const brilliantBeforeFen = brilliantIdx && replay ? replay.positions[brilliantIdx - 1] : null;
  const brilliantUci = brilliantIdx && brilliantMove ? moveToUci(brilliantMove) : null;
  const total = replay?.moves.length ?? 0;
  const recordId = game?.recordId;
  useEffect(() => {
    const start = Math.max(0, Math.min(initialPly ?? 0, game?.moves.length ?? 0));
    setPly(start);
    setPlaying(false);
    setFlipped(game?.playerColor === 'b');
    setShowEval(true);
    setShowPositionFactors(true);
    setShowSequence(false);
    setSequence(null);
    setSequenceLoading(false);
    setSequenceError(null);
    setSequenceTerminal(false);
    setSequenceIndex(null);
    setSequenceDepth(null);
    setAnnotations({});
    setAnnotationsHidden(false);
    setNotationMenu(null);
    sequenceRequestRef.current += 1;
    sequenceKeyRef.current = '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordId, brilliantPly]);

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

  useEffect(() => {
    if (!playing || !game) return;
    const timer = window.setInterval(() => {
      setPly((p) => {
        if (p >= total) {
          setPlaying(false);
          return p;
        }
        return p + 1;
      });
    }, 700);
    return () => window.clearInterval(timer);
  }, [playing, total, game]);

  useEffect(() => {
    if (ply > total) setPly(total);
  }, [total, ply]);

  const sequenceActive = !!showSequence && !!sequence && sequenceIndex !== null;
  const safeSequenceIndex = sequence && sequenceIndex !== null ? Math.max(0, Math.min(sequenceIndex, sequence.length)) : 0;
  const sequenceFen = sequenceActive && sequence
    ? safeSequenceIndex === 0
      ? brilliantBeforeFen ?? replay?.positions[0] ?? ''
      : sequence[safeSequenceIndex - 1].fenAfter
    : null;
  const sequenceLastMove = sequenceActive && sequence && safeSequenceIndex > 0
    ? { from: sequence[safeSequenceIndex - 1].from, to: sequence[safeSequenceIndex - 1].to }
    : null;
  const viewerFen = sequenceFen ?? (replay ? replay.positions[Math.min(ply, total)] : '');
  const storedEvalCp =
    game?.analysis && replay && !sequenceActive && ply < game.analysis.evals.length
      ? evalForWhite(game.analysis.evals[ply], viewerFen.split(' ')[1] === 'b' ? 'b' : 'w')
      : null;
  const liveEval = useBoardEval(viewerFen, !!game && !!replay && storedEvalCp === null);
  const positionFactors = useMemo(() => buildPositionFactors(viewerFen).factors, [viewerFen]);

  if (!game || !replay) return null;
  const fen = viewerFen;
  const lastMove = sequenceActive && sequence ? sequenceLastMove : ply > 0 ? replay.moves[ply - 1] : null;
  const orientation = flipped ? 'b' : 'w';
  const startMovingColor: Color = replay.startFen.split(' ')[1] === 'b' ? 'b' : 'w';
  const movingColor: Color = sequenceActive
    ? safeSequenceIndex > 0 && sequence
      ? sequence[safeSequenceIndex - 1].color
      : startMovingColor
    : ply > 0 && replay.moves[ply - 1]
      ? replay.moves[ply - 1].color
      : startMovingColor;
  const sideToMove = fen.split(' ')[1] === 'b' ? 'Black' : 'White';
  const brilliantLabel = brilliantIdx && brilliantMove
    ? `${Math.floor((brilliantIdx - 1) / 2) + 1}${(brilliantIdx - 1) % 2 === 0 ? '.' : '…'} ${brilliantMove.san}!!`
    : null;
  const showBrilliant =
    brilliantIdx !== null &&
    !!brilliantMove &&
    ((sequenceActive && safeSequenceIndex === 1) || (!sequenceActive && ply === brilliantIdx));
  const lastAssessment =
    ply > 0 && game.analysis ? game.analysis.assessments[movingColor].find((a) => a.ply === ply - 1) : null;
  // Show a quality badge over the played piece while stepping through the game.
  const plyClass: ReviewClass | undefined = sequenceActive
    ? safeSequenceIndex === 1
      ? 'brilliant'
      : undefined
    : showBrilliant
      ? 'brilliant'
      : reviewClasses[ply];
  const activeMarkerTone = plyClass;
  const activeMarker = qualityMarkerFor(activeMarkerTone);
  const markers: BoardMarker[] =
    lastMove && activeMarker && activeMarkerTone
      ? [
          {
            square: lastMove.to,
            label: activeMarker.label,
            color: activeMarker.color,
            tone: activeMarkerTone,
          },
        ]
      : [];
  const annotationMarkers = boardMarkersForAnnotations(annotations, replay.ucis, ply, annotationsHidden);
  const reviewDimmedSquares = markers.length && lastMove ? [lastMove.to] : [];
  const bestUci = game.analysis?.bestMoves[ply] ?? '';
  const gameArrows =
    showArrow && bestUci && bestUci.length >= 4 && ply < total
      ? [{ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), color: '#f7d36b' }]
      : [];
  const nextSequenceStep = sequenceActive && sequence ? sequence[safeSequenceIndex] ?? null : null;
  const arrows = nextSequenceStep
    ? [{ from: nextSequenceStep.from, to: nextSequenceStep.to, color: '#f7d36b' }]
    : sequenceActive
      ? []
      : gameArrows;
  const shownEvalCp = storedEvalCp ?? liveEval.cpForWhite;
  const evalLabel = shownEvalCp === null ? '…' : formatEval(shownEvalCp);
  const evalPct = shownEvalCp === null ? 50 : evalBarWhitePercent(shownEvalCp);
  const whiteOnTop = orientation === 'b';

  // Explanation for a brilliant move that the viewer opens.
  const brilliantColor = brilliantMove ? brilliantMove.color : null;
  const brilliantAssess =
    brilliantIdx && brilliantColor && game.analysis
      ? game.analysis.assessments[brilliantColor].find((a) => a.ply === brilliantIdx - 1) ?? null
      : null;
  const showSequenceOnBoard = (index: number | null) => {
    setPlaying(false);
    setSequenceIndex(index);
  };

  const loadSequence = () => {
    if (!brilliantIdx || !brilliantBeforeFen || !brilliantUci) return;
    const key = `${game.recordId}:${brilliantIdx}`;
    if (sequence && sequenceKeyRef.current === key) {
      setShowSequence(true);
      setSequenceIndex(1);
      setPlaying(false);
      return;
    }
    sequenceKeyRef.current = key;
    const requestId = ++sequenceRequestRef.current;
    setShowSequence(true);
    setSequenceLoading(true);
    setSequenceError(null);
    setSequence(null);
    setSequenceTerminal(false);
    setSequenceDepth(null);
    setSequenceIndex(null);
    setPlaying(false);
    try {
      const after = new Chess(brilliantBeforeFen);
      after.move(uciToMove(brilliantUci));
      const fenAfterBrilliant = after.fen();
      const baseSteps = buildTacticalSequence({ fenBefore: brilliantBeforeFen, uci: brilliantUci, ply: brilliantIdx });
      if (!baseSteps) throw new Error('The brilliant move could not be replayed.');
      if (after.isGameOver()) {
        setSequence(baseSteps);
        setSequenceTerminal(true);
        setSequenceIndex(1);
        setSequenceLoading(false);
        return;
      }
      const depth = 14;
      getReckless()
        .analyze(fenAfterBrilliant, { depth, multipv: 1 })
        .then((result) => {
          if (sequenceRequestRef.current !== requestId) return;
          const line = result.lines[0];
          const continuation = line?.pv?.length
            ? line.pv
            : result.bestMove && result.bestMove !== '(none)'
              ? [result.bestMove]
              : [];
          const steps = buildTacticalSequence({
            fenBefore: brilliantBeforeFen,
            uci: brilliantUci,
            ply: brilliantIdx,
            continuation,
          });
          setSequence(steps ?? baseSteps);
          setSequenceDepth(result.lines[0]?.depth ?? depth);
          try {
            const last = steps?.[steps.length - 1];
            setSequenceTerminal(!!last && new Chess(last.fenAfter).isGameOver());
          } catch {
            setSequenceTerminal(false);
          }
          setSequenceIndex(1);
          setSequenceLoading(false);
        })
        .catch((err: unknown) => {
          if (sequenceRequestRef.current !== requestId) return;
          setSequence(baseSteps);
          setSequenceIndex(1);
          setSequenceLoading(false);
          setSequenceError(err instanceof Error ? err.message : 'Reckless could not build the sequence.');
        });
    } catch (err) {
      if (sequenceRequestRef.current !== requestId) return;
      setSequenceError(err instanceof Error ? err.message : 'The sequence could not be built.');
      setSequenceLoading(false);
    }
  };

  const toggleSequence = () => {
    if (showSequence) {
      setShowSequence(false);
      setSequenceIndex(null);
      return;
    }
    loadSequence();
  };
  const brilliantExplanation =
    brilliantIdx && brilliantBeforeFen && brilliantUci
      ? describeBrilliantMove({
          fenBefore: brilliantBeforeFen,
          uci: brilliantUci,
          ply: brilliantIdx,
          evalBefore:
            brilliantAssess?.evalBefore ??
            (game.analysis && brilliantIdx - 1 < game.analysis.evals.length ? game.analysis.evals[brilliantIdx - 1] : null),
          evalAfter:
            brilliantAssess?.evalAfter ??
            (game.analysis && brilliantIdx < game.analysis.evals.length ? -game.analysis.evals[brilliantIdx] : null),
          cpl: brilliantAssess?.cpl ?? 0,
          depth: brilliantAssess ? game.analysis?.depth ?? null : null,
        })
      : null;

  const movePairsMap = new Map<
    number,
    { no: number; white?: { san: string; idx: number; bang?: boolean }; black?: { san: string; idx: number; bang?: boolean } }
  >();
  for (let i = 0; i < total; i++) {
    const no = Math.floor(i / 2) + 1;
    let pair = movePairsMap.get(no);
    if (!pair) {
      pair = { no };
      movePairsMap.set(no, pair);
    }
    const entry = {
      san: replay.moves[i].san,
      idx: i + 1,
      bang: brilliantIdx === i + 1,
    };
    if (i % 2 === 0) pair.white = entry;
    else pair.black = entry;
  }
  const movePairs = [...movePairsMap.values()].sort((a, b) => a.no - b.no);
  const openNotationMenu = (e: MouseEvent, targetPly: number, label: string) => {
    e.preventDefault();
    const menuWidth = 232;
    const menuHeight = 390;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    setNotationMenu({ x, y, ply: targetPly, label });
  };
  const annotationBadge = (targetPly: number) => {
    if (annotationsHidden || !annotations[targetPly]) return null;
    return (
      <span className="move-annotation" style={{ color: annotationColor(annotations[targetPly]) }}>
        {annotations[targetPly]}
      </span>
    );
  };

  return (
    <Modal
      open={!!game}
      onClose={onClose}
      title={title || `${game.opponent || 'Game'} · ${game.playerColor === 'w' ? 'White' : 'Black'}`}
      subtitle={
        <span className="viewer-subtitle">
          <PlatformBadge platform={game.platform} small />
          <span>{game.opening || 'Unclassified opening'}</span>
          <span>{formatDate(game.date || 0)}</span>
          <span>{game.timeControl || 'Time control unknown'}</span>
        </span>
      }
      size="xl"
    >
      <div className="viewer-layout">
        <div className="viewer-board-col">
          <div className={`play-board-main${showEval ? ' has-eval' : ''}${showPositionFactors ? ' has-factors' : ''}`}>
            {showEval && (
              <EvalBar
                label={evalLabel}
                pct={evalPct}
                whiteOnTop={whiteOnTop}
                title={storedEvalCp !== null ? "Reckless evaluation from White's view" : "Live Reckless evaluation from White's view"}
              />
            )}
            {showPositionFactors && <PositionFactors factors={positionFactors} />}
            <div className="play-board-canvas">
              <Board
                fen={fen}
                orientation={orientation}
                lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
                coordinates
                animations
                interactive={false}
                size="viewer"
                arrows={arrows}
                markers={[...markers, ...annotationMarkers]}
                dimmedSquares={reviewDimmedSquares}
                resetKey={game.recordId}
              />
            </div>
          </div>
          <div className="viewer-controls">
            <Button variant="ghost" size="icon" className="nav-arrow-btn" onClick={() => { setSequenceIndex(null); setPly(0); }} aria-label="First move" disabled={ply === 0 && !sequenceActive}>
              <ChevronsLeft size={24} />
            </Button>
            <Button variant="ghost" size="icon" className="nav-arrow-btn" onClick={() => { setSequenceIndex(null); setPly((p) => Math.max(0, p - 1)); }} aria-label="Previous move" disabled={ply === 0 && !sequenceActive}>
              <ChevronLeft size={24} />
            </Button>
            <Button
              variant="primary"
              size="icon"
              className="nav-arrow-btn"
              onClick={() => {
                setSequenceIndex(null);
                if (ply >= total) setPly(0);
                setPlaying((p) => !p);
              }}
              aria-label={playing ? 'Pause replay' : 'Play replay'}
            >
              {playing ? <Pause size={24} /> : <Play size={24} />}
            </Button>
            <Button variant="ghost" size="icon" className="nav-arrow-btn" onClick={() => { setSequenceIndex(null); setPly((p) => Math.min(total, p + 1)); }} aria-label="Next move" disabled={ply === total && !sequenceActive}>
              <ChevronRight size={24} />
            </Button>
            <Button variant="ghost" size="icon" className="nav-arrow-btn" onClick={() => { setSequenceIndex(null); setPly(total); }} aria-label="Last move" disabled={ply === total && !sequenceActive}>
              <ChevronsRight size={24} />
            </Button>
            <span className="viewer-ply">
              {sequenceActive && sequence ? `Sequence ${safeSequenceIndex} / ${sequence.length}` : `${ply} / ${total}`}
            </span>
            <div className="viewer-controls-spacer" />
            <EvalToggle showEval={showEval} onToggle={() => setShowEval((value) => !value)} />
            <PositionFactorsToggle show={showPositionFactors} onToggle={() => setShowPositionFactors((value) => !value)} />
            <Button variant={showArrow ? 'secondary' : 'ghost'} size="sm" onClick={() => setShowArrow((s) => !s)} title="Toggle Reckless best-move arrow">
              Best-move arrow
            </Button>
            <Button variant="ghost" size="icon" className="nav-arrow-btn" onClick={() => setFlipped((f) => !f)} aria-label="Flip board">
              <FlipVertical2 size={24} />
            </Button>
          </div>
        </div>

        <div className="viewer-side">
          <div className="viewer-meta">
            <div className="viewer-meta-row">
              <ResultPill result={game.result} />
              <Badge tone="neutral">{sideToMove} to move</Badge>
              {showBrilliant && brilliantLabel && <Badge tone="purple">!! {brilliantLabel}</Badge>}
              {!showBrilliant && plyClass && <Badge tone={CLASS_TONE[plyClass]}>{CLASS_LABEL[plyClass]}</Badge>}
              {lastAssessment && lastAssessment.cpl > 0 && <Badge tone="neutral">−{Math.round(lastAssessment.cpl)} cp</Badge>}
              {shownEvalCp !== null && <Badge tone="neutral">Eval {formatEval(shownEvalCp)}</Badge>}
            </div>
            <div className="viewer-meta-line">
              <span>{game.timeClass}</span>
              <span>{game.termination.replace('_', ' ')}</span>
              {game.url && (
                <a href={game.url} target="_blank" rel="noreferrer noopener">
                  Original game ↗
                </a>
              )}
            </div>
            {brilliantLabel && (
              <p className="viewer-note viewer-note-brilliant">
                {showBrilliant
                  ? `Brilliant move ${brilliantLabel}. The "!!" marker sits above the piece that made the move.`
                  : `Opened at brilliant move ${brilliantLabel}. Step to that move to see the "!!" marker above the piece.`}
              </p>
            )}
            {!game.analysis && (
              <p className="viewer-note">This game has not been engine-analyzed yet. The evaluation bar uses live Reckless; best-move arrows appear after background analysis.</p>
            )}
          </div>

          {brilliantLabel && brilliantExplanation && (
            <div className="viewer-brilliant-card" aria-label="Brilliant move explanation">
              <div className="viewer-brilliant-head">
                <span className="viewer-brilliant-title">
                  <Sparkles size={15} /> Brilliant move {brilliantExplanation.moveLabel}
                </span>
                <Button
                  variant={showSequence ? 'secondary' : 'primary'}
                  size="sm"
                  onClick={toggleSequence}
                  aria-expanded={showSequence}
                  disabled={sequenceLoading}
                >
                  <Play size={13} /> {sequenceLoading ? 'Finding sequence…' : showSequence ? 'Hide sequence' : 'Show sequence'}
                </Button>
              </div>
              <div className="viewer-brilliant-head">
                <Badge tone="blue" title="Chess principle this move follows">
                  Principle: {CHESS_PRINCIPLE_LABEL[brilliantExplanation.principle]}
                </Badge>
              </div>
              <p className="viewer-brilliant-text">
                <strong>What happens:</strong> {brilliantExplanation.surface}
              </p>
              <p className="viewer-brilliant-text">
                <strong>Why it is brilliant:</strong> {brilliantExplanation.why}
              </p>
              {brilliantExplanation.engine && (
                <p className="viewer-brilliant-engine">{brilliantExplanation.engine}</p>
              )}
              {showSequence && (
                <div className="viewer-sequence" role="region" aria-label="Tactical sequence">
                  {sequenceLoading && (
                    <p className="viewer-sequence-note">Reckless is building the tactical sequence…</p>
                  )}
                  {sequenceError && <p className="viewer-sequence-error">{sequenceError}</p>}
                  {sequence && sequence.length > 0 && (
                    <>
                      <div className="viewer-sequence-head">
                        <strong>{`Best play after ${brilliantExplanation.moveLabel}`}</strong>
                        {sequenceDepth && <span>{`Reckless · depth ${sequenceDepth}`}</span>}
                      </div>
                      <ol className="viewer-sequence-line">
                        {sequence.map((step, i) => (
                          <li key={`${step.ply}-${step.uci}`}>
                            <button
                              type="button"
                              className={`viewer-sequence-move${sequenceActive && safeSequenceIndex === i + 1 ? ' is-active' : ''}`}
                              onClick={() => showSequenceOnBoard(i + 1)}
                              title={`Show the position after ${step.label}`}
                            >
                              {step.label}
                              {i === 0 && <sup className="viewer-bang">!!</sup>}
                            </button>
                          </li>
                        ))}
                      </ol>
                      <div className="viewer-sequence-controls">
                        <Button variant="ghost" size="sm" onClick={() => showSequenceOnBoard(Math.max(0, safeSequenceIndex - 1))} disabled={!sequenceActive || safeSequenceIndex <= 0}>
                          <ChevronLeft size={14} /> Previous
                        </Button>
                        <span className="viewer-ply">
                          {sequenceActive ? `Sequence ${safeSequenceIndex} / ${sequence.length}` : 'Game view'}
                        </span>
                        <Button variant="ghost" size="sm" onClick={() => showSequenceOnBoard(Math.min(sequence.length, safeSequenceIndex + 1))} disabled={!sequenceActive || safeSequenceIndex >= sequence.length}>
                          Next <ChevronRight size={14} />
                        </Button>
                        {sequenceActive && (
                          <Button variant="secondary" size="sm" onClick={() => setSequenceIndex(null)}>
                            Back to game
                          </Button>
                        )}
                      </div>
                      <p className="viewer-sequence-note">
                        {sequenceTerminal
                          ? 'The line reaches a finished position. Click any move to step through it on the board.'
                          : 'This is Reckless’s main line from the position after the sacrifice. Click any move to show it on the board; the arrow points to the next move.'}
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="viewer-moves" aria-label="Move list" translate="no">
            <div className="moves-opening">
              <span className="moves-opening-label">Opening</span>
              <strong>{game.opening || openingInfo?.name || 'Unclassified opening'}</strong>
              {(game.eco || openingInfo?.eco) && <span className="eco-code">{game.eco || openingInfo?.eco}</span>}
            </div>
            <>
                {movePairs.length === 0 && <div className="viewer-empty">No moves.</div>}
                {movePairs.map((pair) => (
                  <div className="viewer-move-row" key={pair.no}>
                    <span className="viewer-move-no">{pair.no}.</span>
                    {pair.white ? (
                      <button
                        type="button"
                        className={`viewer-san ${ply === pair.white.idx ? 'is-active' : ''}`}
                        onClick={() => {
                          setPlaying(false);
                          setSequenceIndex(null);
                          setPly(pair.white!.idx);
                        }}
                        onContextMenu={(e) => openNotationMenu(e, pair.white!.idx, `${pair.no}. ${pair.white!.san}`)}
                      >
                        {pair.white.san}
                        {annotationBadge(pair.white!.idx)}
                        {pair.white.bang && <sup className="viewer-bang">!!</sup>}
                      </button>
                    ) : (
                      <span />
                    )}
                    {pair.black ? (
                      <button
                        type="button"
                        className={`viewer-san ${ply === pair.black.idx ? 'is-active' : ''}`}
                        onClick={() => {
                          setPlaying(false);
                          setSequenceIndex(null);
                          setPly(pair.black!.idx);
                        }}
                        onContextMenu={(e) => openNotationMenu(e, pair.black!.idx, `${pair.no}… ${pair.black!.san}`)}
                      >
                        {pair.black.san}
                        {annotationBadge(pair.black!.idx)}
                        {pair.black.bang && <sup className="viewer-bang">!!</sup>}
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
              </>
          </div>
        </div>
      </div>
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
    </Modal>
  );
}
