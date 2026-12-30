import type { Dispatch, SetStateAction } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Bot,
  Eraser,
  Flag,
  FlipVertical2,
  Highlighter,
  Info,
  Lightbulb,
  LoaderCircle,
} from 'lucide-react';
import { Button } from '../../components/ui';
import type { AnnotationTool } from '../../components/Board';
import type { LegendBot } from '../../data/legends';
import type { TopHint } from '../../lib/topMoves';
import type { PlayState } from './playCore';

export interface PlayUnderboardProps {
  setFlipped: Dispatch<SetStateAction<boolean>>;
  showEval: boolean;
  setShowEval: Dispatch<SetStateAction<boolean>>;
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
  state: PlayState;
  activeViewPly: number | null;
  annotationTool: AnnotationTool;
  setAnnotationTool: Dispatch<SetStateAction<AnnotationTool>>;
  setClearMarksKey: Dispatch<SetStateAction<number>>;
  resign: () => void;
  botName: string;
  live: boolean;
  hintError: string | null;
  setCustomBotMove: Dispatch<SetStateAction<boolean>>;
}

export function PlayUnderboard(props: PlayUnderboardProps) {
  const {
    setFlipped,
    showEval,
    setShowEval,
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
    state,
    activeViewPly,
    annotationTool,
    setAnnotationTool,
    setClearMarksKey,
    resign,
    botName,
    live,
    hintError,
    setCustomBotMove,
  } = props;
  return (
    <>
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
    </>
  );
}
