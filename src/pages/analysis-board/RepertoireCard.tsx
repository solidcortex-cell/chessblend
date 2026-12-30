import { Bookmark, Pencil, Star, Trash2 } from 'lucide-react';
import type { RepertoireEntry, RepertoireSort } from '../../lib/repertoire';
import { Badge, Button, Card, CardHeader } from '../../components/ui';

export interface RepertoireCardProps {
  repertoireCount: number;
  visibleRepertoire: RepertoireEntry[];
  repertoireSort: RepertoireSort;
  onSortChange: (sort: RepertoireSort) => void;
  bookmarkedOnly: boolean;
  onBookmarkedOnlyChange: (checked: boolean) => void;
  editingId: string | null;
  editName: string;
  onEditNameChange: (value: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onLoadEntry: (entry: RepertoireEntry) => void;
  onToggleBookmark: (entry: RepertoireEntry) => void;
  onStartRename: (entry: RepertoireEntry) => void;
  onDelete: (entry: RepertoireEntry) => void;
}

export function RepertoireCard({
  repertoireCount,
  visibleRepertoire,
  repertoireSort,
  onSortChange,
  bookmarkedOnly,
  onBookmarkedOnlyChange,
  editingId,
  editName,
  onEditNameChange,
  onCommitRename,
  onCancelRename,
  onLoadEntry,
  onToggleBookmark,
  onStartRename,
  onDelete,
}: RepertoireCardProps) {
  return (
    <Card className="repertoire-card">
      <CardHeader
        icon={<Bookmark size={18} />}
        title="Repertoire"
        subtitle="Saved positions. Select one to load it on the board, study it and add more moves."
        action={<Badge tone="neutral">{repertoireCount} saved</Badge>}
      />
      {repertoireCount === 0 ? (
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
                onChange={(e) => onSortChange(e.target.value as RepertoireSort)}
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
                onChange={(e) => onBookmarkedOnlyChange(e.target.checked)}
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
                        onChange={(e) => onEditNameChange(e.target.value)}
                        maxLength={80}
                        aria-label="Repertoire name"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onCommitRename();
                          if (e.key === 'Escape') onCancelRename();
                        }}
                      />
                      <Button variant="primary" size="sm" onClick={onCommitRename} disabled={!editName.trim()}>
                        Save
                      </Button>
                      <Button variant="ghost" size="sm" onClick={onCancelRename}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="repertoire-main"
                        onClick={() => onLoadEntry(entry)}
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
                          onClick={() => onToggleBookmark(entry)}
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
                          onClick={() => onStartRename(entry)}
                          aria-label={`Rename ${entry.name}`}
                          title="Rename"
                        >
                          <Pencil size={14} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="repertoire-icon repertoire-icon-danger"
                          onClick={() => onDelete(entry)}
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
  );
}
