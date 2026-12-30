import type { Difficulty } from '../../types';

export const STRENGTH_LABEL: Record<Difficulty, string> = {
  [-600]: 'Very easy',
  [-400]: 'Easy',
  [-200]: 'A bit easier',
  0: 'Their real strength',
  200: 'A bit harder',
  400: 'Hard',
  600: 'Very hard',
};
