import { useState } from 'react';
import { EMPTY_FILTER, TIME_CLASSES, type GameFilter, type PlayerAccount } from '../../types';
import { TIME_LABEL } from '../../lib/labels';
import { TrashIcon } from '../../components/icons';
import { Button, Field, IconButton, Segmented } from '../../components/ui';
import { useApp } from '../../state/AppContext';

export function FilterPanel({ account, filter, onApply }: { account: PlayerAccount; filter: GameFilter; onApply: (filter: GameFilter) => void }) {
  const { presets, addPreset, removePreset, pushToast } = useApp();
  const [draft, setDraft] = useState(filter);
  const [name, setName] = useState('');
  const mine = presets.filter((p) => p.accountId === account.id);
  const edit = (patch: Partial<GameFilter>) => setDraft((prev) => ({ ...prev, ...patch }));
  const use = (next: GameFilter) => { setDraft(next); onApply(next); };
  const save = async () => {
    const title = name.trim();
    if (!title) return;
    await addPreset({ id: `preset:${Date.now()}`, name: title, accountId: account.id, filter: draft, createdAt: Date.now() });
    setName('');
    onApply(draft);
    pushToast(`Saved ${title}.`, 'success');
  };
  return (
    <div className="filter">
      <div className="filter-row">
        <Field label="From"><input className="input" type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => edit({ from: e.target.value })} /></Field>
        <Field label="To"><input className="input" type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => edit({ to: e.target.value })} /></Field>
        <Segmented label="Colour" value={draft.color} onChange={(color) => edit({ color })} options={[{ value: 'all', label: 'Both colours' }, { value: 'w', label: 'White' }, { value: 'b', label: 'Black' }]} />
      </div>
      <fieldset className="filter-times">
        <legend className="muted small">Speeds</legend>
        {TIME_CLASSES.map((tc) => (
          <label key={tc}><input type="checkbox" checked={draft.timeClasses.includes(tc)} onChange={(e) => edit({ timeClasses: TIME_CLASSES.filter((t) => (t === tc ? e.target.checked : draft.timeClasses.includes(t))) })} />{TIME_LABEL[tc]}</label>
        ))}
      </fieldset>
      <div className="row">
        <Button look="main" onClick={() => onApply(draft)}>Update the report</Button>
        <Button look="bare" onClick={() => use(EMPTY_FILTER)}>Use every game</Button>
        <form className="filter-save push" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <input className="input" aria-label="Name this filter" placeholder="Save as, like “Blitz 2026”" maxLength={50} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" disabled={!name.trim()}>Save</Button>
        </form>
      </div>
      {mine.length > 0 && (
        <ul className="filter-saved">
          {mine.map((p) => <li key={p.id}><button type="button" className="link" onClick={() => use(p.filter)}>{p.name}</button><IconButton label={`Delete ${p.name}`} className="btn-small" onClick={() => void removePreset(p.id)}><TrashIcon size={18} /></IconButton></li>)}
        </ul>
      )}
    </div>
  );
}
