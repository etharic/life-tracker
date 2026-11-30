import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActionSheetIOS, KeyboardAvoidingView, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Boxed } from '@/ui/boxed';

import {
  CATEGORY_LABEL,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  type BankEntry,
  type BankKind,
  type Category,
} from '@/domain/types';
import { useMonthsMap } from '@/features/hooks';
import { usageCounts, usageLabel } from '@/features/setup/usage';
import { useJournal } from '@/state/journal';
import { AddButton, Segmented } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Divider, Explainer, Screen, Section, SectionLabel } from '@/ui/layout';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, elevation, GUTTER, radius, space, TARGET, type } from '@/ui/theme';

function entriesOf(bank: ReturnType<typeof useJournal.getState>['bank'], kind: BankKind, c: Category): BankEntry[] {
  return (bank[kind] as Record<string, BankEntry[]>)[c] ?? [];
}

function EditLine({
  initial,
  placeholder,
  onDone,
}: {
  initial: string;
  placeholder: string;
  onDone: (text: string) => void;
}) {
  const [text, setText] = useState(initial);
  return (
    <TextInput
      autoFocus
      value={text}
      onChangeText={setText}
      onSubmitEditing={() => onDone(text)}
      onBlur={() => onDone(text)}
      returnKeyType="done"
      placeholder={placeholder}
      placeholderTextColor={colors.ink3}
      selectionColor={colors.accent}
      maxLength={60}
      style={styles.input}
    />
  );
}

function CategoryBlock({
  kind,
  category,
  counts,
}: {
  kind: BankKind;
  category: Category;
  counts: Map<string, number>;
}) {
  const bank = useJournal((s) => s.bank);
  const all = entriesOf(bank, kind, category);
  const active = all.filter((e) => !e.retired);
  const retired = all.filter((e) => e.retired);
  const [editing, setEditing] = useState<string | null>(null);
  const [showRetired, setShowRetired] = useState(false);

  const update = (id: string, fn: (e: BankEntry) => void) =>
    useJournal.getState().updateBank((b) => {
      const e = entriesOf(b, kind, category).find((x) => x.id === id);
      if (e) fn(e);
    });

  // An idea that has been on a monthly list also shows the months it was there.
  const menu = (e: BankEntry) => {
    const used = (counts.get(e.id) ?? 0) > 0;
    const options = [
      'Reword',
      e.retired ? 'Bring back' : 'Retire',
      ...(used ? ['When it was on my list'] : []),
      'Cancel',
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: e.text, options, cancelButtonIndex: options.length - 1 },
      (i) => {
        if (i === 0) setEditing(e.id);
        if (i === 1) update(e.id, (x) => void (x.retired = !x.retired));
        if (used && i === 2) router.push(`/past/item/${e.id}`);
      },
    );
  };

  const row = (e: BankEntry) =>
    editing === e.id ? (
      <View key={e.id} style={styles.row}>
        <EditLine
          initial={e.text}
          placeholder="The idea"
          onDone={(t) => {
            setEditing(null);
            if (t.trim() && t.trim() !== e.text) update(e.id, (x) => void (x.text = t.trim()));
          }}
        />
      </View>
    ) : (
      <Press
        key={e.id}
        feedback="highlight"
        onPress={() => menu(e)}
        accessibilityLabel={`${e.text}, ${usageLabel(counts.get(e.id) ?? 0)}. Reword, retire, or see when it was on your list`}
      >
        <View style={styles.row}>
          <View style={styles.flex}>
            <T variant="body" tone={e.retired ? 'ink2' : 'ink'}>
              {e.text}
            </T>
            <T variant="footnote" tone="ink2">
              {usageLabel(counts.get(e.id) ?? 0)}
            </T>
          </View>
          <Icon name="ellipsis" size={16} color={colors.ink3} />
        </View>
      </Press>
    );

  return (
    <View style={styles.block}>
      <SectionLabel>{CATEGORY_LABEL[category]}</SectionLabel>
      <Section flush>
        {active.map((e, i) => (
          <View key={e.id}>
            {i > 0 ? <Divider /> : null}
            {row(e)}
          </View>
        ))}
        {active.length ? null : (
          <View style={styles.row}>
            <T variant="body" tone="ink2" style={styles.flex}>
              No ideas yet
            </T>
          </View>
        )}
        {retired.length ? (
          <>
            <Divider />
            <Press
              feedback="highlight"
              onPress={() => setShowRetired((s) => !s)}
              accessibilityState={{ expanded: showRetired }}
            >
              <View style={styles.row}>
                <T variant="subhead" tone="ink2" style={styles.flex}>{`Retired (${retired.length})`}</T>
                <Icon
                  name={showRetired ? 'chevron.down' : 'chevron.right'}
                  size={13}
                  color={colors.ink3}
                  weight="semibold"
                />
              </View>
            </Press>
            {showRetired
              ? retired.map((e) => (
                  <View key={e.id}>
                    <Divider />
                    {row(e)}
                  </View>
                ))
              : null}
          </>
        ) : null}
      </Section>
    </View>
  );
}

/**
 * A new idea, written where you are: a panel rises over the keyboard with the line to write and
 * the categories under it. Return saves it to the chosen category; tapping outside closes.
 */
function NewIdea({
  kind,
  categories,
  open,
  onClose,
}: {
  kind: BankKind;
  categories: readonly Category[];
  open: boolean;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<Category>(categories[0]);
  const save = () => {
    if (text.trim()) {
      haptic.success();
      useJournal.getState().addBankEntry(kind, category, text);
    }
    setText('');
    onClose();
  };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.sheetWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <TextInput
            autoFocus
            value={text}
            onChangeText={setText}
            onSubmitEditing={save}
            returnKeyType="done"
            placeholder={kind === 'goals' ? 'A new goal idea' : 'A new hobby idea'}
            placeholderTextColor={colors.ink3}
            selectionColor={colors.accent}
            maxLength={60}
            style={styles.input}
          />
          <Segmented
            options={categories.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
            value={category}
            onChange={setCategory}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function BankScreenPage() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const k: BankKind = kind === 'hobbies' ? 'hobbies' : 'goals';
  const months = useMonthsMap();
  const counts = useMemo(() => usageCounts(months), [months]);
  const cats: readonly Category[] = k === 'goals' ? GOAL_CATEGORIES : HOBBY_CATEGORIES;
  const insets = useSafeAreaInsets();
  const [adding, setAdding] = useState(false);
  return (
    <View style={styles.flex}>
      <Screen contentContainerStyle={styles.roomForPlus}>
        <Stack.Screen
          options={{ title: k === 'goals' ? 'Goal ideas' : 'Hobby ideas', headerLargeTitleEnabled: true }}
        />
        <Explainer>
          Tap an idea to reword or retire it, or to see the months it was on your list. Months keep the wording they
          used at the time.
        </Explainer>
        {cats.map((c) => (
          <CategoryBlock key={c} kind={k} category={c} counts={counts} />
        ))}
      </Screen>
      {/* One + for the whole page, waiting in the bottom right corner (as in Things and Challenges). */}
      <View style={[styles.corner, { bottom: insets.bottom + space.l }]}>
        <AddButton
          onPress={() => setAdding(true)}
          label={k === 'goals' ? 'New goal idea' : 'New hobby idea'}
          size={52}
        />
      </View>
      <NewIdea kind={k} categories={cats} open={adding} onClose={() => setAdding(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: space.m },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingVertical: space.s + 2,
    minHeight: TARGET + 8,
  },
  input: { ...type.body, flex: 1, color: colors.ink, minHeight: TARGET },
  corner: { position: 'absolute', right: GUTTER },
  roomForPlus: { paddingBottom: 52 + space.xxl },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.18)' },
  sheet: {
    margin: space.m,
    padding: space.l,
    gap: space.m,
    backgroundColor: colors.surface,
    borderRadius: radius.section,
    borderCurve: 'continuous',
    ...elevation.card,
  },
});

/** This page keeps the boxed design it had (see ui/boxed). */
export default function BankScreen() {
  return (
    <Boxed.Provider value>
      <BankScreenPage />
    </Boxed.Provider>
  );
}
