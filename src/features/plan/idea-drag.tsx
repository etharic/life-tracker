import { useCallback, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import type { BankEntry, Category } from '@/domain/types';
import { haptic } from '@/ui/haptics';
import { appleSpring } from '@/ui/motion';
import { colors, radius, space } from '@/ui/theme';

import { isSamePlace, landingTop, slotAt, type Block, type Lifted, type Slot } from './idea-slots';

/** Held this long, a row lifts off the page (a scroll that starts sooner stays a scroll). */
const HOLD_MS = 280;
/** Height of a pushed page's navigation bar under the status bar. */
const NAV_BAR = 44;
/** Near the top or bottom edge the page scrolls by itself, faster the nearer the finger is. */
const EDGE = 90;
const EDGE_SPEED = 720;
const LIFT = appleSpring(0.25);
const LAND = appleSpring(0.28);

export interface Dragged {
  entry: BankEntry;
  from: Category;
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * Drag and drop between the sections of an ideas page. Hold a row and it lifts; a line shows where
 * it would land; near an edge the page scrolls along. Everything is measured along the page's own
 * content, and the lifted row is drawn there too, so scrolling and dragging never drift apart.
 */
export function useIdeaDrag(onDrop: (entry: BankEntry, slot: Slot) => void) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useAnimatedRef<ScrollViewInstance>();
  const origin = useRef<ViewInstance>(null);
  const rowViews = useRef(new Map<string, ViewInstance>());
  const blockViews = useRef(new Map<Category, ViewInstance>());
  const layoutRef = useRef<{ entry: BankEntry; lifted: Lifted; blocks: Block[] } | null>(null);
  const contentHeight = useRef(0);
  const liftedAt = useRef(0);
  const slotRef = useRef<Slot | null>(null);
  /** Let go, and on its way to its place. */
  const landing = useRef(false);

  const [dragged, setDragged] = useState<Dragged | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  /** The finger's height on the screen. */
  const finger = useSharedValue(0);
  const offset = useSharedValue(0);
  const startOffset = useSharedValue(0);
  const limits = useSharedValue({ min: 0, max: 0, top: 0, bottom: 0 });
  /** The lifted row's middle, at the start. */
  const middle = useSharedValue(0);
  const blocks = useSharedValue<Block[]>([]);
  /** The idea being dragged; '' when none is, or once it is let go. */
  const activeId = useSharedValue('');
  const lift = useSharedValue(0);

  const registerOrigin = useCallback((v: ViewInstance | null) => void (origin.current = v), []);
  const registerRow = useCallback((id: string, v: ViewInstance | null) => {
    if (v) rowViews.current.set(id, v);
    else rowViews.current.delete(id);
  }, []);
  const registerBlock = useCallback((c: Category, v: ViewInstance | null) => {
    if (v) blockViews.current.set(c, v);
    else blockViews.current.delete(c);
  }, []);

  const showSlot = useCallback((category: Category, before: string | null) => {
    const l = layoutRef.current;
    if (!l || landing.current) return;
    const next = { category, before };
    if (slotRef.current) haptic.select();
    slotRef.current = next;
    // No line beside the row's own place, where nothing would change.
    setSlot(isSamePlace(l.blocks, l.lifted, next) ? null : next);
  }, []);

  const autoScroll = useFrameCallback((frame) => {
    'worklet';
    if (!activeId.get()) return;
    const { min, max, top, bottom } = limits.get();
    const f = finger.get();
    const pull = f < top ? -Math.min(1, (top - f) / EDGE) : f > bottom ? Math.min(1, (f - bottom) / EDGE) : 0;
    if (!pull) return;
    const step = (pull * EDGE_SPEED * Math.min(32, frame.timeSincePreviousFrame ?? 16)) / 1000;
    const next = Math.max(min, Math.min(max, offset.get() + step));
    if (next === offset.get()) return;
    offset.set(next);
    scrollTo(scrollRef, 0, next, false);
  }, false);

  // Which section, and between which rows, the middle of the lifted row is over.
  useAnimatedReaction(
    () => {
      if (!activeId.get()) return null;
      const s = slotAt(blocks.get(), middle.get() + y.get() + offset.get() - startOffset.get());
      return s ? `${s.category}|${s.before ?? ''}` : null;
    },
    (now, was) => {
      if (now === was || now === null) return;
      const [category, before] = now.split('|');
      scheduleOnRN(showSlot, category as Category, before || null);
    },
  );

  /**
   * `inUse`: the ideas in use, by section, as shown. `inRow` and `touch`: how far down the row the
   * finger is, and how far down the screen.
   */
  const begin = (
    entry: BankEntry,
    from: Category,
    inUse: Partial<Record<Category, string[]>>,
    inRow: number,
    touch: number,
  ) => {
    const o = origin.current?.getBoundingClientRect();
    const r = rowViews.current.get(entry.id)?.getBoundingClientRect();
    if (!o || !r || layoutRef.current) return;
    const found: Block[] = [];
    for (const [category, v] of blockViews.current) {
      const b = v.getBoundingClientRect();
      const rows = (inUse[category] ?? []).flatMap((id) => {
        const q = rowViews.current.get(id)?.getBoundingClientRect();
        return q ? [{ id, top: q.top - o.top, bottom: q.bottom - o.top }] : [];
      });
      found.push({ category, top: b.top - o.top, bottom: b.bottom - o.top, rows });
    }
    found.sort((a, b) => a.top - b.top);
    const d: Dragged = { entry, from, top: r.top - o.top, left: r.left - o.left, width: r.width, height: r.height };
    layoutRef.current = {
      entry,
      lifted: { id: entry.id, retired: entry.retired, from, top: d.top, height: d.height },
      blocks: found,
    };
    slotRef.current = null;
    landing.current = false;
    liftedAt.current = Date.now();
    // The same point is known on the page and on the screen: the difference is how far it is scrolled.
    const scrolled = d.top + inRow - touch;
    const under = insets.top + NAV_BAR;
    limits.set({
      min: Math.min(scrolled, -under),
      max: Math.max(scrolled, contentHeight.current - windowHeight + insets.bottom),
      top: under + EDGE,
      bottom: windowHeight - insets.bottom - EDGE,
    });
    x.set(0);
    y.set(0);
    offset.set(scrolled);
    startOffset.set(scrolled);
    middle.set(d.top + d.height / 2);
    blocks.set(found);
    lift.set(withSpring(1, LIFT));
    activeId.set(entry.id);
    autoScroll.setActive(true);
    haptic.commit();
    setDragged(d);
  };

  const settle = (to: Slot | null) => {
    const l = layoutRef.current;
    layoutRef.current = null;
    if (l && to) onDrop(l.entry, to);
    setSlot(null);
    setDragged(null);
  };

  const end = (id: string, canceled: boolean) => {
    const l = layoutRef.current;
    if (!l || l.lifted.id !== id || landing.current) return;
    landing.current = true;
    liftedAt.current = Date.now();
    activeId.set('');
    autoScroll.setActive(false);
    const s = slotRef.current;
    const to = !canceled && s && !isSamePlace(l.blocks, l.lifted, s) ? s : null;
    if (to) haptic.commit();
    const top = to ? landingTop(l.blocks, l.lifted, to) : l.lifted.top;
    lift.set(withSpring(0, LAND));
    x.set(withSpring(0, LAND));
    y.set(
      withSpring(top - l.lifted.top - (offset.get() - startOffset.get()), LAND, () => {
        'worklet';
        scheduleOnRN(settle, to);
      }),
    );
  };

  const liftedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: y.get() + offset.get() - startOffset.get() },
      { scale: 1 + 0.02 * lift.get() },
    ],
    shadowOpacity: 0.18 * lift.get(),
  }));

  return {
    scrollRef,
    registerOrigin,
    registerRow,
    registerBlock,
    touch: { x, y, finger, activeId },
    dragged,
    slot,
    begin,
    end,
    liftedStyle,
    /** True just after a drag, when the touch that ends it could still read as a tap. */
    justDragged: () => Date.now() - liftedAt.current < 500,
    onContentSizeChange: (_w: number, h: number) => void (contentHeight.current = h),
  };
}

export type IdeaDrag = ReturnType<typeof useIdeaDrag>;

/** A row that lifts off the page when held. */
export function DragRow({
  id,
  drag,
  enabled,
  onLift,
  children,
}: {
  id: string;
  drag: IdeaDrag;
  enabled: boolean;
  onLift: (inRow: number, touch: number) => void;
  children: ReactNode;
}) {
  const { x, y, finger, activeId } = drag.touch;
  const { registerRow, end } = drag;
  const pan = usePanGesture({
    enabled,
    activateAfterLongPress: HOLD_MS,
    maxPointers: 1,
    onActivate: (e) => {
      'worklet';
      finger.set(e.absoluteY);
      scheduleOnRN(onLift, e.y, e.absoluteY);
    },
    onUpdate: (e) => {
      'worklet';
      if (activeId.get() !== id) return;
      x.set(e.translationX);
      y.set(e.translationY);
      finger.set(e.absoluteY);
    },
    onDeactivate: (e) => {
      'worklet';
      scheduleOnRN(end, id, e.canceled);
    },
  });
  const ref = useCallback((v: ViewInstance | null) => registerRow(id, v), [registerRow, id]);
  return (
    <GestureDetector gesture={pan}>
      <View ref={ref} collapsable={false} style={drag.dragged?.entry.id === id && styles.leftBehind}>
        {children}
      </View>
    </GestureDetector>
  );
}

/** The top of the page's content, which every height is measured from. */
export function DragOrigin({ register }: { register: IdeaDrag['registerOrigin'] }) {
  return <View ref={register} collapsable={false} pointerEvents="none" style={styles.origin} />;
}

/** The lifted row, over everything else on the page. */
export function DragOverlay({ drag, children }: { drag: IdeaDrag; children: ReactNode }) {
  const d = drag.dragged;
  if (!d) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      style={[styles.overlay, { top: d.top, left: d.left, width: d.width, minHeight: d.height }, drag.liftedStyle]}
    >
      {children}
    </Animated.View>
  );
}

/** The line where the idea would land. */
export function DropLine({ at }: { at: 'top' | 'bottom' }) {
  return <View pointerEvents="none" style={[styles.line, at === 'top' ? styles.lineTop : styles.lineBottom]} />;
}

const styles = StyleSheet.create({
  origin: { position: 'absolute', top: 0, left: 0, width: 1, height: 1 },
  leftBehind: { opacity: 0.25 },
  overlay: {
    position: 'absolute',
    zIndex: 10,
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.section,
    borderCurve: 'continuous',
    shadowColor: '#000000',
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  line: {
    position: 'absolute',
    left: space.l,
    right: space.l,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.accent,
  },
  lineTop: { top: 0 },
  lineBottom: { bottom: 0 },
});
