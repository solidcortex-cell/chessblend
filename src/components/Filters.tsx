import { Search, X } from 'lucide-react';

export interface FilterOption {
  value: string;
  label: string;
}

export function FilterBar({
  children,
  count,
  onReset,
  className = '',
}: {
  children: React.ReactNode;
  count?: string;
  onReset?: () => void;
  className?: string;
}) {
  return (
    <div className={`filter-bar ${className}`}>
      <div className="filter-bar-controls">{children}</div>
      {count && <span className="filter-count" aria-live="polite">{count}</span>}
      {onReset && (
        <button type="button" className="filter-clear" onClick={onReset}>
          <X size={13} /> Clear filters
        </button>
      )}
    </div>
  );
}

export function FilterSearch({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
}) {
  return (
    <label className="filter-search">
      <Search size={15} aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
    </label>
  );
}

export function FilterSelect({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  ariaLabel: string;
}) {
  return (
    <select className="filter-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
