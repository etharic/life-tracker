import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import {
  ScrollView,
  Settings,
  StyleSheet,
  View,
  type ScrollViewInstance,
  type ScrollViewProps,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollViewMarker } from 'react-native-screens/experimental';

import { Icon } from './icon';
import { reveal, useFieldInSight, useKeyboardRoom } from './keyboard';
import { Reveal } from './missing';
import { Press } from './press';
import { Room } from './backdrop';
import { T } from './text';
import { useBoxed } from './boxed';
import { UndoBar } from './undo-bar';
import { colors, elevation, GUTTER, radius, space, TARGET } from './theme';

// ---------- Screen ----------

interface ScreenProps extends ScrollViewProps {
  children: ReactNode;
  /** Tab roots draw their own header below the status bar; pushed screens sit under a native header. */
  topInset?: boolean;
  /** The page's buttons, always in sight: they rise with the keyboard. */
  footer?: ReactNode;
  /** Set when the page needs to move its own scroll (Look back's quick search goes to the top). */
  scrollRef?: RefObject<ScrollViewInstance | null>;
  /**
   * A tab's own page (Today, Month, Look back, Plan): its scroll view is handed to the tab bar,
   * which then shrinks to one circle on a scroll down (iOS 26). iOS cannot find it on its own
   * through the stack each tab holds.
   */
  tabRoot?: boolean;
  /** A round + waits in the bottom right corner: Undo shows above it. */
  plus?: boolean;
  /** One of several pages side by side, with the buttons under all of them (ui/flow). */
  inFlow?: boolean;
}

export function Screen({
  children,
  topInset,
  footer,
  contentContainerStyle,
  scrollRef,
  tabRoot,
  plus,
  inFlow,
  ...rest
}: ScreenProps) {
  const own = useRef<ScrollViewInstance>(null);
  const ref = scrollRef ?? own;
  useFieldInSight(!!footer || !!inFlow, ref);
  const bring = (v: ViewInstance | null) => reveal(ref.current, v);
  // Simulator check only: `-LTScroll 700` scrolls down that far, so screenshots reach lower parts.
  useEffect(() => {
    const v: unknown = Settings.get('LTScroll');
    const y = Number(v);
    if (v !== 'end' && !y) return;
    const go = () =>
      v === 'end' ? ref.current?.scrollToEnd({ animated: false }) : ref.current?.scrollTo({ y, animated: false });
    // Twice: a page whose lower parts appear a moment later is still scrolled to its real end.
    const t = [setTimeout(go, 2000), setTimeout(go, 4500)];
    return () => t.forEach(clearTimeout);
  }, [ref]);
  const scroll = (
    <ScrollView
      ref={ref}
      contentInsetAdjustmentBehavior="automatic"
      // A page with a button bar gets shorter instead, since the bar rises above the keyboard.
      automaticallyAdjustKeyboardInsets={!footer && !inFlow}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: topInset ? space.xs : space.s,
          // The system already insets the content for the tab bar and the home indicator
          // (contentInsetAdjustmentBehavior), so only a little breathing room is added.
          paddingBottom: space.xl,
        },
        contentContainerStyle,
      ]}
      {...rest}
    >
      {children}
    </ScrollView>
  );
  const page = (
    <Reveal.Provider value={bring}>
      {tabRoot ? <ScrollViewMarker style={styles.flex}>{scroll}</ScrollViewMarker> : scroll}
      {footer ? <FooterBar>{footer}</FooterBar> : inFlow ? null : <UndoBar lift={plus ? 52 + space.m : 0} />}
    </Reveal.Provider>
  );
  // One of several pages side by side lies on the room they share.
  return inFlow ? <View style={styles.flex}>{page}</View> : <Room style={styles.screen}>{page}</Room>;
}

/** The buttons at the bottom of a page, always in sight: they ride up on the keyboard and back down with it. */
export function FooterBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const room = useKeyboardRoom(insets.bottom + space.m);
  return (
    <View style={styles.footer}>
      <UndoBar above />
      {children}
      <Animated.View style={room} />
    </View>
  );
}

// ---------- Header (tab roots and flows) ----------

/** The top of a tab: one line, the title in the serif face, a quiet accessory on the right. */
export function TopBar({
  title,
  trailing,
  cover,
}: {
  title: string;
  trailing?: ReactNode;
  /** Shown in the title's place while `shown` is 1 (the streak's record, while its flame is held). */
  cover?: { shown: SharedValue<number>; content: ReactNode };
}) {
  const titleStyle = useAnimatedStyle(() => ({ opacity: cover ? 1 - cover.shown.get() : 1 }));
  const coverStyle = useAnimatedStyle(() => ({
    opacity: cover ? cover.shown.get() : 0,
    transform: [{ translateY: cover ? (1 - cover.shown.get()) * 6 : 0 }],
  }));
  return (
    <View style={styles.topBar}>
      <View style={styles.flex}>
        <Animated.View style={titleStyle}>
          <T variant="display" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
            {title}
          </T>
        </Animated.View>
        {cover ? (
          <Animated.View style={[styles.cover, coverStyle]} pointerEvents="none" importantForAccessibility="no">
            {cover.content}
          </Animated.View>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

export function ScreenHeader({
  overline,
  title,
  trailing,
  children,
}: {
  overline?: string;
  title: string;
  trailing?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <T variant="pageTitle" accessibilityRole="header" style={styles.headerTitle} numberOfLines={2}>
          {title}
        </T>
        {trailing}
      </View>
      {/* What the title belongs to (a date, a list) reads underneath it, not as a label above. */}
      {overline ? (
        <T variant="subhead" tone="ink2">
          {overline}
        </T>
      ) : null}
      {children}
    </View>
  );
}

// ---------- Sections ----------

export function SectionLabel({ children, trailing }: { children: string; trailing?: ReactNode }) {
  return (
    <View style={styles.sectionLabel}>
      <T variant="overline" tone="ink2" accessibilityRole="header">
        {children}
      </T>
      {trailing}
    </View>
  );
}

interface SectionProps {
  title?: string;
  count?: string;
  action?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Content runs edge to edge (rows draw their own padding). */
  flush?: boolean;
  /** notice: a clay box, for what is waiting for you (the one kind of box the app keeps). */
  tone?: 'surface' | 'notice';
}

/**
 * A grouped section, on the paper: its title over a hairline rule (as in Things), the content
 * under it. No card, no fill, no corners.
 */
export function Section(props: SectionProps) {
  return useBoxed() ? <BoxedSection {...props} /> : <PaperSection {...props} />;
}

/** The card the app's sections were before: a white card on the paper, a hairline, a soft shadow. */
function BoxedSection({ title, count, action, children, style, flush }: SectionProps) {
  return (
    <View style={[styles.boxShadow, style]}>
      <View style={styles.box}>
        {title || count || action ? (
          <View style={[styles.boxHead, flush && styles.boxHeadFlush]}>
            {title ? (
              <T variant="subhead" weight="600" tone="ink2" accessibilityRole="header" style={styles.flex}>
                {title}
              </T>
            ) : (
              <View style={styles.flex} />
            )}
            {count ? (
              <T variant="subhead" tone="ink2" style={styles.tabular}>
                {count}
              </T>
            ) : null}
            {action}
          </View>
        ) : null}
        <View style={flush ? undefined : styles.boxBody}>{children}</View>
      </View>
    </View>
  );
}

function PaperSection({ title, count, action, children, style, flush, tone = 'surface' }: SectionProps) {
  // The shadow lives on an outer layer: a view that clips its corners cannot cast one.
  return (
    <View style={[styles.sectionShadow, style]}>
      <View style={[styles.section, tone === 'notice' ? styles.notice : flush && styles.sectionFlush]}>
        {title || count || action ? (
          <View
            style={[styles.sectionHead, tone === 'notice' ? styles.noticeHead : flush && styles.sectionHeadInFlush]}
          >
            {title ? (
              <T
                variant="subhead"
                weight="600"
                tone="ink2"
                accessibilityRole="header"
                style={[styles.flex, tone === 'notice' && styles.noticeTitle]}
              >
                {title}
              </T>
            ) : (
              <View style={styles.flex} />
            )}
            {count ? (
              <T variant="subhead" tone="ink2" style={styles.tabular}>
                {count}
              </T>
            ) : null}
            {action}
          </View>
        ) : null}
        <View style={flush ? undefined : styles.sectionBody}>{children}</View>
      </View>
    </View>
  );
}

export function Divider({ inset = space.l }: { inset?: number }) {
  return <View style={[styles.divider, { marginLeft: inset }]} />;
}

// ---------- Rows ----------

interface RowProps {
  title: string;
  detail?: string;
  value?: string;
  onPress?: () => void;
  leading?: ReactNode;
  trailing?: ReactNode;
  chevron?: boolean;
  accessibilityLabel?: string;
}

export function Row({
  title,
  detail,
  value,
  onPress,
  leading,
  trailing,
  chevron = !!onPress,
  accessibilityLabel,
}: RowProps) {
  const body = (
    <View style={styles.row}>
      {leading}
      <View style={styles.flex}>
        <T variant="body" numberOfLines={2}>
          {title}
        </T>
        {detail ? (
          <T variant="footnote" tone="ink2" numberOfLines={2}>
            {detail}
          </T>
        ) : null}
      </View>
      {value ? (
        <T variant="body" tone="ink2" style={styles.tabular}>
          {value}
        </T>
      ) : null}
      {trailing}
      {chevron ? <Icon name="chevron.right" size={13} color={colors.ink3} weight="semibold" /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Press
      feedback="highlight"
      onPress={onPress}
      accessibilityLabel={accessibilityLabel ?? [title, value, detail].filter(Boolean).join(', ')}
    >
      {body}
    </Press>
  );
}

/** Rows separated by inset hairlines; with leading icons, the line starts where the text does (iOS). */
export function Rows({ children, inset }: { children: ReactNode[]; inset?: number }) {
  const items = children.filter(Boolean);
  return (
    <View>
      {items.map((c, i) => (
        <View key={i}>
          {i > 0 ? <Divider inset={inset} /> : null}
          {c}
        </View>
      ))}
    </View>
  );
}

// ---------- Empty and quiet states ----------

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <T variant="headline" center>
        {title}
      </T>
      {body ? (
        <T variant="subhead" tone="ink2" center>
          {body}
        </T>
      ) : null}
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </View>
  );
}

/** One quiet line under a section or screen title: what this screen is. */
export function Explainer({ children }: { children: string }) {
  return (
    <T variant="subhead" tone="ink2" style={styles.explainer}>
      {children}
    </T>
  );
}

export const layout = StyleSheet.create({
  stack: { gap: space.l },
  stackLoose: { gap: space.xxl },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: GUTTER, gap: space.l },
  footer: {
    paddingHorizontal: GUTTER,
    paddingTop: space.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  header: { gap: 2, marginBottom: space.xs },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  cover: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', gap: 2 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m },
  headerTitle: { flexShrink: 1 },
  sectionLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.s,
    marginBottom: -space.xs,
    // iOS aligns a grouped section's header with the text inside its rows.
    paddingHorizontal: space.l,
  },
  boxShadow: { borderRadius: radius.section, backgroundColor: colors.surface, ...elevation.card },
  box: {
    backgroundColor: colors.surface,
    borderRadius: radius.section,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    overflow: 'hidden',
  },
  boxHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingTop: space.m + 2,
    paddingBottom: space.xs,
  },
  boxHeadFlush: { paddingBottom: space.xs },
  boxBody: { padding: space.l, paddingTop: space.s },
  sectionShadow: {},
  flat: {},
  section: {},
  // What is waiting for you: the one box the app keeps, in clay, so the eye goes to it.
  notice: {
    backgroundColor: colors.noticeSoft,
    borderRadius: radius.section,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingBottom: space.xs,
  },
  noticeHead: { borderBottomWidth: 0, paddingHorizontal: space.l, paddingTop: space.m + 2, marginBottom: 0 },
  noticeTitle: { color: colors.notice },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingBottom: space.s,
    marginBottom: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  // Rows that draw their own padding reach out to the gutter, so their text lines up with the title.
  sectionHeadFlush: {},
  sectionFlush: { marginHorizontal: -space.l },
  sectionHeadInFlush: { marginHorizontal: space.l },
  sectionBody: { paddingTop: space.s },
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.hairline },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: TARGET + 6,
    paddingVertical: space.s + 2,
    paddingHorizontal: space.l,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
    paddingVertical: space.huge,
    paddingHorizontal: space.xxl,
  },
  emptyAction: { marginTop: space.m },
  explainer: { marginTop: -space.s },
});
