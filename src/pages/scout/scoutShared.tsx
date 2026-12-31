import type { ReactNode } from 'react';
import {
  BookOpen,
  Brain,
  Crosshair,
  Lightbulb,
  Radar,
  Repeat,
  Shield,
  Sparkles,
  Swords,
  Target,
  Users,
} from 'lucide-react';
import { TIME_CLASSES, type GameFilter, type TimeClass } from '../../types';
import type { Insight, ScoutData } from '../../lib/scout';
import type { ArchetypeId, ArchetypeResult } from '../../lib/archetypes';

export const TC_LABEL: Record<TimeClass, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  correspondence: 'Correspondence',
  other: 'Other',
};

export type ScoutTab = 'overview' | 'phases' | 'psychology' | 'openings' | 'tactics' | 'rivals';

export const SCOUT_TABS: { id: ScoutTab; label: string; icon: ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <Radar size={15} /> },
  { id: 'phases', label: 'Phases', icon: <Target size={15} /> },
  { id: 'psychology', label: 'Psychology', icon: <Brain size={15} /> },
  { id: 'openings', label: 'Openings', icon: <BookOpen size={15} /> },
  { id: 'tactics', label: 'Tactics', icon: <Crosshair size={15} /> },
  { id: 'rivals', label: 'Rivals', icon: <Users size={15} /> },
];

export const ARCHETYPE_ICON: Record<ArchetypeId, ReactNode> = {
  aggressor: <Swords size={22} />,
  boa: <Repeat size={22} />,
  universal: <Sparkles size={22} />,
  'iron-wall': <Shield size={22} />,
  endgame: <Target size={22} />,
  romantic: <Lightbulb size={22} />,
};

export function countInsights(items: Insight[], tone?: Insight['tone']) {
  return tone ? items.filter((i) => i.tone === tone).length : items.length;
}

export function sameFilter(a: GameFilter, b: GameFilter): boolean {
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.color === b.color &&
    a.timeClasses.length === b.timeClasses.length &&
    TIME_CLASSES.every((tc) => a.timeClasses.includes(tc) === b.timeClasses.includes(tc))
  );
}

export function overallStyleExplanation(scout: ScoutData, archetype: ArchetypeResult | null): string {
  const value = (key: string) => scout.overview.style.find((s) => s.key === key)?.value ?? null;
  const word = (v: number | null) => (v === null ? 'pending' : v >= 67 ? 'high' : v >= 34 ? 'moderate' : 'low');
  let text = `In this sample the player has ${word(value('aggression'))} aggression, ${word(value('tactics'))} tactical play and ${word(value('endgame'))} endgame conversion.`;
  if (archetype) {
    text += ` The closest model is ${archetype.archetype.name} (${archetype.archetype.legend}): ${archetype.archetype.tagline.toLowerCase()}.`;
  }
  return `${text} These scores describe habits in this sample. They are not ratings or percentile ranks.`;
}
