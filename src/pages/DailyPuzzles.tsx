import type { NavOptions, PageId } from '../nav';
import { useApp } from '../state/AppContext';
import { PuzzleTrainerCard } from '../components/PuzzleTrainerCard';

export function DailyPuzzles({ onNavigate }: { onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  const { accounts } = useApp();
  return (
    <div className="page">
      <PuzzleTrainerCard accounts={accounts} onNavigate={onNavigate} />
    </div>
  );
}
