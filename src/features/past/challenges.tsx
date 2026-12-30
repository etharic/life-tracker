import { router, Stack, type Href } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import { useMemo, useRef } from 'react';
import { ActionSheetIOS, StyleSheet, View } from 'react-native';
import Animated, { LayoutAnimationConfig, useReducedMotion, useSharedValue } from 'react-native-reanimated';

import { formatFull } from '@/domain/dates';
import { challengeCounts, type ChallengeItem, type ChallengeKind, type ChallengeOutcome } from '@/domain/types';
import { Jar } from '@/features/moments/jar';
import { joinAgain, Ticket } from '@/features/moments/ticket';
import { deleteChallenge } from '@/state/deletions';
import { useJournal } from '@/state/journal';
import { offerUndo } from '@/state/undo';
import { AddButton } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Divider, Empty, Explainer, Screen, Section, SectionLabel } from '@/ui/layout';
import { enterPop } from '@/ui/motion';
import { Press } from '@/ui/press';
import { SwipeRow } from '@/ui/swipe-row';
import { T } from '@/ui/text';
import { colors, radius, space, usePalette } from '@/ui/theme';

/** The words of each list. */
export const CHALLENGE_COPY: Record<
  ChallengeKind,
  {
    title: string;
    icon: SFSymbol;
    noun: string;
    add: string;
    failed: string;
    succeeded: string;
    question: string;
    placeholder: string;
    explainer: string;
    /** Once the list is in use, the explainer shrinks to this one line. */
    hint: string;
    empty: string;
    emptyBody: string;
  }
> = {
  rejections: {
    title: 'Rejection list',
    icon: 'xmark.seal',
    noun: 'attempt',
    add: 'Log an attempt',
    failed: 'Rejected',
    succeeded: 'Successful',
    question: 'What are you going for?',
    placeholder: 'Applied to the summer internship at…',
    explainer:
      'Go for the things you expect to be turned down for. Tap the box when you go for one, then swipe: right for a yes, left for a no.',
    hint: 'Tap the box to start one. Swipe right for a yes, left for a no.',
    empty: 'Nothing logged yet',
    emptyBody: 'An application, an email, an ask: anything you expect a no for.',
  },
  bucket: {
    title: 'Bucket list',
    icon: 'list.star',
    noun: 'item',
    add: 'Add to the list',
    failed: 'Failed',
    succeeded: 'Done',
    question: 'What do you want to do?',
    placeholder: 'See the northern lights',
    explainer:
      'Everything you want to do in your life. Tap the box when you start one, then swipe: right when it is done, left if it failed.',
    hint: 'Tap the box to start one. Swipe right when done, left if it failed.',
    empty: 'Nothing on the list yet',
    emptyBody: 'Places to see, things to learn, things to try once.',
  },
  experiments: {
    title: 'Experiments',
    icon: 'flask',
    noun: 'experiment',
    add: 'Start an experiment',
    failed: 'Failed',
    succeeded: 'Worked',
    question: 'What are you trying on yourself?',
    placeholder: 'No phone for the first hour of the day',
    explainer:
      'Try something on yourself and see what happens. Tap the box when it begins, add what you notice along the way, then swipe: right if it worked, left if it failed.',
    hint: 'Tap the box to start one. Swipe right if it worked, left if it failed.',
    empty: 'No experiments yet',
    emptyBody: 'A new habit for two weeks, a diet, a way of working: anything you want to test.',
  },
};

/** A jar of noes is full at these. */
const NOES = [10, 25, 50, 100, 250, 500, 1000] as const;

/** Where each list lives. A new list needs a kind, its words above, a file and this route. */
export const CHALLENGE_ROUTE: Record<ChallengeKind, Href> = {
  rejections: '/past/rejections',
  bucket: '/past/bucket',
  experiments: '/past/experiments',
};

const ENDED_LABEL: Record<ChallengeKind, string> = {
  rejections: 'Answered',
  bucket: 'Finished',
  experiments: 'Concluded',
};

/** Newest first: by the date given, or the day it was logged. */
function newestFirst(a: ChallengeItem, b: ChallengeItem): number {
  const da = a.date ?? a.added;
  const db = b.date ?? b.added;
  return da === db ? (a.added < b.added ? 1 : -1) : da < db ? 1 : -1;
}

function Stat({ value, label, color }: { value: number; label: string; color: typeof colors.ink }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <T variant="title" style={[styles.number, { color }]}>
        {String(value)}
      </T>
      <T variant="footnote" tone="ink2" center numberOfLines={1}>
        {label}
      </T>
    </View>
  );
}

/** The totals, with a thin bar of how the list stands. */
function Totals({ kind, list }: { kind: ChallengeKind; list: ChallengeItem[] }) {
  const copy = CHALLENGE_COPY[kind];
  const { total, active, failed, succeeded } = challengeCounts(list);
  const rest = total - active - failed - succeeded;
  return (
    <Section>
      <View style={styles.totals}>
        <View style={styles.stats}>
          <Stat value={total} label={kind === 'rejections' ? 'Logged' : 'On the list'} color={colors.ink} />
          <View style={styles.rule} />
          <Stat value={active} label="Active" color={colors.ink} />
          <View style={styles.rule} />
          <Stat value={failed} label={copy.failed} color={colors.bad} />
          <View style={styles.rule} />
          <Stat value={succeeded} label={copy.succeeded} color={colors.good} />
        </View>
        {total ? (
          <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {failed ? <View style={{ flex: failed, backgroundColor: colors.bad }} /> : null}
            {succeeded ? <View style={{ flex: succeeded, backgroundColor: colors.good }} /> : null}
            {active ? <View style={{ flex: active, backgroundColor: colors.boxBorder }} /> : null}
            {rest ? <View style={{ flex: rest }} /> : null}
          </View>
        ) : null}
      </View>
    </Section>
  );
}

/**
 * The box in front of each item: empty until it is started, a flame while it is active, and the
 * cross or tick once it has ended either way.
 */
function StatusBox({ item, kind, onPress }: { item: ChallengeItem; kind: ChallengeKind; onPress: () => void }) {
  const copy = CHALLENGE_COPY[kind];
  const state =
    item.outcome === 'failed'
      ? copy.failed
      : item.outcome === 'succeeded'
        ? copy.succeeded
        : item.started
          ? 'Active'
          : 'Not started';
  const p = usePalette();
  const box =
    item.outcome === 'failed'
      ? { borderColor: p.bad, backgroundColor: p.bad }
      : item.outcome === 'succeeded'
        ? { borderColor: p.good, backgroundColor: p.good }
        : item.started
          ? { borderColor: p.accent, backgroundColor: p.accentSoft }
          : { borderColor: p.boxBorder, backgroundColor: p.surface };
  return (
    <Press
      onPress={onPress}
      hitSlop={10}
      fill={box}
      style={styles.box}
      accessibilityRole="button"
      accessibilityLabel={`${state}. ${item.title}`}
      accessibilityHint={
        item.outcome === 'open' ? (item.started ? 'Marks it not started' : 'Marks it active') : undefined
      }
    >
      <LayoutAnimationConfig skipEntering>
        <Animated.View key={`${item.outcome}-${item.started}`} entering={enterPop}>
          {item.outcome === 'failed' ? (
            <Icon name="xmark" size={14} weight="bold" color={colors.onAccent} />
          ) : item.outcome === 'succeeded' ? (
            <Icon name="checkmark" size={14} weight="bold" color={colors.onAccent} />
          ) : item.started ? (
            <Icon name="flame.fill" size={14} color={colors.accent} />
          ) : null}
        </Animated.View>
      </LayoutAnimationConfig>
    </Press>
  );
}

/**
 * One item: the status box, then the title. Swipe right for a success, left for a failure; tap to
 * edit; long press for Edit or Delete. `caption` names its list where items from several lists meet.
 */
export function ChallengeRow({
  item,
  kind,
  caption,
  onPaper,
}: {
  item: ChallengeItem;
  kind: ChallengeKind;
  caption?: string;
  onPaper?: boolean;
}) {
  const copy = CHALLENGE_COPY[kind];
  const swiped = useRef(0);
  // The bucket list's own page: each item is a ticket, and doing it tears off the stub.
  const ticket = kind === 'bucket' && !onPaper;
  const torn = item.outcome === 'succeeded';
  const pull = useSharedValue(0);
  const reduced = useReducedMotion();
  const save = (patch: Partial<ChallengeItem>) => useJournal.getState().saveChallenge(kind, { ...item, ...patch });

  const conclude = (outcome: ChallengeOutcome) => {
    if (item.outcome === outcome) {
      // The same swipe again takes it back: active, not ended.
      haptic.select();
      save({ outcome: 'open', started: true });
      return;
    }
    if (outcome === 'succeeded') haptic.success();
    else haptic.commit();
    save({ outcome, started: true });
    offerUndo(`${outcome === 'failed' ? copy.failed : copy.succeeded}: ${item.title}`, () => {
      if (ticket && outcome === 'succeeded') joinAgain(item.id);
      useJournal.getState().saveChallenge(kind, item);
    });
  };

  const toggleStarted = () => {
    if (item.outcome !== 'open') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: `${item.outcome === 'failed' ? copy.failed : copy.succeeded}: ${item.title}`,
          options: ['Make it active again', 'Cancel'],
          cancelButtonIndex: 1,
        },
        (i) => {
          if (i === 0) {
            haptic.select();
            save({ outcome: 'open', started: true });
          }
        },
      );
      return;
    }
    haptic.select();
    save({ started: !item.started });
  };

  const open = () => {
    if (Date.now() - swiped.current < 500) return;
    router.push(`/challenge/${kind}/${item.id}`);
  };

  const menu = () => {
    haptic.select();
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: item.title,
        options: ['Edit', `Delete ${copy.noun}`, 'Cancel'],
        destructiveButtonIndex: 1,
        cancelButtonIndex: 2,
      },
      (i) => {
        if (i === 0) router.push(`/challenge/${kind}/${item.id}`);
        if (i === 1) deleteChallenge(kind, item.id);
      },
    );
  };

  const sub = [caption, item.date ? formatFull(item.date) : null].filter(Boolean).join(', ') || null;
  const content = (
    <View
      style={styles.item}
      accessible={false}
      accessibilityActions={[
        { name: 'succeeded', label: copy.succeeded },
        { name: 'failed', label: copy.failed },
        { name: 'delete', label: 'Delete' },
      ]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'delete') deleteChallenge(kind, item.id);
        else conclude(e.nativeEvent.actionName as ChallengeOutcome);
      }}
    >
      <StatusBox item={item} kind={kind} onPress={toggleStarted} />
      <View style={styles.itemCell}>
        <Press
          feedback="highlight"
          onPress={open}
          onLongPress={menu}
          style={styles.itemText}
          accessibilityLabel={[item.title, sub].filter(Boolean).join(', ')}
          accessibilityHint="Opens it to edit. Swipe right or left to mark how it went."
        >
          <T variant="body" weight="500" numberOfLines={2} tone={item.outcome === 'open' ? 'ink' : 'ink2'}>
            {item.title}
          </T>
          {sub || item.notes ? (
            <View style={styles.subRow}>
              {sub ? (
                <T variant="footnote" tone="ink2">
                  {sub}
                </T>
              ) : (
                // No date: the first line of the notes says more than an icon would.
                <T variant="footnote" tone="ink2" numberOfLines={1} style={styles.notesLine}>
                  {item.notes.split('\n')[0]}
                </T>
              )}
              {item.date && item.notes ? <Icon name="text.alignleft" size={11} color={colors.ink3} /> : null}
            </View>
          ) : null}
        </Press>
      </View>
    </View>
  );
  return (
    <SwipeRow
      tears={ticket && !torn && !reduced ? pull : undefined}
      right={{
        label: item.outcome === 'succeeded' ? 'Undo' : copy.succeeded,
        icon: item.outcome === 'succeeded' ? 'arrow.uturn.backward' : 'checkmark',
        color: colors.goodStrong,
      }}
      left={{
        label: item.outcome === 'failed' ? 'Undo' : copy.failed,
        icon: item.outcome === 'failed' ? 'arrow.uturn.backward' : 'xmark',
        color: colors.badStrong,
      }}
      onSwipe={(d) => conclude(d === 'right' ? 'succeeded' : 'failed')}
      onSwipeStart={() => (swiped.current = Date.now())}
      onPaper={onPaper}
    >
      {ticket ? (
        <Ticket id={item.id} torn={torn} pull={pull}>
          {content}
        </Ticket>
      ) : (
        content
      )}
    </SwipeRow>
  );
}

function Block({ label, items, kind }: { label: string; items: ChallengeItem[]; kind: ChallengeKind }) {
  if (!items.length) return null;
  return (
    <View style={styles.block}>
      <SectionLabel>{label}</SectionLabel>
      <Section flush>
        {items.map((it, i) => (
          <View key={it.id} style={kind === 'bucket' ? styles.ticket : undefined}>
            {i > 0 && kind !== 'bucket' ? <Divider inset={space.l + 30 + space.m} /> : null}
            <ChallengeRow item={it} kind={kind} />
          </View>
        ))}
      </Section>
    </View>
  );
}

/** Look back > Challenges: one list, grouped as active, not started yet, and ended. */
export function ChallengeList({ kind }: { kind: ChallengeKind }) {
  const copy = CHALLENGE_COPY[kind];
  const items = useJournal((s) => s.challenges[kind]);
  const groups = useMemo(() => {
    const sorted = [...items].sort(newestFirst);
    return {
      active: sorted.filter((r) => r.outcome === 'open' && r.started),
      todo: sorted.filter((r) => r.outcome === 'open' && !r.started),
      ended: sorted.filter((r) => r.outcome !== 'open'),
    };
  }, [items]);
  return (
    <Screen>
      {/* The full explanation while the list is new; one line once it is in use. */}
      <Explainer>{items.length < 3 ? copy.explainer : copy.hint}</Explainer>
      <Totals kind={kind} list={items} />
      {/* Collecting them is the point of this list: every no is a coin. */}
      {kind === 'rejections' && items.length ? (
        <Jar
          id="rejections"
          value={items.filter((r) => r.outcome === 'failed').length}
          marks={NOES}
          unit={(n) => `${n} ${n === 1 ? 'no' : 'noes'}`}
        />
      ) : null}
      <Stack.Screen
        options={{
          headerRight: () => <AddButton onPress={() => router.push(`/challenge/${kind}/new`)} label={copy.add} />,
        }}
      />
      {items.length ? (
        <>
          <Block label="Active" items={groups.active} kind={kind} />
          <Block label="Not started" items={groups.todo} kind={kind} />
          <Block label={ENDED_LABEL[kind]} items={groups.ended} kind={kind} />
        </>
      ) : (
        <Empty title={copy.empty} body={copy.emptyBody} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  totals: { gap: space.m },
  stats: { flexDirection: 'row', alignItems: 'stretch' },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  number: { fontVariant: ['tabular-nums'] },
  rule: { width: StyleSheet.hairlineWidth, backgroundColor: colors.hairline, marginVertical: space.xs },
  bar: {
    flexDirection: 'row',
    height: 6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.track,
  },
  block: { gap: space.s },
  ticket: { marginHorizontal: space.l, marginBottom: space.s },
  item: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.l },
  itemCell: { flex: 1, minWidth: 0 },
  itemText: { paddingLeft: space.m, paddingRight: space.l, paddingVertical: space.m, gap: 2 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  notesLine: { flexShrink: 1 },
  box: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.boxBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
