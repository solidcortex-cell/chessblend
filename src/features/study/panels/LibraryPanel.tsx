import { useMemo, useState } from 'react';
import { HISTORICAL_GAMES } from '../../../data/historicalGames';
import { plural } from '../../../lib/labels';
import { sortRepertoire, type RepertoireEntry, type RepertoireSort } from '../../../lib/repertoire';
import { DrawArrowIcon, StarIcon, StarOffIcon, TrashIcon } from '../../../components/icons';
import { Button, IconButton } from '../../../components/ui';
import { useApp } from '../../../state/AppContext';
import { fromFamous, type LoadedGame } from '../loadedGame';

type Shown = RepertoireSort | 'starred';

export function LibraryPanel({ onOpen }: { onOpen: (game: LoadedGame, ply?: number) => void }) {
  const { repertoire } = useApp();
  const [shown, setShown] = useState<Shown>('recent');
  const saved = useMemo(() => (shown === 'starred' ? sortRepertoire(repertoire, 'recent').filter((e) => e.bookmarked) : sortRepertoire(repertoire, shown)), [repertoire, shown]);
  return (
    <div className="stack">
      <section>
        <div className="row library-head">
          <h3>Your positions</h3>
          {repertoire.length > 1 && (
            <select className="push library-sort" aria-label="Show positions" value={shown} onChange={(e) => setShown(e.target.value as Shown)}>
              <option value="recent">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">By name</option>
              <option value="bookmarked">Starred first</option>
              <option value="starred">Only starred</option>
            </select>
          )}
        </div>
        {repertoire.length === 0 && <p className="muted">Press Save under the board to keep a position here.</p>}
        {repertoire.length > 0 && saved.length === 0 && <p className="muted">You haven’t starred any yet.</p>}
        <ul>{saved.map((entry) => <SavedRow key={entry.id} entry={entry} onOpen={onOpen} />)}</ul>
      </section>
      <section>
        <h3 className="library-head">Famous games</h3>
        <ul>
          {HISTORICAL_GAMES.map((game) => (
            <li key={game.id} className="library-row">
              <button type="button" onClick={() => onOpen(fromFamous(game))}>
                <strong>{game.title}</strong>
                <span className="muted">{`${game.white} against ${game.black}, ${game.year}`}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function SavedRow({ entry, onOpen }: { entry: RepertoireEntry; onOpen: (game: LoadedGame, ply?: number) => void }) {
  const { updatePosition, removePosition, pushToast } = useApp();
  const [draft, setDraft] = useState<string | null>(null);
  if (draft !== null) {
    const save = () => {
      if (!draft.trim()) return;
      updatePosition(entry.id, { name: draft });
      setDraft(null);
    };
    return (
      <li className="library-row">
        <input className="input" autoFocus aria-label="New name" maxLength={80} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setDraft(null); }} />
        <Button size="small" onClick={save}>Save</Button>
      </li>
    );
  }
  const open = () => onOpen({ baseFen: entry.baseFen, ucis: entry.historyUcis, title: entry.name, detail: entry.opening, orientation: 'w' }, entry.historyUcis.length);
  return (
    <li className="library-row">
      <button type="button" onClick={open}>
        <strong>{entry.name}</strong>
        <span className="muted">{entry.opening && entry.opening !== entry.name ? `${entry.opening}, ` : ''}{plural(Math.ceil(entry.historyUcis.length / 2), 'move')}</span>
      </button>
      <IconButton label={entry.bookmarked ? `Unstar ${entry.name}` : `Star ${entry.name}`} className="btn-small" onClick={() => updatePosition(entry.id, { bookmarked: !entry.bookmarked })}>{entry.bookmarked ? <StarIcon size={20} /> : <StarOffIcon size={20} />}</IconButton>
      <IconButton label={`Rename ${entry.name}`} className="btn-small" onClick={() => setDraft(entry.name)}><DrawArrowIcon size={20} /></IconButton>
      <IconButton label={`Delete ${entry.name}`} className="btn-small" onClick={() => { removePosition(entry.id); pushToast(`Deleted ${entry.name}.`); }}><TrashIcon size={20} /></IconButton>
    </li>
  );
}
