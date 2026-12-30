import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { GameFilter, PlayerAccount } from '../../types';
import { analysisMatches } from '../../lib/analysis';
import { filterGames } from '../../lib/blend';
import { buildChessWrapped } from '../../lib/wrapped';
import { Bar } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import { SLIDES } from './slides';
import './wrapped.css';

/** A story in eight full-screen pages. */
export function WrappedDialog({ account, filter, onClose }: { account: PlayerAccount; filter: GameFilter; onClose: () => void }) {
  const { analysis, startAnalysis, settings } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const report = useMemo(() => buildChessWrapped(account, filter), [account, filter]);
  const games = useMemo(() => filterGames(account.games, filter), [account, filter]);
  const checked = games.filter((g) => analysisMatches(g.analysis, settings.analysisDepth)).length;
  const last = SLIDES.length - 1;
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
      onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}
    >
      <div className="wrapped-bars">{SLIDES.map((_, i) => <button key={i} type="button" aria-label={`Page ${i + 1} of ${SLIDES.length}`} aria-current={i === index ? 'step' : undefined} className={i <= index ? 'is-done' : ''} onClick={() => setIndex(i)} />)}</div>
      <button type="button" className="wrapped-close" aria-label="Close" onClick={onClose}><X /></button>
      <div className="wrapped-body" key={index} aria-live="polite"><Slide report={report} /></div>
      <div className="wrapped-foot">
        <button type="button" disabled={index === 0} onClick={() => step(-1)}><ChevronLeft /> Back</button>
        {checked < games.length && <div className="wrapped-wait"><span className="num">Checking games, {checked} of {games.length}</span><Bar value={checked} max={games.length} label="Games checked" color="currentColor" /></div>}
        {index < last ? <button type="button" onClick={() => step(1)}>Next <ChevronRight /></button> : <button type="button" onClick={onClose}>Done</button>}
      </div>
    </dialog>
  );
}
