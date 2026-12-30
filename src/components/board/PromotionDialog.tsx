import type { BoardAppearance, Color } from '../../types';
import { Dialog } from '../ui';
import { PieceIcon } from './Pieces';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
const CHOICES: [PromotionPiece, string][] = [['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['n', 'Knight']];

export function PromotionDialog({ open, color, theme, onPick, onClose }: {
  open: boolean;
  color: Color;
  theme: BoardAppearance['pieceTheme'];
  onPick: (piece: PromotionPiece) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Your pawn becomes a…">
      <div className="promote">
        {CHOICES.map(([piece, name]) => (
          <button key={piece} type="button" onClick={() => onPick(piece)}>
            <PieceIcon type={piece} color={color} theme={theme} size={64} />
            {name}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
