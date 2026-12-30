import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

type Look = 'main' | 'soft' | 'bare' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: Look;
  size?: 'small' | 'big';
}

export function Button({ look = 'soft', size, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={cx('btn', `btn-${look}`, size && `btn-${size}`, className)} {...rest} />;
}

/** An icon-only button. The label is read aloud and shown on hover. */
export function IconButton({ label, look = 'bare', className, ...rest }: ButtonProps & { label: string }) {
  return <Button look={look} className={cx('btn-icon', className)} aria-label={label} title={label} {...rest} />;
}

export interface Choice<T extends string | number> {
  value: T;
  label: ReactNode;
  name?: string;
}

export function Segmented<T extends string | number>({ label, value, options, onChange, wide, disabled }: {
  label: string;
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
  wide?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className={cx('seg', wide && 'is-wide')} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" role="radio" disabled={disabled} aria-checked={value === option.value} aria-label={option.name} title={option.name} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" role="tab" aria-selected={value === option.value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Slider({ label, value, min = 0, max = 100, step = 1, onChange, disabled, color, valueText }: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  color?: string;
  valueText?: string;
}) {
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const style = { '--fill': `${fill}%`, ...(color ? { '--slider-color': color } : {}) } as CSSProperties;
  return (
    <input className="slider" type="range" aria-label={label} aria-valuetext={valueText} min={min} max={max} step={step} value={value} disabled={disabled} style={style} onChange={(e) => onChange(Number(e.target.value))} />
  );
}

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
