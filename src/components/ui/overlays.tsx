import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { IconButton, cx } from './controls';

/** A modal built on the native dialog, so focus trapping and Escape come from the browser. */
export function Dialog({ open, onClose, title, children, footer, wide }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (open && ref.current && !ref.current.open) ref.current.showModal();
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={cx('dialog', wide && 'dialog-wide')}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className="dialog-in">
        <div className="dialog-head">
          <h3 id={titleId}>{title}</h3>
          <IconButton label="Close" className="btn-small" onClick={onClose}><X size={18} /></IconButton>
        </div>
        {children}
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </dialog>
  );
}

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  checked?: boolean;
}

export function Menu({ label, icon, items, up, trigger }: {
  label: string;
  icon?: ReactNode;
  items: MenuItem[];
  up?: boolean;
  /** Draw another button in place of the usual icon. */
  trigger?: (props: { 'aria-expanded': boolean; onClick: () => void }) => ReactNode;
}) {
  const props = () => ({ 'aria-expanded': open, onClick: () => setOpen((v) => !v) });
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      ref.current?.querySelector('button')?.focus();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      {trigger ? trigger(props()) : <IconButton label={label} {...props()}>{icon}</IconButton>}
      {open && (
        <div className={cx('menu-list', up ? 'is-up' : 'is-down')}>
          {items.map((item) => (
            <button key={item.label} type="button" disabled={item.disabled} aria-checked={item.checked} role={item.checked === undefined ? undefined : 'switch'} onClick={() => { setOpen(false); item.onSelect(); }}>
              {item.icon}{item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A question the player can open to read the answer. Children mount only while open. */
export function Ask({ question, children, startOpen = false }: { question: string; children: ReactNode; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div className="ask">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {question}
        <Plus size={18} aria-hidden="true" />
      </button>
      {open && <div className="ask-body">{children}</div>}
    </div>
  );
}
