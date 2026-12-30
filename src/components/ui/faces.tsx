import type { CSSProperties } from 'react';

/** Validated for colour-blind separation on both themes. Always shown with a name. */
export const SLICE_COLORS = ['#2f6fde', '#d9622b', '#0e9a7a', '#b8479e', '#b07d00', '#6a55d9'];

/** For people without a colour of their own, such as "You". */
export const PLAIN_COLOR = '#6b6b66';

export interface Person {
  id: string;
  name: string;
  image?: string;
  /** Share of a mix, 0 to 1. */
  share: number;
  color: string;
}

export function initials(name: string): string {
  return name.trim().split(/[\s_-]+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
}

export function colorFor(name: string): string {
  const sum = [...name].reduce((s, c) => s + c.charCodeAt(0), 0);
  return SLICE_COLORS[sum % SLICE_COLORS.length];
}

export function Face({ name, image, size = 44, color }: { name: string; image?: string; size?: number; color?: string }) {
  const style = { width: size, height: size, fontSize: size * 0.38, '--slice': color ?? colorFor(name) } as CSSProperties;
  return (
    <span className="face" translate="no" style={style} aria-hidden="true">
      {image ? <img src={image} alt="" /> : initials(name)}
    </span>
  );
}

/** One opponent made of several players: a portrait cut into strips by share. */
export function MixFace({ people, size = 44 }: { people: Person[]; size?: number }) {
  const active = people.filter((p) => p.share > 0);
  if (active.length === 0) return <Face name="?" size={size} />;
  if (active.length === 1) return <Face name={active[0].name} image={active[0].image} color={active[0].color} size={size} />;
  return (
    <span className="mixface" style={{ width: size, height: size }} aria-hidden="true">
      {active.map((p) => (
        <span key={p.id} className="mixface-slice" style={{ flex: p.share, '--slice': p.color, '--w': `${size}px` } as CSSProperties}>
          {p.image && <img src={p.image} alt="" />}
        </span>
      ))}
    </span>
  );
}
