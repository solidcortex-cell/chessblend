import { Bookmark, Pencil, Star, Trash2 } from 'lucide-react';
import type { RepertoireEntry, RepertoireSort } from '../../lib/repertoire';
import { formatPvSan } from '../../lib/analysisBoard';
import { Badge, Button, Card, CardHeader } from '../../components/ui';

export interface RepertoireCardProps {
  repertoireCount: number;
  visibleRepertoire: RepertoireEntry[];
  repertoireSort: RepertoireSort;
  onSortChange: (sort: RepertoireSort) => void;
  categories: string[];
  categoryFilter: string;
  onCategoryFilterChange: (category: string) => void;
  bookmarkedOnly: boolean;
  onBookmarkedOnlyChange: (checked: boolean) => void;
  editingId: string | null;
  editName: string;
  onEditNameChange: (value: string) => void;
  editCategory: string;
  onEditCategoryChange: (value: string) => void;
  editLabels: string;
  onEditLabelsChange: (value: string) => void;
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
  categories,
  categoryFilter,
  onCategoryFilterChange,
  bookmarkedOnly,
  onBookmarkedOnlyChange,
  editingId,
  editName,
  onEditNameChange,
  editCategory,
  onEditCategoryChange,
  editLabels,
  onEditLabelsChange,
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
        subtitle="Saved opening positions and tactic sequences. Load one to view it on the board, step through its moves and add more."
        action={<Badge tone="neutral">{repertoireCount} saved</Badge>}
      />
      {repertoireCount === 0 ? (
        <p className="analysis-muted">
          No saved positions yet. Use “Save to repertoire” under the board or “Save sequence” in the Tactics planner to keep it here.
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
            <label className="repertoire-sort">
              <span>Category</span>
              <select
                value={categoryFilter}
                onChange={(e) => onCategoryFilterChange(e.target.value)}
                aria-label="Filter repertoire by category"
              >
                <option value="all">All categories</option>
                {categories.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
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
            <p className="analysis-muted">
              {bookmarkedOnly
                ? 'No bookmarked entries in this view. Select the star on an entry to bookmark it.'
                : 'No saved entries in this category yet.'}
            </p>
          ) : (
            <div className="repertoire-list">
              {visibleRepertoire.map((entry) => {
                const sequenceText =
                  entry.kind === 'tactic' && entry.sequenceUcis.length > 0
                    ? formatPvSan(entry.fen, entry.sequenceUcis, 12)
                    : '';
                return (
                  <div className={`repertoire-item ${entry.bookmarked ? 'is-bookmarked' : ''}`} key={entry.id}>
                    {editingId === entry.id ? (
                      <div className="repertoire-edit-row">
                        <input
                          value={editName}
                          onChange={(e) => onEditNameChange(e.target.value)}
                          maxLength={80}
                          aria-label="Repertoire name"
                          placeholder="Name"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') onCommitRename();
                            if (e.key === 'Escape') onCancelRename();
                          }}
                        />
                        <input
                          value={editCategory}
                          onChange={(e) => onEditCategoryChange(e.target.value)}
                          maxLength={40}
                          aria-label="Repertoire category"
                          placeholder="Category"
                          list={`repertoire-edit-categories-${entry.id}`}
                        />
                        <datalist id={`repertoire-edit-categories-${entry.id}`}>
                          {categories.map((item) => (
                            <option key={item} value={item} />
                          ))}
                        </datalist>
                        <input
                          value={editLabels}
                          onChange={(e) => onEditLabelsChange(e.target.value)}
                          aria-label="Repertoire labels"
                          placeholder="Labels, comma separated"
                        />
                        <div className="repertoire-edit-actions">
                          <Button variant="primary" size="sm" onClick={onCommitRename} disabled={!editName.trim()}>
                            Save
                          </Button>
                          <Button variant="ghost" size="sm" onClick={onCancelRename}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="repertoire-main"
                          onClick={() => onLoadEntry(entry)}
                          title={entry.kind === 'tactic' ? 'Load this tactic sequence on the board' : 'Load this position on the board'}
                        >
                          <span className="repertoire-name">
                            {entry.bookmarked && <Star size={13} fill="currentColor" aria-hidden="true" />}
                            {entry.name}
                          </span>
                          <span className="repertoire-tags">
                            <span className={`repertoire-kind is-${entry.kind}`}>
                              {entry.kind === 'tactic' ? 'Tactic sequence' : 'Opening bookmark'}
                            </span>
                            <span className="repertoire-category">{entry.category}</span>
                            {entry.labels.map((label) => (
                              <span className="repertoire-label" key={label}>{label}</span>
                            ))}
                          </span>
                          <span className="repertoire-meta">
                            {entry.opening ? `${entry.opening}${entry.eco ? ` (${entry.eco})` : ''}` : 'Custom position'} ·{' '}
                            {entry.kind === 'tactic' && entry.sequenceUcis.length > 0
                              ? `${entry.sequenceUcis.length} ${entry.sequenceUcis.length === 1 ? 'move' : 'moves'} in the sequence`
                              : `${entry.historyUcis.length} ${entry.historyUcis.length === 1 ? 'move' : 'moves'}`}
                          </span>
                          {sequenceText && <span className="repertoire-sequence">{sequenceText}</span>}
                        </button>
                        <div className="repertoire-item-actions">
                          <Button
                            variant="ghost"
                            size="sm"
                            className={`repertoire-icon ${entry.bookmarked ? 'is-on' : ''}`}
                            onClick={() => onToggleBookmark(entry)}
                            aria-pressed={entry.bookmarked}
                            aria-label={entry.bookmarked ? `Remove bookmark from ${entry.name}` : `Bookmark ${entry.name}`}
                            title={entry.bookmarked ? 'Remove bookmark' : entry.kind === 'tactic' ? 'Bookmark this sequence' : 'Bookmark this position'}
                          >
                            <Star size={15} fill={entry.bookmarked ? 'currentColor' : 'none'} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="repertoire-icon"
                            onClick={() => onStartRename(entry)}
                            aria-label={`Edit ${entry.name}`}
                            title="Edit name, category and labels"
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
                );
              })}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
