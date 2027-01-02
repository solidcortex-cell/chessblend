import { Bookmark, Star } from 'lucide-react';
import type { Color } from '../../types';
import { PieceIcon } from '../../components/Pieces';
import { Button, Modal } from '../../components/ui';
import { REPERTOIRE_LABEL_MAX, REPERTOIRE_MAX_LABELS } from '../../lib/repertoire';

export interface SaveRepertoireDialogProps {
  open: boolean;
  onClose: () => void;
  mode?: 'position' | 'sequence';
  name: string;
  onNameChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
  labels: string;
  onLabelsChange: (value: string) => void;
  categories?: string[];
  bookmarked: boolean;
  onBookmarkedChange: (checked: boolean) => void;
  onSave: () => void;
  openingLabel: string;
  sideName: string;
  safePly: number;
  displayFen: string;
  sequenceSan?: string | null;
}

export function SaveRepertoireDialog({
  open,
  onClose,
  mode = 'position',
  name,
  onNameChange,
  category,
  onCategoryChange,
  labels,
  onLabelsChange,
  categories = [],
  bookmarked,
  onBookmarkedChange,
  onSave,
  openingLabel,
  sideName,
  safePly,
  displayFen,
  sequenceSan,
}: SaveRepertoireDialogProps) {
  const isSequence = mode === 'sequence';
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isSequence ? 'Save sequence to repertoire' : 'Save to repertoire'}
      subtitle={
        isSequence
          ? 'Keep this position and its tactic sequence. Load it from your repertoire later to step through the moves.'
          : 'Keep this position with its move line. You can load it again, study it and play new moves from here.'
      }
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onSave} disabled={!name.trim()}>
            <Bookmark size={15} /> {isSequence ? 'Save sequence' : 'Save position'}
          </Button>
        </>
      }
    >
      <label className="field">
        <span>{isSequence ? 'Sequence name' : 'Repertoire name'}</span>
        <input
          type="text"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={isSequence ? 'e.g. Qxf7 mate line' : 'e.g. Italian Game, main line'}
          maxLength={80}
          autoFocus
          onKeyDown={(e) => e.key === 'Enter' && onSave()}
        />
      </label>
      <div className="repertoire-dialog-row">
        <label className="field">
          <span>Category</span>
          <input
            type="text"
            value={category}
            onChange={(e) => onCategoryChange(e.target.value)}
            placeholder={isSequence ? 'Tactics' : 'Openings'}
            maxLength={40}
            list="repertoire-category-suggestions"
          />
          <datalist id="repertoire-category-suggestions">
            {categories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Labels</span>
          <input
            type="text"
            value={labels}
            onChange={(e) => onLabelsChange(e.target.value)}
            placeholder="e.g. fork, endgame"
            maxLength={REPERTOIRE_LABEL_MAX * REPERTOIRE_MAX_LABELS + 7}
          />
          <small className="field-hint">Separate labels with commas.</small>
        </label>
      </div>
      <label className="repertoire-bookmark-toggle">
        <input
          type="checkbox"
          checked={bookmarked}
          onChange={(e) => onBookmarkedChange(e.target.checked)}
        />
        <Star size={14} fill={bookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
        <span>{isSequence ? 'Bookmark this tactic sequence' : 'Bookmark this repertoire position'}</span>
      </label>
      <div className="repertoire-save-summary">
        <span>
          <strong>Opening:</strong>{' '}
          {openingLabel}
        </span>
        <span>
          <strong>Board:</strong> {sideName} to move · {safePly} {safePly === 1 ? 'move' : 'moves'} in the line
        </span>
        {isSequence && sequenceSan && (
          <span>
            <strong>Sequence:</strong> {sequenceSan}
          </span>
        )}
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
