import { Info, TrendingDown, TrendingUp } from 'lucide-react';
import type { Insight } from '../../lib/scout';

export function InsightList({ items }: { items: Insight[] }) {
  return (
    <ul className="insight-list">
      {items.map((item, i) => (
        <li key={i} className={`insight-item insight-${item.tone}`}>
          <span className="insight-icon">
            {item.tone === 'positive' ? <TrendingUp size={15} /> : item.tone === 'negative' ? <TrendingDown size={15} /> : <Info size={15} />}
          </span>
          <div>
            <strong>{item.title}</strong>
            <p>{item.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
