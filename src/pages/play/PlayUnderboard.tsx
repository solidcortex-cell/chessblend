import type { Dispatch, SetStateAction } from 'react';
import { Bot, Flag, Info, Lightbulb } from 'lucide-react';
import { Button } from '../../components/ui';
import type { TopHint } from '../../lib/topMoves';
import type { PlayState } from './playCore';

export interface PlayUnderboardProps {
  hintForFen: TopHint | null;
  hintLoading: boolean;
  canHint: boolean;
  customBotMove: boolean;
  selfPlay: boolean;
  state: PlayState;
  resign: () => void;
  botName: string;
  live: boolean;
  hintError: string | null;
  setCustomBotMove: Dispatch<SetStateAction<boolean>>;
  canShowTopMoves?: boolean;
  showTopMoves?: boolean;
  onToggleTopMoves?: () => void;
}

/** Match actions and notes under the board. Options live in the right-side Tools list. */
export function PlayUnderboard(props: PlayUnderboardProps) {
  const {
    hintForFen,
    canHint,
    customBotMove,
    selfPlay,
    state,
    resign,
    botName,
    live,
    hintError,
    setCustomBotMove,
    canShowTopMoves = false,
    showTopMoves = false,
    onToggleTopMoves,
  } = props;
  return (
    <div className="play-underboard">
      <Button variant="danger" size="sm" className="resign-btn" onClick={resign} disabled={state.status !== 'playing'}>
        <Flag size={15} /> Resign
      </Button>
      {canShowTopMoves && onToggleTopMoves && (
        <Button
          variant={showTopMoves ? 'secondary' : 'ghost'}
          size="sm"
          className="top-moves-toggle"
          aria-pressed={showTopMoves}
          aria-controls="top-engine-moves-card"
          onClick={onToggleTopMoves}
          title={showTopMoves ? 'Hide the top engine moves' : 'Show the top engine moves next to the board'}
        >
          <Lightbulb size={14} /> {showTopMoves ? 'Hide top moves' : 'Top moves'}
        </Button>
      )}
      <span className="play-underboard-hint">
        <Info size={14} />{' '}
        {selfPlay
          ? 'Drag or tap to move either side. Hold right-click and drag to draw an arrow. Click an empty square to highlight it. Right-click the board to clear arrows and highlights. Right-click a move in Move history to add a marker such as brilliant or blunder.'
          : 'Drag or tap to move. On the bot’s turn, drag your piece to queue a premove. Hold right-click and drag to draw an arrow. Click an empty square to highlight it. Right-click the board to clear arrows and highlights. Right-click a move in Move history to add a marker such as brilliant or blunder.'}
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
  );
}
