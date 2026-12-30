import { useRef, useState } from 'react';
import { errorText } from '../../lib/labels';
import { Button, Dialog, Field, Problem } from '../../components/ui';
import { fromText, type LoadedGame } from './loadedGame';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Paste or choose a game (PGN) or a position (FEN). */
export function OpenDialog({ open, onClose, onOpen }: { open: boolean; onClose: () => void; onOpen: (game: LoadedGame) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = (raw: string) => {
    try {
      onOpen(fromText(raw));
      setText('');
      setError(null);
      onClose();
    } catch (err) {
      setError(errorText(err, 'That text is not a chess game or position.'));
    }
  };
  const readFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (chosen.size > MAX_FILE_BYTES) return setError('That file is over 10 MB. Choose a smaller one.');
    try {
      load(await chosen.text());
    } catch {
      setError('That file could not be read. Try pasting the moves instead.');
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Open a game"
      footer={
        <>
          <Button onClick={() => file.current?.click()}>Choose a file</Button>
          <Button look="main" disabled={!text.trim()} onClick={() => load(text)}>Open</Button>
        </>
      }
    >
      <div className="stack">
        <Field label="Paste the moves of a game (PGN) or one position (FEN)">
          <textarea className="input" rows={7} spellCheck={false} placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6" value={text} onChange={(e) => { setText(e.target.value); setError(null); }} />
        </Field>
        {error && <Problem>{error}</Problem>}
      </div>
      <input ref={file} type="file" hidden accept=".pgn,.txt,text/plain" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ''; }} />
    </Dialog>
  );
}
