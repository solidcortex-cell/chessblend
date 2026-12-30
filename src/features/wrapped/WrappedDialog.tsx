import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { GameFilter, PlayerAccount } from '../../types';
import { analysisMatches } from '../../lib/analysis';
import { buildChessWrapped, wrappedGamesFor, type WrappedFilters } from '../../lib/wrapped';
import { Bar } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import { SLIDES } from './slides';
import './wrapped.css';

const SPEEDS: [WrappedFilters['timeControl'], string][] = [['all', 'Every speed'], ['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Rapid']];
const LIMITS = [10, 25, 50, 100];

function CoverChoices({ filters, onChange }: { filters: WrappedFilters; onChange: (filters: WrappedFilters) => void }) {
  return (
    <div className="wrapped-choices">
      <select aria-label="Speed" value={filters.timeControl} onChange={(e) => onChange({ ...filters, timeControl: e.target.value as WrappedFilters['timeControl'] })}>{SPEEDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <select aria-label="How many games" value={filters.gameLimit ?? ''} onChange={(e) => onChange({ ...filters, gameLimit: Number(e.target.value) || null })}><option value="">All of them</option>{LIMITS.map((n) => <option key={n} value={n}>{`The last ${n} games`}</option>)}</select>
    </div>
  );
}

/** A story in eight full-screen pages. */
export function WrappedDialog({ account, filter, onClose }: { account: PlayerAccount; filter: GameFilter; onClose: () => void }) {
  const { analysis, startAnalysis, settings } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [filters, setFilters] = useState<WrappedFilters>({ timeControl: 'all', gameLimit: null });
  const report = useMemo(() => buildChessWrapped(account, filter, filters), [account, filter, filters]);
  const games = useMemo(() => wrappedGamesFor(account, filter, filters), [account, filter, filters]);
  const checked = games.filter((g) => analysisMatches(g.analysis, settings.analysisDepth)).length;
  const last = games.length ? SLIDES.length - 1 : 0;
  const step = (by: number) => setIndex((i) => Math.max(0, Math.min(last, i + by)));

  useEffect(() => { ref.current?.showModal(); }, []);
  // The story needs checked games, so opening it starts the check when some are missing.
  useEffect(() => {
    if (checked < games.length && !analysis.running) startAnalysis(settings.analysisDepth);
    // Only when the story opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { color, Slide } = SLIDES[index];
  return (
    <dialog
      ref={ref}
      className={`wrapped is-${color}`}
      aria-label={`Chess Wrapped for ${report.playerName}`}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onKeyDown={(e) => { if (e.target instanceof HTMLSelectElement) return; if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}
    >
      <div className="wrapped-bars">{SLIDES.map((_, i) => <button key={i} type="button" aria-label={`Page ${i + 1} of ${SLIDES.length}`} aria-current={i === index ? 'step' : undefined} className={i <= index ? 'is-done' : ''} onClick={() => setIndex(i)} />)}</div>
      <button type="button" className="wrapped-close" aria-label="Close" onClick={onClose}><X /></button>
      <div className="wrapped-body" key={index} aria-live="polite"><Slide report={report} />{index === 0 && <CoverChoices filters={filters} onChange={setFilters} />}</div>
      <div className="wrapped-foot">
        <button type="button" disabled={index === 0} onClick={() => step(-1)}><ChevronLeft /> Back</button>
        {checked < games.length && <div className="wrapped-wait"><span className="num">{`Checking games, ${checked} of ${games.length}`}</span><Bar value={checked} max={games.length} label="Games checked" color="currentColor" /></div>}
        {index < last ? <button type="button" onClick={() => step(1)}>Next <ChevronRight /></button> : <button type="button" onClick={onClose}>Done</button>}
      </div>
    </dialog>
  );
}
