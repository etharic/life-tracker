import { router, type Href } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import Animated, {
  interpolate,
  LayoutAnimationConfig,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';

import type { Prompt } from '@/domain/prompts';
import { clearPrompts } from '@/state/deletions';
import { haptic } from '@/ui/haptics';
import { appleSpring, enterSoft, exitSoft, layoutMove } from '@/ui/motion';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { removeAction, SwipeRow } from '@/ui/swipe-row';
import { T } from '@/ui/text';
import { colors, radius, space, TARGET } from '@/ui/theme';

export function promptHref(p: Prompt): Href {
  switch (p.kind) {
    case 'week-close':
      return `/week-close/${p.ref}`;
    case 'week-start':
      return `/week-start/${p.ref}`;
    case 'setup':
      return `/setup/${p.ref}`;
    case 'month-close':
      return `/month-close/${p.ref}`;
    case 'year-close':
      return `/year-review/${p.ref}`;
    case 'backup':
      return p.ref === 'copy' ? '/drive' : p.ref === 'photos' ? '/photos' : '/backup';
  }
}

/** The pile opens and folds on one spring; a tap halfway turns it round. */
const FAN = appleSpring(0.38);
/** The line over a pile: how many there are. */
const HEAD = 34;
/** Between cards when fanned out, and how much of the next one shows when piled. */
const GAP = space.s;
const EDGE = 8;
/** Only two edges show behind the front one, as with notifications on the iPhone. */
const BEHIND = 2;

const clear = (prompts: Prompt[]) => {
  haptic.commit();
  clearPrompts(prompts);
};

function Reminder({ prompt }: { prompt: Prompt }) {
  return (
    <View style={styles.line}>
      <View style={styles.flex}>
        <T variant="headline">{prompt.title}</T>
        <T variant="footnote" tone="ink2">
          {prompt.detail}
        </T>
      </View>
      <Press
        onPress={() => router.push(promptHref(prompt))}
        hitSlop={8}
        accessibilityLabel={`Open ${prompt.title.toLowerCase()}`}
        style={styles.open}
      >
        <T variant="subhead" weight="600" chrome tone="onAccent">
          Open
        </T>
      </Press>
    </View>
  );
}

/**
 * What is due, at the top of Today. Never a pop-up, never red. Several wait as one pile, like
 * notifications on the iPhone: the oldest in front, fully usable, the edges of the others behind
 * it. A tap fans the pile out into the list and another folds it back. Swiped left, one is cleared
 * (or, on the closed pile, all of them), with Undo for a few seconds; it then waits in Plan, under
 * Cleared from Today, while it is still worth doing.
 */
export function PromptCard({ prompts: all }: { prompts: Prompt[] }) {
  // Upkeep (the backup) is not a ritual of the day: it waits in one quiet row at the end of Today.
  const prompts = all.filter((p) => p.kind !== 'backup');
  const n = prompts.length;
  const [open, setOpen] = useState(false);
  if (open && n < 2) setOpen(false);
  // Every card is as tall as the tallest, so the edges behind line up.
  const [tall, setTall] = useState(0);
  const measure = useRef<ViewInstance>(null);
  const titles = prompts.map((p) => p.title + p.detail).join();
  useLayoutEffect(() => {
    // Read before anything is painted: the pile is never seen finding its size.
    const h = measure.current?.getBoundingClientRect().height ?? 0;
    if (h) setTall(h);
  }, [titles]);

  const fan = useSharedValue(0);
  const count = useSharedValue(n);
  const size = useSharedValue(0);
  useEffect(() => fan.set(withSpring(open ? 1 : 0, FAN)), [open, fan]);
  useEffect(() => count.set(withSpring(n, FAN)), [n, count]);
  useLayoutEffect(() => size.set(tall), [tall, size]);

  const box = useAnimatedStyle(() => {
    const c = count.get();
    const h = size.get();
    const head = HEAD * Math.max(0, Math.min(1, c - 1));
    const piled = h * Math.min(1, c) + EDGE * Math.max(0, Math.min(BEHIND, c - 1));
    const listed = h * c + GAP * Math.max(0, c - 1);
    return {
      height: head + interpolate(fan.get(), [0, 1], [piled, listed]),
      // The last one gone, the room it took on the page closes with it.
      marginBottom: -space.l * (1 - Math.min(1, c)),
    };
  });
  const headStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, count.get() - 1)) }));
  const arrow = useAnimatedStyle(() => ({ transform: [{ rotate: `${fan.get() * 180}deg` }] }));

  const toggle = () => {
    haptic.select();
    setOpen((o) => !o);
  };
  const [shownOnce, setShownOnce] = useState(n > 0);
  if (n && !shownOnce) setShownOnce(true);
  if (!shownOnce) return null;

  const word = `${n} things to do`;
  return (
    <Animated.View style={box}>
      {/* Lays every reminder out once, unseen, to know the tallest. */}
      <View ref={measure} style={styles.probe} pointerEvents="none" accessibilityElementsHidden>
        <View style={styles.probeRow}>
          {prompts.map((p) => (
            <View key={p.id} style={styles.probeCell}>
              <View style={styles.card}>
                <Reminder prompt={p} />
              </View>
            </View>
          ))}
        </View>
      </View>
      {n > 1 ? (
        <Animated.View style={headStyle}>
          <Press
            onPress={toggle}
            style={styles.head}
            accessibilityLabel={word}
            accessibilityState={{ expanded: open }}
            accessibilityHint={open ? 'Folds them into a pile' : 'Shows them all'}
            accessibilityActions={[{ name: 'clear', label: 'Clear all' }]}
            onAccessibilityAction={(e) => e.nativeEvent.actionName === 'clear' && clear(prompts)}
          >
            <T variant="subhead" weight="600" style={styles.noticeText} chrome>
              {word}
            </T>
            <Animated.View style={arrow}>
              <Icon name="chevron.down" size={12} color={colors.notice} weight="semibold" />
            </Animated.View>
          </Press>
        </Animated.View>
      ) : null}
      <View style={styles.flex}>
        <SwipeRow
          round
          enabled={!open && n > 1}
          left={removeAction('Clear')}
          onSwipe={() => clear(prompts)}
          key={n ? 'pile' : 'gone'}
        >
          <View style={{ height: Math.max(tall, n * (tall + GAP)) }}>
            <LayoutAnimationConfig skipEntering>
              {prompts.map((p, i) => (
                <Placed key={p.id} at={i} fan={fan} size={size}>
                  <SwipeRow round enabled={open || n === 1} left={removeAction('Clear')} onSwipe={() => clear([p])}>
                    <Press
                      feedback={n > 1 ? 'scale' : 'highlight'}
                      disabled={n < 2}
                      onPress={toggle}
                      accessible={open || i === 0}
                      accessibilityRole="summary"
                      accessibilityLabel={`${p.title}. ${p.detail}`}
                      accessibilityHint="Swipe up or down for Open and Clear"
                      accessibilityActions={[
                        { name: 'open', label: 'Open' },
                        { name: 'clear', label: 'Clear' },
                      ]}
                      onAccessibilityAction={(e) =>
                        e.nativeEvent.actionName === 'clear' ? clear([p]) : router.push(promptHref(p))
                      }
                      style={[styles.card, styles.solid, { minHeight: tall || undefined }]}
                    >
                      <Reminder prompt={p} />
                    </Press>
                  </SwipeRow>
                </Placed>
              ))}
            </LayoutAnimationConfig>
          </View>
        </SwipeRow>
      </View>
    </Animated.View>
  );
}

/** One card, in the pile or in the list, or anywhere between: its place is one number. */
function Placed({
  at,
  fan,
  size,
  children,
}: {
  at: number;
  fan: SharedValue<number>;
  size: SharedValue<number>;
  children: React.ReactNode;
}) {
  const place = useSharedValue(at);
  useEffect(() => place.set(withSpring(at, FAN)), [at, place]);
  const style = useAnimatedStyle(() => {
    const p = place.get();
    const f = fan.get();
    const h = size.get();
    const back = Math.min(p, BEHIND);
    const scale = 1 - 0.05 * back * (1 - f);
    const piled = EDGE * back + (h * (1 - scale)) / 2;
    return {
      opacity: p <= BEHIND ? 1 : interpolate(f, [0, 0.4], [Math.max(0, 1 - (p - BEHIND)), 1], 'clamp'),
      transform: [{ translateY: interpolate(f, [0, 1], [piled, p * (h + GAP)]) }, { scale }],
    };
  });
  return (
    <Animated.View entering={enterSoft} exiting={exitSoft} style={[styles.placed, { zIndex: 100 - at }, style]}>
      {children}
    </Animated.View>
  );
}

/**
 * Upkeep at the foot of Today, one row (as iOS Settings suggests things): what is due and why, the
 * whole row opens it. It never leads the day.
 */
export function UpkeepRow({ prompts }: { prompts: Prompt[] }) {
  const p = prompts.find((x) => x.kind === 'backup');
  if (!p) return null;
  return (
    <Animated.View exiting={exitSoft} layout={layoutMove}>
      <Press
        feedback="highlight"
        onPress={() => router.push(promptHref(p))}
        accessibilityLabel={`${p.title}. ${p.detail}`}
        accessibilityHint="Opens it"
        style={styles.upkeep}
      >
        <View style={styles.upkeepIcon}>
          <Icon name="externaldrive" size={16} color={colors.accent} weight="semibold" />
        </View>
        <View style={styles.flex}>
          <T variant="subhead" weight="600">
            {p.title}
          </T>
          <T variant="footnote" tone="ink2" numberOfLines={2}>
            {p.detail}
          </T>
        </View>
        <Icon name="chevron.right" size={13} color={colors.ink3} weight="semibold" />
      </Press>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  upkeep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    padding: space.m,
    borderRadius: radius.section,
    borderCurve: 'continuous',
    backgroundColor: colors.noticeSoft,
  },
  upkeepIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1, gap: 2 },
  noticeText: { color: colors.notice },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s, height: HEAD, paddingHorizontal: space.xs },
  placed: { position: 'absolute', left: 0, right: 0, top: 0 },
  // What is due: a clay box, the one kind of box the app keeps, so the eye goes to it.
  card: { padding: space.l, justifyContent: 'center' },
  solid: {
    backgroundColor: colors.noticeSoft,
    borderRadius: radius.section,
    borderCurve: 'continuous',
    // The thin line that tells one card of the pile from the next.
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.edge,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  open: {
    minHeight: 36,
    minWidth: TARGET + 8,
    paddingHorizontal: space.l,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentStrong,
  },
  probe: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0, overflow: 'hidden' },
  probeRow: { flexDirection: 'row' },
  // Side by side, each a full page wide: the row is as tall as the tallest.
  probeCell: { width: '100%', flexShrink: 0 },
});
