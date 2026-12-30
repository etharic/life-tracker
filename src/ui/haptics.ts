import * as Haptics from 'expo-haptics';

/** One per user action, always paired with a visual change. Never on navigation. */
export const haptic = {
  /** A tick, a feeling chosen, a segment changed. */
  select: () => void Haptics.selectionAsync().catch(() => undefined),
  /** Something committed: a card finished, a sheet saved. */
  commit: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined),
  /** Something is still missing: a light double tap, not an alarm. */
  warn: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => undefined),
  success: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined),
};
