import { MARK_COLORS } from '../../components/board';
import type { ReviewClass } from '../../lib/review';

/** Classic annotation marks. Only moves worth a second look get one. */
export const MOVE_MARK: Partial<Record<ReviewClass, { label: string; color: string }>> = {
  brilliant: { label: '!!', color: MARK_COLORS.brilliant },
  great: { label: '!', color: MARK_COLORS.great },
  inaccuracy: { label: '?!', color: MARK_COLORS.slip },
  miss: { label: '?', color: MARK_COLORS.mistake },
  mistake: { label: '?', color: MARK_COLORS.mistake },
  blunder: { label: '??', color: MARK_COLORS.blunder },
};
