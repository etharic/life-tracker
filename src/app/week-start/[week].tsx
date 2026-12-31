import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { addWeeks, formatLong, monthName, monthOfWeek, weekDates, weekIndexInMonth, weekMonday } from '@/domain/dates';
import type { Priority } from '@/domain/types';
import { useMonth, useWeek } from '@/features/hooks';
import { dropDraft, useKept } from '@/state/drafts';
import { newId, useJournal } from '@/state/journal';
import { offerUndo } from '@/state/undo';
import { Button, Field, TextAction } from '@/ui/controls';
import { Fold } from '@/ui/fold';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Divider, Screen, ScreenHeader } from '@/ui/layout';
import { MissingPart, useMissing } from '@/ui/missing';
import { ModalHeader } from '@/ui/modal';
import { enterPop, enterRow, exitSoft, layoutMove } from '@/ui/motion';
import { Press } from '@/ui/press';
import { removeAction, SwipeRow } from '@/ui/swipe-row';
import { T } from '@/ui/text';
import { TextField } from '@/ui/text-field';
import { colors, space, TARGET, type } from '@/ui/theme';
import { Room } from '@/ui/backdrop';
import { whole } from '@/features/whole';

/** A star that makes a commitment a priority, the same as on Today. */
function StarToggle({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return (
    <Press
      onPress={() => {
        haptic.select();
        onToggle();
      }}
      hitSlop={10}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${label}, priority`}
    >
      <Icon name={on ? 'star.fill' : 'star'} size={17} color={on ? colors.accent : colors.ink3} />
    </Press>
  );
}

/**
 * Monday: the outlook, last week's unfinished commitments (keep or drop), then this week's.
 * Everything sits on the page, one thin line between parts, as on Today.
 */
function StartWeek() {
  const { week } = useLocalSearchParams<{ week: string }>();
  const valid = typeof week === 'string' && /^\d{4}-W\d{2}$/.test(week);
  const w = valid ? week : '2000-W01';
  const prevWeek = addWeeks(w, -1);
  const month = useMonth(monthOfWeek(w));
  const rec = useWeek(w);
  const prev = useWeek(prevWeek);
  const days = useJournal((s) => s.days);

  const leftover = useMemo(() => {
    const done = new Set(weekDates(prevWeek).flatMap((d) => days[d]?.prioritiesDone.map((p) => p.id) ?? []));
    const here = new Set(rec.priorities.map((p) => p.id));
    return prev.priorities.filter((p) => !done.has(p.id) && !here.has(p.id));
  }, [prev, prevWeek, days, rec]);

  const form = `week-start:${w}`;
  const [decisions, setDecisions] = useKept<Record<string, 'keep' | 'drop'>>(form, 'decisions', {});
  // With the commitments the week had when the list was last changed: one added on Today since then joins it.
  const [own, setOwn] = useKept(form, 'list', { items: rec.priorities, had: rec.priorities.map((p) => p.id) });
  const list = [...own.items, ...rec.priorities.filter((p) => !own.had.includes(p.id))];
  const setList = (fn: (l: Priority[]) => Priority[]) =>
    setOwn({ items: fn(list), had: rec.priorities.map((p) => p.id) });
  const [draft, setDraft] = useKept(form, 'draft', '');
  const [draftStar, setDraftStar] = useKept(form, 'draftStar', false);
  const [editingOutlook, setEditingOutlook] = useState(false);
  const [outlook, setOutlook] = useKept(form, 'outlook', month.setup?.outlook ?? '');
  const missing = useMissing(
    leftover.some((p) => !decisions[p.id]) ? 'Keep or drop what is left from last week first' : null,
  );

  if (!valid) return null;

  const takeOff = (p: Priority) => {
    haptic.commit();
    const at = list.findIndex((x) => x.id === p.id);
    setList((l) => l.filter((x) => x.id !== p.id));
    offerUndo(`“${p.text}” removed`, () =>
      setOwn((o) =>
        o.items.some((x) => x.id === p.id) ? o : { ...o, items: [...o.items.slice(0, at), p, ...o.items.slice(at)] },
      ),
    );
  };
  const decide = (p: Priority, d: 'keep' | 'drop') => {
    const was = decisions[p.id];
    haptic.commit();
    setDecisions((x) => ({ ...x, [p.id]: d }));
    offerUndo(`“${p.text}” ${d === 'keep' ? 'kept' : 'dropped'}`, () =>
      setDecisions(({ [p.id]: _, ...rest }) => (was ? { ...rest, [p.id]: was } : rest)),
    );
  };
  const kept = leftover.filter((p) => decisions[p.id] === 'keep');
  const make = (text: string, star: boolean, id = newId('p')): Priority => ({
    id,
    text,
    done: false,
    ...(star ? {} : { plain: true }),
  });

  const addDraft = (written: string) => {
    const text = written.trim();
    if (text && !list.some((p) => p.text === text)) setList((l) => [...l, make(text, draftStar)]);
    setDraft('');
    setDraftStar(false);
  };
  const toggleStar = (text: string) =>
    setList((l) => l.map((p) => (p.text === text ? make(p.text, !!p.plain, p.id) : p)));

  const start = () => {
    const text = draft.trim();
    const carried = kept.map((p) => ({ ...make(p.text, !p.plain, p.id), carried: true }));
    const all = [...carried, ...list, ...(text && !list.some((p) => p.text === text) ? [make(text, draftStar)] : [])];
    useJournal.getState().updateWeek(w, (x) => {
      x.priorities = all;
      x.started = true;
    });
    if (month.setup && outlook.trim() !== month.setup.outlook) {
      useJournal.getState().updateMonth(monthOfWeek(w), (m) => {
        if (m.setup) m.setup.outlook = outlook.trim();
      });
    }
    dropDraft(form);
    haptic.success();
    router.back();
  };

  return (
    <Room style={styles.fill}>
      <ModalHeader title="" onClose={() => router.back()} />
      <Screen footer={<Button title="Start the week" onPress={start} missing={missing} />}>
        <ScreenHeader overline={formatLong(weekMonday(w))} title={`Start week ${weekIndexInMonth(w)}`} />

        {month.setup ? (
          <View style={styles.part}>
            <View style={styles.labelRow}>
              <T variant="subhead" weight="600" tone="ink2" style={styles.flex} accessibilityRole="header">
                {`${monthName(monthOfWeek(w))} outlook`}
              </T>
              <TextAction title={editingOutlook ? 'Done' : 'Edit'} onPress={() => setEditingOutlook((e) => !e)} />
            </View>
            <Fold open={!editingOutlook}>
              <T variant="body" tone={outlook ? 'ink' : 'ink2'}>
                {outlook || 'No outlook written yet.'}
              </T>
              <T variant="footnote" tone="ink2">
                Update it if the month has changed.
              </T>
            </Fold>
            <Fold open={editingOutlook}>
              <Field value={outlook} onChangeText={setOutlook} multiline autoFocus minHeight={110} />
            </Fold>
          </View>
        ) : null}

        {leftover.length ? (
          <>
            <Divider inset={0} />
            <View style={styles.part}>
              <T variant="subhead" weight="600" tone="ink2" accessibilityRole="header">
                {`Left over from last week: ${leftover.length}`}
              </T>
              <T variant="footnote" tone="ink2">
                Swipe right to keep one, left to drop it.
              </T>
              <MissingPart of={missing} style={styles.bare}>
                {leftover.map((p, i) => {
                  const d = decisions[p.id];
                  return (
                    <View key={p.id}>
                      {i > 0 ? <Divider /> : null}
                      <SwipeRow
                        right={{ label: 'Keep', icon: 'checkmark', color: colors.goodStrong }}
                        left={{ label: 'Drop', icon: 'xmark', color: colors.badStrong }}
                        onSwipe={(way) => decide(p, way === 'right' ? 'keep' : 'drop')}
                      >
                        <View
                          style={styles.row}
                          accessible
                          accessibilityLabel={`${p.text}${p.plain ? '' : ', priority'}, ${d === 'keep' ? 'kept' : d === 'drop' ? 'dropped' : 'not decided'}`}
                          accessibilityHint="Swipe up or down for Keep and Drop"
                          accessibilityActions={[
                            { name: 'keep', label: 'Keep' },
                            { name: 'drop', label: 'Drop' },
                          ]}
                          onAccessibilityAction={(e) => decide(p, e.nativeEvent.actionName as 'keep' | 'drop')}
                        >
                          {p.plain ? null : <Icon name="star.fill" size={13} color={colors.accent} />}
                          <T
                            variant="body"
                            style={[styles.flex, d === 'drop' && styles.dropped]}
                            tone={d === 'drop' ? 'ink3' : 'ink'}
                          >
                            {p.text}
                          </T>
                          {d ? (
                            <Animated.View key={d} entering={enterPop} style={styles.verdict}>
                              <Icon
                                name={d === 'keep' ? 'checkmark' : 'xmark'}
                                size={13}
                                weight="bold"
                                color={d === 'keep' ? colors.good : colors.ink3}
                              />
                              <T variant="footnote" weight="600" tone="ink2" chrome>
                                {d === 'keep' ? 'Kept' : 'Dropped'}
                              </T>
                            </Animated.View>
                          ) : null}
                        </View>
                      </SwipeRow>
                    </View>
                  );
                })}
              </MissingPart>
            </View>
          </>
        ) : null}

        <Divider inset={0} />
        <View style={styles.part}>
          <T variant="subhead" weight="600" tone="ink2" accessibilityRole="header">
            {"This week's commitments"}
          </T>
          <T variant="footnote" tone="ink2">
            Star the ones that are priorities.
          </T>
          <View style={styles.bare}>
            {kept.map((p) => (
              <View key={`k-${p.text}`}>
                <View style={styles.row}>
                  {p.plain ? (
                    <View style={styles.starSpace} />
                  ) : (
                    <Icon name="star.fill" size={17} color={colors.accent} />
                  )}
                  <T variant="body" style={styles.flex}>
                    {p.text}
                  </T>
                  <T variant="footnote" tone="ink2">
                    Kept
                  </T>
                </View>
                <Divider />
              </View>
            ))}
            <LayoutAnimationConfig skipEntering>
              {list.map((p) => (
                <Animated.View key={p.id} entering={enterRow} exiting={exitSoft} layout={layoutMove}>
                  <SwipeRow left={removeAction('Remove')} onSwipe={() => takeOff(p)}>
                    <View
                      style={styles.row}
                      accessibilityActions={[{ name: 'remove', label: 'Remove' }]}
                      onAccessibilityAction={() => takeOff(p)}
                    >
                      <StarToggle on={!p.plain} onToggle={() => toggleStar(p.text)} label={p.text} />
                      <View
                        style={styles.flex}
                        accessible
                        accessibilityLabel={p.text}
                        accessibilityActions={[{ name: 'remove', label: 'Remove' }]}
                        onAccessibilityAction={() => takeOff(p)}
                      >
                        <T variant="body">{p.text}</T>
                      </View>
                    </View>
                  </SwipeRow>
                  <Divider />
                </Animated.View>
              ))}
            </LayoutAnimationConfig>
            <View style={styles.row}>
              <StarToggle on={draftStar} onToggle={() => setDraftStar((v) => !v)} label="New commitment" />
              <TextField
                value={draft}
                onChangeText={setDraft}
                onDone={addDraft}
                submitBehavior="submit"
                returnKeyType="done"
                placeholder={draftStar ? 'Add a priority' : 'Add a commitment'}
                placeholderTextColor={colors.ink3}
                selectionColor={colors.accent}
                style={styles.addInput}
                maxLength={80}
              />
            </View>
          </View>
        </View>
      </Screen>
    </Room>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  dropped: { textDecorationLine: 'line-through' },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  part: { gap: space.s },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  // Rows reach out to the gutter so their text lines up with the labels above.
  bare: { marginHorizontal: -space.l },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    minHeight: TARGET + 8,
  },
  starSpace: { width: 17 },
  addInput: { ...type.body, flex: 1, color: colors.ink, minHeight: TARGET },
});

export default whole(StartWeek);
