import { useRef, useState, type FormEvent } from 'react';
import { hrefFor } from '../../app/routes';
import type { PgnPerspective } from '../../lib/importers';
import { ImportIcon, OpenIcon } from '../../components/icons';
import { Bar, Button, Field, Problem, Segmented } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import type { Site } from '../../state/useImportJob';

type Source = Site | 'pgn';
const SOURCES: { value: Source; label: string }[] = [{ value: 'chesscom', label: 'Chess.com' }, { value: 'lichess', label: 'Lichess' }, { value: 'pgn', label: 'File' }];
const COUNTS = [50, 100, 200, 500];
const MAX_FILE_BYTES = 40 * 1024 * 1024;

export function AddPlayer() {
  const { importJob: job } = useApp();
  const [source, setSource] = useState<Source>('chesscom');
  const [username, setUsername] = useState('');
  const [count, setCount] = useState(100);
  const [pgn, setPgn] = useState('');
  const [fileName, setFileName] = useState('');
  const [perspective, setPerspective] = useState<PgnPerspective>('both');
  const file = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (source === 'pgn') {
      if (!pgn.trim()) return job.fail('Choose a file or paste some moves first.');
      if (await job.fromPgn(pgn, perspective)) {
        setPgn('');
        setFileName('');
      }
      return;
    }
    if (!username.trim()) return job.fail('Type a username first.');
    if (await job.fromSite(source, username.trim(), count)) setUsername('');
  };
  const readFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (chosen.size > MAX_FILE_BYTES) return job.fail('That file is over 40 MB. Split it and try again.');
    try {
      setPgn(await chosen.text());
      setFileName(chosen.name);
    } catch {
      job.fail('That file could not be read. Try pasting the games instead.');
    }
  };

  return (
    <form className="add" onSubmit={(e) => void submit(e)}>
      <Segmented label="Where are the games?" value={source} options={SOURCES} onChange={setSource} disabled={job.busy} />
      {source === 'pgn' ? (
        <div className="add-file" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void readFile(e.dataTransfer.files[0]); }}>
          <textarea className="input" rows={4} spellCheck={false} aria-label="Games in PGN format" placeholder="Drop a PGN file here, or paste the games" value={pgn} disabled={job.busy} onChange={(e) => { setPgn(e.target.value); setFileName(''); }} />
          <div className="row">
            <Button onClick={() => file.current?.click()} disabled={job.busy}><OpenIcon /> {fileName || 'Choose a file'}</Button>
            <Segmented label="Whose games are these?" value={perspective} disabled={job.busy} onChange={setPerspective} options={[{ value: 'both', label: 'Both players' }, { value: 'white', label: 'Only White' }, { value: 'black', label: 'Only Black' }]} />
            <Button type="submit" look="main" className="push" disabled={job.busy}>Add players</Button>
          </div>
          <input ref={file} type="file" hidden accept=".pgn,.txt,text/plain" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      ) : (
        <div className="add-name">
          <Field label={`${source === 'chesscom' ? 'Chess.com' : 'Lichess'} username`}>
            <input className="input" value={username} disabled={job.busy} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={source === 'chesscom' ? 'hikaru' : 'DrNykterstein'} onChange={(e) => setUsername(e.target.value)} />
          </Field>
          <Field label="Recent games">
            <select className="input" value={count} disabled={job.busy} onChange={(e) => setCount(Number(e.target.value))}>{COUNTS.map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </Field>
          <Button type="submit" look="main" disabled={job.busy}>Add player</Button>
        </div>
      )}
      {job.busy && (
        <div className="stack" role="status">
          <div className="row"><ImportIcon /><span>{job.progress?.detail || job.progress?.phase || 'Getting the games'}</span><Button look="bare" size="small" className="push" onClick={job.cancel}>Stop</Button></div>
          <Bar value={job.progress?.imported ?? 0} max={job.progress?.total || count} label="Import progress" />
        </div>
      )}
      {job.error && <Problem>{job.error}</Problem>}
      {job.done && (
        <div role="status">
          <p><strong>{job.done.text}</strong> {job.done.accountId && <a className="link" href={hrefFor({ page: 'report', accountId: job.done.accountId, tab: 'overview' })}>See the report</a>}</p>
          {job.done.notes.length > 0 && <ul className="muted small">{job.done.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
        </div>
      )}
    </form>
  );
}
