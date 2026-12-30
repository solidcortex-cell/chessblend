import { Check, FileText, Globe, LoaderCircle, TriangleAlert, Upload, X } from 'lucide-react';
import { Button, Card, CardHeader, Notice, ProgressBar } from '../../components/ui';
import type { PlayerImportController } from './usePlayerImport';

/** Import card: Chess.com/Lichess username import, PGN upload and progress. */
export function ImportCard({ importer }: { importer: PlayerImportController }) {
  const {
    tab,
    setTab,
    setPlatform,
    username,
    setUsername,
    maxGames,
    setMaxGames,
    importing,
    progress,
    feedback,
    setFeedback,
    pgnText,
    setPgnText,
    pgnName,
    setPgnName,
    perspective,
    setPerspective,
    pgnInputRef,
    startImport,
    startPgnImport,
    handleFile,
    abort,
  } = importer;

  return (
    <Card className="import-card">
      <CardHeader
        icon={<Upload size={18} />}
        title="Import real games"
        subtitle="Choose a source. Games are stored locally in IndexedDB and never uploaded to a ChessBlend server."
        action={
          <div className="segmented">
            <button type="button" className={tab === 'chesscom' ? 'is-active' : ''} onClick={() => { setTab('chesscom'); setPlatform('chesscom'); setFeedback(null); }}>
              Chess.com
            </button>
            <button type="button" className={tab === 'lichess' ? 'is-active' : ''} onClick={() => { setTab('lichess'); setPlatform('lichess'); setFeedback(null); }}>
              Lichess
            </button>
            <button type="button" className={tab === 'pgn' ? 'is-active' : ''} onClick={() => { setTab('pgn'); setFeedback(null); }}>
              PGN file
            </button>
          </div>
        }
      />

      {tab !== 'pgn' ? (
        <div className="import-body">
          <div className="import-form">
            <label className="field field-grow">
              <span>{(tab === 'chesscom' ? 'Chess.com' : 'Lichess') + ' username'}</span>
              <div className="input-with-icon">
                <Globe size={16} />
                <input
                  type="text"
                  value={username}
                  placeholder={tab === 'chesscom' ? 'e.g. hikaru, erik, your username' : 'e.g. DrNykterstein, your username'}
                  onChange={(e) => setUsername(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !importing && void startImport()}
                  disabled={importing}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </label>
            <label className="field field-count">
              <span>Games to import (1–500)</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                value={maxGames}
                onChange={(e) => setMaxGames(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                onBlur={() => {
                  const n = Number(maxGames);
                  if (!maxGames.trim()) return;
                  if (!Number.isFinite(n) || n < 1) setMaxGames('1');
                  else if (n > 500) setMaxGames('500');
                  else setMaxGames(String(Math.floor(n)));
                }}
                placeholder="e.g. 100"
                disabled={importing}
                aria-label="Number of games to import, 1 to 500"
              />
            </label>
            <Button variant="primary" size="lg" onClick={() => void startImport()} loading={importing} className="import-submit">
              {!importing && <Upload size={17} />} {importing ? 'Importing…' : 'Import games'}
            </Button>
          </div>
          <p className="import-help">
            {tab === 'chesscom'
              ? 'Uses the public Chess.com Published-Data API. Monthly archives are read newest first, one at a time, to respect rate limits. Variants are skipped; standard chess games are deduplicated by game ID.'
              : 'Uses the public Lichess game export stream. Only finished standard games are kept. Clock data is imported so ChessBlend can learn thinking time and time-trouble habits.'}
          </p>
        </div>
      ) : (
        <div className="import-body import-pgn">
          <div
            className="pgn-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFile(e.dataTransfer.files?.[0]);
            }}
          >
            <FileText size={22} />
            <div>
              <strong>{pgnName || 'Drop a .pgn file here, or choose one'}</strong>
              <span>Multi-game PGN supported. Standard chess only. Clocks in comments are read when every move has one.</span>
            </div>
            <input
              ref={pgnInputRef}
              type="file"
              accept=".pgn,.txt,text/plain,application/x-chess-pgn"
              onChange={(e) => void handleFile(e.target.files?.[0])}
              disabled={importing}
              aria-label="Choose PGN file"
            />
            <Button variant="secondary" size="sm" onClick={() => pgnInputRef.current?.click()} disabled={importing}>
              Choose file
            </Button>
          </div>
          <textarea
            className="pgn-textarea"
            value={pgnText}
            onChange={(e) => {
              setPgnText(e.target.value);
              if (pgnName) setPgnName('');
            }}
            placeholder="…or paste PGN movetext here. Example:&#10;[Event &quot;Club game&quot;]&#10;[White &quot;Player A&quot;]&#10;[Black &quot;Player B&quot;]&#10;[Result &quot;1-0&quot;]&#10;&#10;1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0"
            spellCheck={false}
            disabled={importing}
            rows={5}
          />
          <div className="import-pgn-foot">
            <div className="field">
              <span>Import perspective</span>
              <div className="segmented">
                <button type="button" className={perspective === 'both' ? 'is-active' : ''} onClick={() => setPerspective('both')} disabled={importing}>Both players</button>
                <button type="button" className={perspective === 'white' ? 'is-active' : ''} onClick={() => setPerspective('white')} disabled={importing}>White only</button>
                <button type="button" className={perspective === 'black' ? 'is-active' : ''} onClick={() => setPerspective('black')} disabled={importing}>Black only</button>
              </div>
            </div>
            <Button variant="primary" size="lg" onClick={() => void startPgnImport()} loading={importing}>
              {!importing && <FileText size={17} />} {importing ? 'Parsing…' : 'Import PGN'}
            </Button>
          </div>
        </div>
      )}

      {importing && (
        <div className="import-progress">
          <div className="import-progress-head">
            <span><LoaderCircle size={15} className="spin" /> {progress?.phase || 'Working…'}</span>
            <span>{progress?.detail || (progress?.total ? `${progress.imported} / ${progress.total}` : progress?.imported ? `${progress.imported} games` : '')}</span>
            <Button variant="ghost" size="sm" onClick={abort}>
              <X size={14} /> Cancel
            </Button>
          </div>
          <ProgressBar value={progress?.total ? progress.imported : 35} max={progress?.total || 100} tone="green" />
        </div>
      )}

      {feedback && (
        <div className="import-feedback">
          <Notice tone={feedback.tone === 'success' ? 'success' : feedback.tone === 'warn' ? 'warn' : 'error'} icon={feedback.tone === 'success' ? <Check size={16} /> : <TriangleAlert size={16} />}>
            <strong>{feedback.title}</strong>
            {feedback.lines.length > 0 && (
              <ul>
                {feedback.lines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            )}
          </Notice>
        </div>
      )}
    </Card>
  );
}
