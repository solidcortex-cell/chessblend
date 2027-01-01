import { useState, type ReactNode } from 'react';
import { Wrench } from 'lucide-react';
import { Card, CardHeader, CollapseButton } from './ui';

/** Compact, collapsible Tools list shown to the right of the board in every match. */
export function MatchTools({
  children,
  subtitle = 'Match options. Hide this list to focus on the game.',
  className = '',
}: {
  children: ReactNode;
  subtitle?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(true);
  return (
    <Card className={`match-tools-card${open ? '' : ' is-collapsed'}${className ? ` ${className}` : ''}`}>
      <CardHeader
        icon={<Wrench size={17} />}
        title="Tools"
        subtitle={open ? subtitle : 'Hidden for focus'}
        action={
          <CollapseButton
            open={open}
            onToggle={() => setOpen((value) => !value)}
            aria-label={open ? 'Collapse tools' : 'Expand tools'}
          />
        }
      />
      {open && <div className="match-tools-list">{children}</div>}
    </Card>
  );
}

/** Small switch used inside the Tools list for explanation options. */
export function MatchToolToggle({
  label,
  show,
  onToggle,
}: {
  label: string;
  show: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={show}
      className={`idea-toggle match-tool-toggle${show ? ' is-on' : ''}`}
      onClick={onToggle}
    >
      <span className="idea-toggle-track" aria-hidden="true">
        <span className="idea-toggle-thumb" />
      </span>
      <span className="idea-toggle-label">{label}</span>
    </button>
  );
}
