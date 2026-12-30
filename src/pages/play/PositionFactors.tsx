import type { PositionFactor } from '../../lib/positionFactors';

/** Position factor list shown beside the eval bar, or in the right column in fullscreen. */
export function PositionFactors({ factors, className }: { factors: PositionFactor[]; className?: string }) {
  return (
    <div className={className ? `position-factors ${className}` : 'position-factors'} aria-label="Position factors">
      <span className="position-factors-title">Position factors</span>
      {factors.map((factor, index) => (
        <div
          className="position-factor"
          key={factor.key}
          title={`${factor.label}: White ${factor.whiteScore}, Black ${factor.blackScore}`}
        >
          <span className="position-factor-label">
            <i>{index + 1}</i>
            {factor.label}
          </span>
          <span className={`position-factor-verdict is-${factor.verdict}`}>
            {factor.verdict === 'white' ? 'White' : factor.verdict === 'black' ? 'Black' : 'Equal'}
          </span>
        </div>
      ))}
    </div>
  );
}
