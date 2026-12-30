import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** Header bar with a collapse/expand chevron used by the Analysis side cards. */
export function CollapsibleCardHeader({
  open,
  onToggle,
  icon,
  title,
  subtitle,
  controlsId,
  collapseLabel,
  expandLabel,
}: {
  open: boolean;
  onToggle: () => void;
  icon: ReactNode;
  title: string;
  subtitle: string;
  controlsId: string;
  collapseLabel: string;
  expandLabel: string;
}) {
  return (
    <button
      type="button"
      className="analysis-card-toggle"
      aria-expanded={open}
      aria-controls={controlsId}
      onClick={onToggle}
      title={open ? collapseLabel : expandLabel}
    >
      <span className="card-header-icon">{icon}</span>
      <span className="analysis-card-toggle-text">
        <strong className="card-title">{title}</strong>
        <span className="card-subtitle">{subtitle}</span>
      </span>
      <ChevronDown size={18} className={`analysis-card-toggle-chevron${open ? ' is-open' : ''}`} />
    </button>
  );
}
