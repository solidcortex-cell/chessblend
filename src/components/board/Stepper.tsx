import { useEffect } from 'react';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '../ui';

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.getAttribute('role') === 'radio');
}

/** Step through a game with buttons or the left and right arrow keys. */
export function Stepper({ ply, total, onChange, keys = true }: { ply: number; total: number; onChange: (ply: number) => void; keys?: boolean }) {
  useEffect(() => {
    if (!keys) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
      const next = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: total }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      if (next >= 0 && next <= total) onChange(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ply, total, onChange, keys]);
  return (
    <div className="stepper" dir="ltr">
      <IconButton label="First move" disabled={ply === 0} onClick={() => onChange(0)}><ChevronFirst /></IconButton>
      <IconButton label="Previous move" disabled={ply === 0} onClick={() => onChange(ply - 1)}><ChevronLeft /></IconButton>
      <IconButton label="Next move" disabled={ply >= total} onClick={() => onChange(ply + 1)}><ChevronRight /></IconButton>
      <IconButton label="Last move" disabled={ply >= total} onClick={() => onChange(total)}><ChevronLast /></IconButton>
    </div>
  );
}
