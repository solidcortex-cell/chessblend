import { useEffect, useMemo, useState } from 'react';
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
import type { StoredGame } from '../types';
import { formatDate, formatEval, moveToUci, replayMoves } from '../lib/chess';
import { CHESS_PRINCIPLE_LABEL, describeBrilliantMove } from '../lib/explain';
import { evalBarWhitePercent, evalForWhite } from '../lib/analysis';
import { classifyOpening } from '../lib/openings';
import { qualityMarkerFor } from '../lib/moveQuality';
import { buildPositionFactors } from '../lib/positionFactors';
import { reviewClassesForReplay, type ReviewClass } from '../lib/review';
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

  const total = replay?.moves.length ?? 0;
  const recordId = game?.recordId;
  useEffect(() => {
    const start = Math.max(0, Math.min(initialPly ?? 0, game?.moves.length ?? 0));
    setPly(start);
    setPlaying(false);
    setFlipped(game?.playerColor === 'b');
    setShowEval(true);
    setShowPositionFactors(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordId]);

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

  const viewerFen = replay ? replay.positions[Math.min(ply, total)] : '';
  const storedEvalCp =
    game?.analysis && replay && ply < game.analysis.evals.length
      ? evalForWhite(game.analysis.evals[ply], viewerFen.split(' ')[1] === 'b' ? 'b' : 'w')
      : null;
  const liveEval = useBoardEval(viewerFen, !!game && !!replay && storedEvalCp === null);
  const positionFactors = useMemo(() => buildPositionFactors(viewerFen).factors, [viewerFen]);

  if (!game || !replay) return null;
  const fen = viewerFen;
  const lastMove = ply > 0 ? replay.moves[ply - 1] : null;
  const orientation = flipped ? 'b' : 'w';
  const movingColor = lastMove ? lastMove.color : replay.startFen.split(' ')[1] === 'b' ? 'b' : 'w';
  const sideToMove = fen.split(' ')[1] === 'b' ? 'Black' : 'White';
  const brilliantIdx = brilliantPly && brilliantPly > 0 && brilliantPly <= total ? brilliantPly : null;
  const brilliantMove = brilliantIdx ? replay.moves[brilliantIdx - 1] : null;
  const brilliantLabel = brilliantIdx && brilliantMove
    ? `${Math.floor((brilliantIdx - 1) / 2) + 1}${(brilliantIdx - 1) % 2 === 0 ? '.' : '…'} ${brilliantMove.san}!!`
    : null;
  const showBrilliant = brilliantIdx !== null && ply === brilliantIdx;
  const lastAssessment =
    ply > 0 && game.analysis ? game.analysis.assessments[movingColor].find((a) => a.ply === ply - 1) : null;
  // Show a quality badge over the played piece while stepping through the game.
  const plyClass: ReviewClass | undefined = showBrilliant ? 'brilliant' : reviewClasses[ply];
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
  const reviewDimmedSquares = markers.length && lastMove ? [lastMove.to] : [];
  const bestUci = game.analysis?.bestMoves[ply] ?? '';
  const arrows =
    showArrow && bestUci && bestUci.length >= 4 && ply < total
      ? [{ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), color: '#f7d36b' }]
      : [];
  const shownEvalCp = storedEvalCp ?? liveEval.cpForWhite;
  const evalLabel = shownEvalCp === null ? '…' : formatEval(shownEvalCp);
  const evalPct = shownEvalCp === null ? 50 : evalBarWhitePercent(shownEvalCp);
  const whiteOnTop = orientation === 'b';

  // Explanation and full sequence for a brilliant move that the viewer opens.
  const brilliantColor = brilliantMove ? brilliantMove.color : null;
  const brilliantAssess =
    brilliantIdx && brilliantColor && game.analysis
      ? game.analysis.assessments[brilliantColor].find((a) => a.ply === brilliantIdx - 1) ?? null
      : null;
  const brilliantBeforeFen = brilliantIdx ? replay.positions[brilliantIdx - 1] : null;
  const brilliantUci = brilliantIdx && brilliantMove ? moveToUci(brilliantMove) : null;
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
  const brilliantSequence = brilliantIdx
    ? replay.moves
        .slice(brilliantIdx - 1)
        .map((m, i) => {
          const idx = brilliantIdx - 1 + i;
          const num = Math.floor(idx / 2) + 1;
          const san = idx === brilliantIdx - 1 ? `${m.san}!!` : m.san;
          return idx % 2 === 0 ? `${num}. ${san}` : san;
        })
        .join(' ')
    : '';

  const playBrilliantSequence = () => {
    if (!brilliantIdx) return;
    setPly(Math.max(0, brilliantIdx - 1));
    setPlaying(true);
  };

  const movePairs: { no: number; white?: { san: string; idx: number }; black?: { san: string; idx: number } }[] = [];
  for (let i = 0; i < total; i += 2) {
    movePairs.push({
      no: Math.floor(i / 2) + 1,
      white: replay.moves[i] ? { san: replay.moves[i].san, idx: i + 1 } : undefined,
      black: replay.moves[i + 1] ? { san: replay.moves[i + 1].san, idx: i + 2 } : undefined,
    });
  }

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
                title={storedEvalCp !== null ? "Stockfish 19 evaluation from White's view" : "Live Stockfish evaluation from White's view"}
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
                markers={markers}
                dimmedSquares={reviewDimmedSquares}
                resetKey={game.recordId}
              />
            </div>
          </div>
          <div className="viewer-controls">
            <Button variant="ghost" size="icon" onClick={() => setPly(0)} aria-label="First move" disabled={ply === 0}>
              <ChevronsLeft size={18} />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setPly((p) => Math.max(0, p - 1))} aria-label="Previous move" disabled={ply === 0}>
              <ChevronLeft size={18} />
            </Button>
            <Button
              variant="primary"
              size="icon"
              onClick={() => {
                if (ply >= total) setPly(0);
                setPlaying((p) => !p);
              }}
              aria-label={playing ? 'Pause replay' : 'Play replay'}
            >
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setPly((p) => Math.min(total, p + 1))} aria-label="Next move" disabled={ply === total}>
              <ChevronRight size={18} />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setPly(total)} aria-label="Last move" disabled={ply === total}>
              <ChevronsRight size={18} />
            </Button>
            <span className="viewer-ply">
              {ply} / {total}
            </span>
            <div className="viewer-controls-spacer" />
            <EvalToggle showEval={showEval} onToggle={() => setShowEval((value) => !value)} />
            <PositionFactorsToggle show={showPositionFactors} onToggle={() => setShowPositionFactors((value) => !value)} />
            <Button variant={showArrow ? 'secondary' : 'ghost'} size="sm" onClick={() => setShowArrow((s) => !s)} title="Toggle Stockfish best-move arrow">
              Best-move arrow
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setFlipped((f) => !f)} aria-label="Flip board">
              <FlipVertical2 size={18} />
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
                  : `Opened at brilliant move ${brilliantLabel}. Step back to replay it and see the "!!" marker above the piece.`}
              </p>
            )}
            {!game.analysis && (
              <p className="viewer-note">This game has not been engine-analyzed yet. The evaluation bar uses live Stockfish; best-move arrows appear after background analysis.</p>
            )}
          </div>

          {brilliantLabel && brilliantExplanation && (
            <div className="viewer-brilliant-card" aria-label="Brilliant move explanation">
              <div className="viewer-brilliant-head">
                <span className="viewer-brilliant-title">
                  <Sparkles size={15} /> Brilliant move {brilliantExplanation.moveLabel}
                  <Badge tone="blue" title="Chess principle this move follows">
                    Principle: {CHESS_PRINCIPLE_LABEL[brilliantExplanation.principle]}
                  </Badge>
                </span>
                <Button variant="secondary" size="sm" onClick={playBrilliantSequence} title="Play the game from the position before the brilliant move to the end">
                  <Play size={13} /> Play full sequence
                </Button>
              </div>
              <p className="viewer-brilliant-text">
                <strong>Why it is brilliant:</strong> {brilliantExplanation.why}
              </p>
              <p className="viewer-brilliant-text">
                <strong>What happens:</strong> {brilliantExplanation.surface}
              </p>
              {brilliantExplanation.engine && (
                <p className="viewer-brilliant-engine">{brilliantExplanation.engine}</p>
              )}
              {brilliantSequence && (
                <div className="viewer-brilliant-seq-wrap">
                  <span className="viewer-brilliant-seq-label">Full sequence from the brilliant move</span>
                  <p className="viewer-brilliant-seq">{brilliantSequence}</p>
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
                      setPly(pair.white!.idx);
                    }}
                  >
                    {pair.white.san}
                    {brilliantIdx === pair.white.idx && <sup className="viewer-bang">!!</sup>}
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
                      setPly(pair.black!.idx);
                    }}
                  >
                    {pair.black.san}
                    {brilliantIdx === pair.black.idx && <sup className="viewer-bang">!!</sup>}
                  </button>
                ) : (
                  <span />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
