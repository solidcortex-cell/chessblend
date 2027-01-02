import { useEffect, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Info, LoaderCircle, X } from 'lucide-react';
import type { GameResult, Platform } from '../types';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/* ---------------------------------- Button --------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export function Button({
  children,
  variant = 'secondary',
  size = 'md',
  loading = false,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      type={type}
      className={cx('btn', `btn-${variant}`, `btn-${size}`, loading && 'is-loading', className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <LoaderCircle size={16} className="spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

/** Small chevron button that collapses or expands a menu card. */
export function CollapseButton({ open, onToggle, controls }: { open: boolean; onToggle: () => void; controls?: string }) {
  return (
    <button
      type="button"
      className="collapse-btn"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      aria-label={open ? 'Hide' : 'Show'}
      title={open ? 'Hide' : 'Show'}
    >
      <ChevronDown size={16} className={open ? '' : 'is-collapsed'} />
    </button>
  );
}

/* ---------------------------------- Card ----------------------------------- */

export function Card({ children, className = '', hover = false, ...rest }: HTMLAttributes<HTMLDivElement> & { hover?: boolean }) {
  return (
    <div className={cx('card', hover && 'card-hover', className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  icon,
  action,
  className = '',
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('card-header', className)}>
      <div className="card-header-main">
        {icon && <span className="card-header-icon">{icon}</span>}
        <div>
          <h3 className="card-title">{title}</h3>
          {subtitle && <p className="card-subtitle">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="card-header-action">{action}</div>}
    </div>
  );
}

/* -------------------------------- Section ---------------------------------- */

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

/* ---------------------------------- Badges --------------------------------- */

export function Badge({
  children,
  tone = 'neutral',
  className = '',
  title,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'purple';
  className?: string;
  title?: string;
}) {
  return (
    <span className={cx('badge', `badge-${tone}`, className)} title={title}>
      {children}
    </span>
  );
}

export function PlatformBadge({ platform, small = false }: { platform: Platform; small?: boolean }) {
  const label = platform === 'chesscom' ? 'Chess.com' : platform === 'lichess' ? 'Lichess' : 'PGN';
  const mark = platform === 'chesscom' ? '♟' : platform === 'lichess' ? '♞' : '▤';
  return (
    <span className={cx('platform-badge', `platform-${platform}`, small && 'is-small')}>
      <span className="platform-mark" aria-hidden="true">
        {mark}
      </span>
      {label}
    </span>
  );
}

export function ResultPill({ result }: { result: GameResult }) {
  return (
    <span className={cx('result-pill', `result-${result}`)}>
      {result === 'win' ? 'Win' : result === 'loss' ? 'Loss' : 'Draw'}
    </span>
  );
}

export function Avatar({
  name,
  size = 40,
  tone,
  className = '',
  image,
}: {
  name: string;
  size?: number;
  tone?: string;
  className?: string;
  /** Optional profile photo. Falls back to initials when missing. */
  image?: string;
}) {
  if (image) {
    return (
      <span className={cx('avatar', 'avatar-photo', className)} style={{ width: size, height: size }} aria-hidden="true">
        <img src={image} alt="" loading="lazy" />
      </span>
    );
  }
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || '?';
  const hash = [...name].reduce((s, c) => s + c.charCodeAt(0), 0);
  const hue = hash % 360;
  return (
    <span
      className={cx('avatar', className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, size * 0.36),
        background: tone ?? `linear-gradient(140deg, hsl(${hue} 35% 28%), hsl(${(hue + 45) % 360} 32% 14%))`,
      }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

/* ---------------------------------- Stats ---------------------------------- */

export function Stat({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'default' | 'green' | 'amber';
}) {
  return (
    <div className={cx('stat', `stat-${tone}`)}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {icon && <span className="stat-icon">{icon}</span>}
      </div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function ProgressBar({
  value,
  max = 100,
  tone = 'green',
  height = 8,
  label,
}: {
  value: number;
  max?: number;
  tone?: 'green' | 'amber' | 'red' | 'blue';
  height?: number;
  label?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className={cx('progress', `progress-${tone}`)} style={{ height }} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? 'Progress'}>
      <div className="progress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function ScoreBar({
  wins,
  draws,
  losses,
  showLegend = true,
  height = 8,
}: {
  wins: number;
  draws: number;
  losses: number;
  showLegend?: boolean;
  height?: number;
}) {
  const total = Math.max(1, wins + draws + losses);
  return (
    <div className="score-bar-wrap">
      <div className="score-bar" style={{ height }}>
        <span className="score-win" style={{ width: `${(wins / total) * 100}%` }} title={`${wins} wins`} />
        <span className="score-draw" style={{ width: `${(draws / total) * 100}%` }} title={`${draws} draws`} />
        <span className="score-loss" style={{ width: `${(losses / total) * 100}%` }} title={`${losses} losses`} />
      </div>
      {showLegend && (
        <div className="score-legend">
          <span><i className="dot dot-win" /> {wins}W</span>
          <span><i className="dot dot-draw" /> {draws}D</span>
          <span><i className="dot dot-loss" /> {losses}L</span>
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Slider ---------------------------------- */

export function RangeSlider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  suffix = '%',
  hint,
  disabled = false,
  accent,
  compact = false,
}: {
  label: ReactNode;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  hint?: ReactNode;
  disabled?: boolean;
  accent?: string;
  compact?: boolean;
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <label className={cx('range-field', disabled && 'is-disabled', compact && 'is-compact')}>
      <div className="range-head">
        <span className="range-label">{label}</span>
        <span className="range-value">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ['--range-pct' as any]: `${pct}%`, ['--range-accent' as any]: accent ?? 'var(--accent)' }}
      />
      {hint && <div className="range-hint">{hint}</div>}
    </label>
  );
}

/* ---------------------------------- Modal ---------------------------------- */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = 'md',
  attr = '',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  attr?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className={`modal-backdrop modal-${size}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()} {...(attr ? { [attr]: '' } : {})}>
      <div className="modal-panel" role="dialog" aria-modal="true">
        <div className="modal-head">
          <div>
            <h2 className="modal-title">{title}</h2>
            {subtitle && <p className="modal-subtitle">{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* -------------------------------- Empty state ------------------------------ */

export function EmptyState({
  icon,
  title,
  children,
  action,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cx('empty-state', compact && 'is-compact')}>
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <div className="empty-text">{children}</div>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

/* --------------------------------- Tooltip --------------------------------- */

export function InfoTip({ children }: { children: ReactNode }) {
  return (
    <span className="info-tip" title={typeof children === 'string' ? children : undefined}>
      <Info size={14} aria-hidden="true" />
    </span>
  );
}

/* ---------------------------------- Tabs ----------------------------------- */

export function Tabs({
  tabs,
  value,
  onChange,
  className = '',
}: {
  tabs: { id: string; label: string; icon?: ReactNode; badge?: string | number }[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={cx('tabs', className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          className={cx('tab', value === tab.id && 'is-active')}
          onClick={() => onChange(tab.id)}
        >
          {tab.icon}
          <span>{tab.label}</span>
          {tab.badge !== undefined && <span className="tab-badge">{tab.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function Notice({
  tone = 'info',
  children,
  icon,
}: {
  tone?: 'info' | 'warn' | 'error' | 'success';
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className={cx('notice', `notice-${tone}`)}>
      {icon && <span className="notice-icon">{icon}</span>}
      <div className="notice-body">{children}</div>
    </div>
  );
}

export function InlineLegend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <div className="inline-legend">
      {items.map((it) => (
        <span key={it.label}>
          <i style={{ background: it.color }} /> {it.label}
        </span>
      ))}
    </div>
  );
}
