import { MOVE_CLASSIFICATION_GUIDE } from '../lib/moveClassification';

/** Collapsible reference for the modern move grades used across the app. */
export function MoveClassificationGuide({ defaultOpen = false }: { defaultOpen?: boolean }) {
  return (
    <details className="move-guide" open={defaultOpen}>
      <summary>
        <span>Move classification guide</span>
        <small>Brilliant, Great, Best, Good, Inaccuracy, Mistake and Blunder</small>
      </summary>
      <div className="move-guide-grid">
        {MOVE_CLASSIFICATION_GUIDE.map((grade) => (
          <article className={`move-guide-item move-guide-${grade.key}`} key={grade.key}>
            <header>
              <strong>
                {grade.label} <em>{grade.symbol}</em>
              </strong>
            </header>
            <p>{grade.definition}</p>
            <ul>
              {grade.conditions.map((condition) => (
                <li key={condition}>{condition}</li>
              ))}
            </ul>
            {grade.note && <small>{grade.note}</small>}
          </article>
        ))}
      </div>
    </details>
  );
}
