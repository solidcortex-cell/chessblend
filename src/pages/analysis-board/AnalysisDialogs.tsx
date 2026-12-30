import { Bookmark, Star } from 'lucide-react';
import type { Color } from '../../types';
import { PieceIcon } from '../../components/Pieces';
import { Button, Modal } from '../../components/ui';

export interface SaveRepertoireDialogProps {
  open: boolean;
  onClose: () => void;
  name: string;
  onNameChange: (value: string) => void;
  bookmarked: boolean;
  onBookmarkedChange: (checked: boolean) => void;
  onSave: () => void;
  openingLabel: string;
  sideName: string;
  safePly: number;
  displayFen: string;
}

export function SaveRepertoireDialog({
  open,
  onClose,
  name,
  onNameChange,
  bookmarked,
  onBookmarkedChange,
  onSave,
  openingLabel,
  sideName,
  safePly,
  displayFen,
}: SaveRepertoireDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Save to repertoire"
      subtitle="Keep this position with its move line. You can load it again, study it and play new moves from here."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onSave} disabled={!name.trim()}>
            <Bookmark size={15} /> Save position
          </Button>
        </>
      }
    >
      <label className="field">
        <span>Repertoire name</span>
        <input
          type="text"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="e.g. Italian Game, main line"
          maxLength={80}
          autoFocus
          onKeyDown={(e) => e.key === 'Enter' && onSave()}
        />
      </label>
      <label className="repertoire-bookmark-toggle">
        <input
          type="checkbox"
          checked={bookmarked}
          onChange={(e) => onBookmarkedChange(e.target.checked)}
        />
        <Star size={14} fill={bookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
        <span>Bookmark this repertoire position</span>
      </label>
      <div className="repertoire-save-summary">
        <span>
          <strong>Opening:</strong>{' '}
          {openingLabel}
        </span>
        <span>
          <strong>Board:</strong> {sideName} to move · {safePly} {safePly === 1 ? 'move' : 'moves'} in the line
        </span>
        <code>{displayFen}</code>
      </div>
    </Modal>
  );
}

export interface PromotionDialogProps {
  open: boolean;
  onClose: () => void;
  onChoose: (piece: 'q' | 'r' | 'b' | 'n') => void;
  sideToMove: Color;
}

export function PromotionDialog({ open, onClose, onChoose, sideToMove }: PromotionDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Promote the pawn"
      subtitle="Choose the piece. The move is not played until you pick one."
      size="sm"
    >
      <div className="promotion-grid">
        {(['q', 'r', 'b', 'n'] as const).map((p) => (
          <button type="button" key={p} className="promotion-choice" onClick={() => onChoose(p)}>
            <PieceIcon type={p} color={sideToMove} size={64} />
            <span>{p === 'q' ? 'Queen' : p === 'r' ? 'Rook' : p === 'b' ? 'Bishop' : 'Knight'}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
