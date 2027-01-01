import type { Dispatch, SetStateAction } from 'react';
import {
  Bot,
  Eraser,
  Flag,
  FlipVertical2,
  Info,
  Lightbulb,
  LoaderCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AccuracyToggle } from '../../components/AccuracyMeter';
import { EvalSymbolsToggle, EvalToggle, PositionFactorsToggle } from '../../components/BoardEval';
import { Button } from '../../components/ui';
import { SpecialAnimationsControl } from '../../components/SpecialAnimationsControl';
import type { SpecialAnimationKind } from '../../lib/specialAnimations';
import type { LegendBot } from '../../data/legends';
import type { TopHint } from '../../lib/topMoves';
import {
  BOARD_ZOOM_MAX,
  BOARD_ZOOM_MIN,
  boardZoomPercent,
  type PlayState,
} from './playCore';

export interface PlayUnderboardProps {
  setFlipped: Dispatch<SetStateAction<boolean>>;
  showEval: boolean;
  setShowEval: Dispatch<SetStateAction<boolean>>;
  positionFactors: boolean;
  onTogglePositionFactors: () => void;
  evalSymbols: boolean;
  onToggleEvalSymbols: () => void;
  accuracyMeters: boolean;
  onToggleAccuracyMeters: () => void;
  specialAnimations: boolean;
  onToggleSpecialAnimations: () => void;
  exampleStatus: string | null;
  onPlayExample: (kind: SpecialAnimationKind) => void;
  onStopExample: () => void;
  legend: LegendBot | null;
  showTopMoves: boolean;
  setShowTopMoves: Dispatch<SetStateAction<boolean>>;
  hintForFen: TopHint | null;
  hintLoading: boolean;
  clearHint: () => void;
  requestHint: () => void;
  canHint: boolean;
  customBotMove: boolean;
  toggleCustomBotMove: () => void;
  selfPlay: boolean;
  state: PlayState;
  activeViewPly: number | null;
  setClearMarksKey: Dispatch<SetStateAction<number>>;
  resign: () => void;
  botName: string;
  live: boolean;
  hintError: string | null;
  setCustomBotMove: Dispatch<SetStateAction<boolean>>;
  boardZoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
}

export function PlayUnderboard(props: PlayUnderboardProps) {
  const {
    setFlipped,
    showEval,
    setShowEval,
    positionFactors,
    onTogglePositionFactors,
    evalSymbols,
    onToggleEvalSymbols,
    accuracyMeters,
    onToggleAccuracyMeters,
    specialAnimations,
    onToggleSpecialAnimations,
    exampleStatus,
    onPlayExample,
    onStopExample,
    legend,
    showTopMoves,
    setShowTopMoves,
    hintForFen,
    hintLoading,
    clearHint,
    requestHint,
    canHint,
    customBotMove,
    toggleCustomBotMove,
    selfPlay,
    state,
    activeViewPly,
    setClearMarksKey,
    resign,
    botName,
    live,
    hintError,
    setCustomBotMove,
    boardZoom,
    onZoomIn,
    onZoomOut,
    onResetZoom,
  } = props;
  const zoomPercent = boardZoomPercent(boardZoom);
  return (
    <>
            <div className="play-underboard">
              <div className="play-tools">
                <Button variant="ghost" size="sm" onClick={() => setFlipped((f) => !f)}>
                  <FlipVertical2 size={15} /> Flip board
                </Button>
                <div className="board-zoom" role="group" aria-label="Board zoom">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={onZoomOut}
                    disabled={boardZoom <= BOARD_ZOOM_MIN}
                    aria-label="Zoom out"
                    title="Zoom out"
                  >
                    <ZoomOut size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="board-zoom-value"
                    onClick={onResetZoom}
                    aria-label={`Board zoom ${zoomPercent} percent. Reset to 100 percent.`}
                    title="Reset board zoom to 100%"
                  >
                    {zoomPercent}%
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={onZoomIn}
                    disabled={boardZoom >= BOARD_ZOOM_MAX}
                    aria-label="Zoom in"
                    title="Zoom in"
                  >
                    <ZoomIn size={15} aria-hidden="true" />
                  </button>
                </div>
                <EvalToggle showEval={showEval} onToggle={() => setShowEval((v) => !v)} />
                <PositionFactorsToggle show={positionFactors} onToggle={onTogglePositionFactors} />
                <EvalSymbolsToggle show={evalSymbols} onToggle={onToggleEvalSymbols} />
                <AccuracyToggle show={accuracyMeters} onToggle={onToggleAccuracyMeters} />
                <SpecialAnimationsControl
                  specialAnimations={specialAnimations}
                  onToggleSpecialAnimations={onToggleSpecialAnimations}
                  exampleStatus={exampleStatus}
                  onPlayExample={onPlayExample}
                  onStopExample={onStopExample}
                />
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
                {selfPlay
                  ? 'Drag or tap to move either side. Hold right-click and drag to draw an arrow. Click an empty square to highlight it. Right-click the board to clear arrows and highlights.'
                  : 'Drag or tap to move. On the bot’s turn, drag your piece to queue a premove. Hold right-click and drag to draw an arrow. Click an empty square to highlight it. Right-click the board to clear arrows and highlights.'}
              </span>
              {hintForFen && canHint && (
                <span className="hint-note" role="status">
                  <Lightbulb size={14} /> Hint: move the {hintForFen.piece} on {hintForFen.from}.
                </span>
              )}
              {hintError && <span className="hint-error" role="alert">{hintError}</span>}
              {!selfPlay && customBotMove && state.status === 'playing' && (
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
    </>
  );
}
