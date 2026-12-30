import type { CSSProperties, ReactNode } from 'react';

export function Bar({ value, max = 100, label, color }: { value: number; max?: number; label: string; color?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} style={color ? ({ '--bar': color } as CSSProperties) : undefined}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Wins, draws and losses as one strip. Always pair it with the numbers in text. */
export function ScoreStrip({ wins, draws, losses }: { wins: number; draws: number; losses: number }) {
  const parts: [string, number][] = [['w', wins], ['d', draws], ['l', losses]];
  return (
    <div className="wdl" role="img" aria-label={`${wins} won, ${draws} drawn, ${losses} lost`} title={`${wins} won, ${draws} drawn, ${losses} lost`}>
      {parts.filter(([, n]) => n > 0).map(([key, n]) => <i key={key} className={key} style={{ flex: n }} />)}
    </div>
  );
}

export function Wait({ children }: { children: ReactNode }) {
  return <p className="wait" role="status"><Dots /> {children}</p>;
}

export function Dots() {
  return <span className="dots" aria-hidden="true"><i /><i /><i /></span>;
}

export function Problem({ children }: { children: ReactNode }) {
  return <div className="problem" role="alert">{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children}</div>;
}
