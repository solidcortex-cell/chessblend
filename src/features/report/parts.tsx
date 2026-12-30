import type { ReactNode } from 'react';
import type { ArchetypeId } from '../../lib/archetypes';
import type { Insight } from '../../lib/scout';
import { legendPortrait } from '../../lib/legendPortraits';
import { withoutSampleNotes } from '../../lib/labels';
import { useLanguage } from '../../i18n';
import { ScoreStrip } from '../../components/ui';

/** The famous player each style is modelled on. */
const MODEL: Record<ArchetypeId, string> = { aggressor: 'tal', boa: 'karpov', universal: 'fischer', 'iron-wall': 'petrosian', endgame: 'capablanca', romantic: 'morphy' };

export function modelPortrait(id: ArchetypeId): string | undefined {
  return legendPortrait(MODEL[id]);
}

export function Facts({ items }: { items: { label: string; value: ReactNode; note?: ReactNode }[] }) {
  return (
    <dl className="facts">
      {items.map((item) => (
        <div key={item.label}><dt>{item.label}{item.note && <span className="muted small">{item.note}</span>}</dt><dd className="num">{item.value}</dd></div>
      ))}
    </dl>
  );
}

/** Report advice without the sample sizes. Translations are made from the full sentence, so they keep them. */
export function Detail({ children }: { children: string }) {
  const { language } = useLanguage();
  return <p>{language === 'en' ? withoutSampleNotes(children) : children}</p>;
}

export function Insights({ items, empty }: { items: Insight[]; empty: string }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  return <ul className="insights">{items.map((item) => <li key={item.title}><strong>{item.title}</strong><Detail>{item.detail}</Detail></li>)}</ul>;
}

export interface Scored {
  key: string;
  name: string;
  wins: number;
  draws: number;
  losses: number;
  games: number;
  scorePct: number;
  note?: string;
}

/** A list of openings or rivals with their results. */
export function ScoredList({ rows }: { rows: Scored[] }) {
  return (
    <ul className="scored">
      {rows.map((row) => (
        <li key={row.key}>
          <span className="scored-name">{row.name}{row.note && <span className="muted small">{row.note}</span>}</span>
          <ScoreStrip wins={row.wins} draws={row.draws} losses={row.losses} />
          <span className="muted small num">{row.games}×</span>
          <strong className="num">{Math.round(row.scorePct)}%</strong>
        </li>
      ))}
    </ul>
  );
}
