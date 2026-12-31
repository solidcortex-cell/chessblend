import { Gauge } from 'lucide-react';
import { Button } from './ui';

/** Live accuracy pill and bar shown beside a player or bot during a match. */
export function AccuracyMeter({ accuracy, className = '' }: { accuracy: number | null; className?: string }) {
  const value = accuracy === null ? null : Math.max(0, Math.min(100, accuracy));
  const label = value === null ? '—' : `${value.toFixed(1)}%`;
  return (
    <span
      className={`accuracy-meter${value === null ? ' is-empty' : ''}${className ? ` ${className}` : ''}`}
      title="Live accuracy from the moves played so far, using the same Stockfish formula as the game review"
    >
      <span className="accuracy-meter-head">
        <Gauge size={12} aria-hidden="true" />
        <span className="accuracy-meter-label">Accuracy</span>
        <strong>{label}</strong>
      </span>
      <span className="accuracy-meter-track" aria-hidden="true">
        <span className="accuracy-meter-fill" style={{ width: `${value ?? 0}%` }} />
      </span>
    </span>
  );
}

/** Bottom-of-board toggle for the live accuracy meters. */
export function AccuracyToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <Button
      variant={show ? 'secondary' : 'ghost'}
      size="sm"
      aria-pressed={show}
      onClick={onToggle}
      title="Show or hide player and bot accuracy meters"
    >
      <Gauge size={15} /> Accuracy meter
    </Button>
  );
}
