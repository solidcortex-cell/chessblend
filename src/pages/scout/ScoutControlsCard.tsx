import { Calendar, Info, RotateCcw, Save, Trash2 } from 'lucide-react';
import { TIME_CLASSES, type GameFilter, type PlayerAccount, type ScoutPreset, type TimeClass } from '../../types';
import { formatDate } from '../../lib/chess';
import type { ScoutData } from '../../lib/scout';
import { Avatar, Badge, Button, Card, PlatformBadge, ScoreBar } from '../../components/ui';
import { TC_LABEL } from './scoutShared';

export function ScoutControlsCard({
  accounts,
  account,
  accountId,
  onAccountChange,
  presets,
  selectedPresetId,
  onApplyPreset,
  onOpenPreset,
  onDeletePreset,
  filter,
  onFilterField,
  onToggleTC,
  onResetFilter,
  filtersDirty,
  sample,
}: {
  accounts: PlayerAccount[];
  account: PlayerAccount | undefined;
  accountId: string;
  onAccountChange: (id: string) => void;
  presets: ScoutPreset[];
  selectedPresetId: string;
  onApplyPreset: (id: string) => void;
  onOpenPreset: () => void;
  onDeletePreset: () => void;
  filter: GameFilter;
  onFilterField: <K extends keyof GameFilter>(key: K, value: GameFilter[K]) => void;
  onToggleTC: (tc: TimeClass) => void;
  onResetFilter: () => void;
  filtersDirty: boolean;
  sample: ScoutData['sample'] | undefined;
}) {
  return (
    <Card className="scout-controls">
      <div className="scout-account-bar">
        <div className="scout-account-pick">
          <label className="field">
            <span>Player to analyze</span>
            <select value={accountId} onChange={(e) => onAccountChange(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.displayName} · {a.platform === 'chesscom' ? 'Chess.com' : a.platform === 'lichess' ? 'Lichess' : 'PGN'} · {a.games.length} games
                </option>
              ))}
            </select>
          </label>
        </div>
        {account && (
          <div className="scout-account-summary">
            <Avatar name={account.displayName} size={46} />
            <div>
              <strong>{account.displayName}{account.title ? ` · ${account.title}` : ''}</strong>
              <span>
                <PlatformBadge platform={account.platform} small /> {account.games.length.toLocaleString()} games stored · imported {formatDate(account.importedAt)}
              </span>
            </div>
          </div>
        )}
        <div className="scout-preset-bar">
          <label className="field field-inline">
            <span>Saved preset</span>
            <select value={selectedPresetId} onChange={(e) => onApplyPreset(e.target.value)}>
              <option value="">None</option>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <Button variant="secondary" size="sm" onClick={onOpenPreset}>
            <Save size={14} /> Save preset
          </Button>
          {selectedPresetId && (
            <Button variant="ghost" size="icon" onClick={onDeletePreset} aria-label="Delete selected preset" title="Delete selected preset">
              <Trash2 size={15} />
            </Button>
          )}
        </div>
      </div>

      <div className="scout-filters">
        <div className="filter-group">
          <span className="filter-label"><Calendar size={14} /> Dates</span>
          <div className="date-range">
            <input type="date" value={filter.from} max={filter.to || undefined} onChange={(e) => onFilterField('from', e.target.value)} aria-label="From date" />
            <span>to</span>
            <input type="date" value={filter.to} min={filter.from || undefined} onChange={(e) => onFilterField('to', e.target.value)} aria-label="To date" />
          </div>
        </div>
        <div className="filter-group">
          <span className="filter-label">Color</span>
          <div className="segmented">
            <button type="button" className={filter.color === 'all' ? 'is-active' : ''} onClick={() => onFilterField('color', 'all')}>All</button>
            <button type="button" className={filter.color === 'w' ? 'is-active' : ''} onClick={() => onFilterField('color', 'w')}>White</button>
            <button type="button" className={filter.color === 'b' ? 'is-active' : ''} onClick={() => onFilterField('color', 'b')}>Black</button>
          </div>
        </div>
        <div className="filter-group filter-group-tc">
          <span className="filter-label">Time controls</span>
          <div className="tc-toggle-row">
            {TIME_CLASSES.map((tc) => (
              <button
                type="button"
                key={tc}
                className={`tc-toggle ${filter.timeClasses.includes(tc) ? 'is-active' : ''}`}
                onClick={() => onToggleTC(tc)}
                aria-pressed={filter.timeClasses.includes(tc)}
              >
                {TC_LABEL[tc]}
              </button>
            ))}
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onResetFilter} className="filter-reset">
          <RotateCcw size={14} /> Reset
        </Button>
      </div>

      {filtersDirty && (
        <div className="scout-pending-note" role="status">
          <Info size={14} /> Filters changed. Press <strong>Rescan</strong> at the top to update the Insights page and archetype.
        </div>
      )}

      {sample && (
        <div className="scout-sample-strip">
          <div className="sample-strip-main">
            <Badge tone={sample.games === 0 ? 'red' : 'green'}>Games in sample: {sample.games} of {sample.totalAccountGames} stored</Badge>
            <span>{sample.wins}W {sample.draws}D {sample.losses}L · score {sample.scorePct.toFixed(0)}%</span>
            <span>{sample.analyzedGames} analyzed ({sample.analyzedMoves} player moves)</span>
            <span>{sample.whiteGames} as White · {sample.blackGames} as Black</span>
            {sample.firstDate && sample.lastDate && <span>{formatDate(sample.firstDate)} → {formatDate(sample.lastDate)}</span>}
            {sample.games > 0 && sample.games < 5 && (
              <span className="small-warning"><Info size={13} /> Small sample: fewer than 5 games. Treat these numbers as a first look.</span>
            )}
          </div>
          <div className="sample-strip-bar">
            <ScoreBar wins={sample.wins} draws={sample.draws} losses={sample.losses} showLegend={false} height={6} />
          </div>
        </div>
      )}
    </Card>
  );
}
