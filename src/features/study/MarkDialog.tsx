import { NOTATION_SYMBOLS } from '../../lib/annotations';
import { moveLabel } from '../../lib/explain';
import { inkOn } from '../../components/board';
import { Button, Dialog } from '../../components/ui';
import type { StudyBoard } from './useStudyBoard';

/** Pick a symbol such as !! or ? for one move. */
export function MarkDialog({ ply, board, hidden, onHidden, onClose }: { ply: number | null; board: StudyBoard; hidden: boolean; onHidden: (hidden: boolean) => void; onClose: () => void }) {
  if (ply === null) return null;
  const current = board.marks[ply];
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Mark ${moveLabel(ply + board.offset, board.san[ply - 1])}`}
      footer={
        <>
          <Button look="bare" onClick={() => { onHidden(!hidden); onClose(); }}>{hidden ? 'Show marks' : 'Hide marks'}</Button>
          <Button look="bare" disabled={!Object.keys(board.marks).length} onClick={() => { board.clearMarks(); onClose(); }}>Remove all</Button>
        </>
      }
    >
      <ul className="symbols">
        {NOTATION_SYMBOLS.map((item) => (
          <li key={item.symbol}>
            <button type="button" aria-pressed={current === item.symbol} onClick={() => { board.mark(ply, item.symbol); onHidden(false); onClose(); }}>
              <b style={{ background: item.color, color: inkOn(item.color) }}>{item.symbol}</b>{item.label}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
