/** Colours drawn on top of the board. They must read on light and dark boards alike. */
export const ARROW = { drawn: '#f58a2a', hint: '#5cb344' } as const;

/** First, second and third choice of the engine. */
export const RANK_COLORS = ['#5cb344', '#3a8ff0', '#f8bf34'];

/** Classic annotation marks, by review class. Only moves worth a second look get one. */
export const MARK_COLORS = { brilliant: '#14816f', great: '#2065bd', slip: '#9a6a00', mistake: '#c0581a', blunder: '#c0392b' } as const;
