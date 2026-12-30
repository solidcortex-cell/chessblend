import type { Color } from '../../types';
import { evalBarWhitePercent } from '../../lib/analysis';
import { formatEval } from '../../lib/chess';

/** A strip beside the board that fills with the colour that is ahead. */
export function EvalBar({ whiteCp, orientation }: { whiteCp: number | null; orientation: Color }) {
  const white = whiteCp === null ? 50 : evalBarWhitePercent(whiteCp);
  const label = whiteCp === null ? '' : formatEval(whiteCp);
  const leader = whiteCp === null || Math.abs(whiteCp) < 30 ? 'The game is level' : whiteCp > 0 ? 'White is ahead' : 'Black is ahead';
  return (
    <div className={`evalbar ${orientation === 'b' ? 'is-flipped' : ''}`} role="img" aria-label={`${leader} ${label}`} title={`${leader} (${label})`}>
      <i style={{ height: `${white}%` }} />
      <span className={white >= 50 ? 'on-white' : 'on-black'}>{label.replace(/^[+−-](?=\d)/, '')}</span>
    </div>
  );
}
