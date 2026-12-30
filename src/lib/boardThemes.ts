export interface BoardTheme {
  name: string;
  light: string;
  dark: string;
}

export const LIGHT_BOARDS: BoardTheme[] = [
  { name: 'Slate', light: '#eceef0', dark: '#8798ad' },
  { name: 'Green', light: '#eeeed2', dark: '#739552' },
  { name: 'Wood', light: '#f0d9b5', dark: '#b58863' },
  { name: 'Sea', light: '#dee8f1', dark: '#6b8fae' },
  { name: 'Violet', light: '#e8e1f2', dark: '#8471a8' },
];

/**
 * Easy on the eyes at night. The light squares stay mid-toned and the dark
 * ones muted, so both white and black pieces stand out on either.
 */
export const DARK_BOARDS: BoardTheme[] = [
  { name: 'Charcoal', light: '#a3a29d', dark: '#64625e' },
  { name: 'Midnight', light: '#8c9dba', dark: '#465a7d' },
  { name: 'Forest', light: '#9bb091', dark: '#4d6b50' },
  { name: 'Walnut', light: '#b7977a', dark: '#74523a' },
  { name: 'Plum', light: '#a592b8', dark: '#644d80' },
  { name: 'Ember', light: '#b98d85', dark: '#7a4541' },
  { name: 'Teal', light: '#8bb0af', dark: '#38676a' },
  { name: 'Night', light: '#9aa7a1', dark: '#4a5c55' },
];
