import type { ReactNode } from 'react';

export interface IconProps {
  size?: number;
}

export type Icon = (props: IconProps) => ReactNode;

/**
 * House style for every icon: solid shapes on a 32 unit grid, no outlines,
 * light from the top left. Each material has a light, a base and a shade tone.
 */
export const tone = {
  red: ['#ff8468', '#ea5440', '#b93728'],
  orange: ['#ffb057', '#f58a2a', '#c96513'],
  gold: ['#ffe07a', '#f8bf34', '#d18f12'],
  green: ['#93d66b', '#5cb344', '#3b8630'],
  teal: ['#63dcc4', '#25b39b', '#14816f'],
  blue: ['#74bdff', '#3a8ff0', '#2065bd'],
  purple: ['#b99bff', '#8a63e6', '#623fb5'],
  pink: ['#ffb0c4', '#f47c9b', '#c9506f'],
  wood: ['#d79a62', '#b07140', '#7f4c28'],
  cream: ['#fff6e0', '#f1ddb5', '#cfb381'],
  steel: ['#e4eaf1', '#b9c4d1', '#8492a3'],
  dark: ['#6b7686', '#454f5f', '#2c3440'],
} as const;

export function icon(name: string, art: ReactNode): Icon {
  function DrawnIcon({ size = 24 }: IconProps) {
    return (
      <svg className="icon" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false">
        {art}
      </svg>
    );
  }
  DrawnIcon.displayName = `${name}Icon`;
  return DrawnIcon;
}
