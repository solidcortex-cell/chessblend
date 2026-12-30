import { useEffect, useState } from 'react';
import { buildRepertoireEntry } from '../../lib/repertoire';
import { useApp } from '../../state/AppContext';
import { Button, Dialog, Field, Switch } from '../../components/ui';
import type { StudyBoard } from './useStudyBoard';

export function SaveDialog({ open, onClose, board }: { open: boolean; onClose: () => void; board: StudyBoard }) {
  const { savePosition, pushToast } = useApp();
  const [name, setName] = useState('');
  const [starred, setStarred] = useState(false);
  const suggestion = board.opening?.name ?? board.loaded.title ?? 'My position';
  useEffect(() => {
    if (!open) return;
    setName(suggestion);
    setStarred(false);
  }, [open, suggestion]);
  const save = () => {
    const title = name.trim();
    if (!title) return;
    savePosition(buildRepertoireEntry({
      name: title, fen: board.fen, baseFen: board.loaded.baseFen, historyUcis: board.ucis.slice(0, board.ply),
      opening: board.opening?.name ?? null, eco: board.opening?.eco ?? null, bookmarked: starred,
    }));
    pushToast(`Saved ${title} to your library.`, 'success');
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title="Save this position" footer={<Button look="main" disabled={!name.trim()} onClick={save}>Save</Button>}>
      <Field label="Name">
        <input className="input" autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      </Field>
      <Switch label="Add a star" checked={starred} onChange={setStarred} />
    </Dialog>
  );
}
