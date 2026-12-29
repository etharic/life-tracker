import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActionSheetIOS,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Boxed } from '@/ui/boxed';

import { bankList } from '@/domain/bank';
import {
  CATEGORY_LABEL,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  type BankEntry,
  type BankKind,
  type Category,
} from '@/domain/types';
import { useMonthsMap } from '@/features/hooks';
import { DragOrigin, DragOverlay, DragRow, DropLine, useIdeaDrag, type IdeaDrag } from '@/features/plan/idea-drag';
import { usageCounts, usageLabel } from '@/features/setup/usage';
import { useJournal } from '@/state/journal';
import { AddButton, Segmented } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Divider, Explainer, Screen, Section, SectionLabel } from '@/ui/layout';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, elevation, GUTTER, radius, space, TARGET, type } from '@/ui/theme';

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

/** An idea as its row shows it: its words, and how long it has been used. */
function IdeaRow({ e, used }: { e: BankEntry; used: number }) {
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <T variant="body" tone={e.retired ? 'ink2' : 'ink'}>
          {e.text}
        </T>
        <T variant="footnote" tone="ink2">
          {usageLabel(used)}
        </T>
      </View>
      <Icon name="ellipsis" size={16} color={colors.ink3} />
    </View>
  );
}

function CategoryBlock({
  kind,
  category,
  categories,
  counts,
  drag,
  showRetired,
  onToggleRetired,
}: {
  kind: BankKind;
  category: Category;
  categories: readonly Category[];
  counts: Map<string, number>;
  drag: IdeaDrag;
  showRetired: boolean;
  onToggleRetired: () => void;
}) {
  const bank = useJournal((s) => s.bank);
  const all = bankList(bank, kind, category);
  const active = all.filter((e) => !e.retired);
  const retired = all.filter((e) => e.retired);
  const [editing, setEditing] = useState<string | null>(null);

  const update = (id: string, fn: (e: BankEntry) => void) =>
    useJournal.getState().updateBank((b) => {
      const e = bankList(b, kind, category).find((x) => x.id === id);
      if (e) fn(e);
    });

  const { dragged, slot, registerBlock } = drag;
  const here = slot?.category === category ? slot : null;
  const incoming = here && dragged?.from !== category;
  const blockRef = useCallback((v: ViewInstance | null) => registerBlock(category, v), [registerBlock, category]);

  const lift = (e: BankEntry) => (inRow: number, touch: number) => {
    const b = useJournal.getState().bank;
    const inUse = categories.map((c) => [
      c,
      bankList(b, kind, c)
        .filter((x) => !x.retired)
        .map((x) => x.id),
    ]);
    drag.begin(e, category, Object.fromEntries(inUse), inRow, touch);
  };

  const remove = (e: BankEntry) => {
    const used = counts.get(e.id) ?? 0;
    const gone = () => {
      haptic.commit();
      useJournal.getState().removeBankEntry(kind, e.id);
    };
    if (!used) return gone();
    // It has a past: say what stays before it goes.
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: `Delete “${e.text}”?`,
        message: `It was on your list for ${used} ${used === 1 ? 'month' : 'months'}. Those months keep it, with everything you ticked.`,
        options: ['Delete', 'Cancel'],
        destructiveButtonIndex: 0,
        cancelButtonIndex: 1,
      },
      (i) => {
        if (i === 0) gone();
      },
    );
  };

  // An idea that has been on a monthly list also shows the months it was there.
  const menu = (e: BankEntry) => {
    const used = (counts.get(e.id) ?? 0) > 0;
    const options = [
      'Reword',
      e.retired ? 'Bring back' : 'Retire',
      ...(used ? ['When it was on my list'] : []),
      'Delete',
      'Cancel',
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: e.text,
        options,
        destructiveButtonIndex: options.length - 2,
        cancelButtonIndex: options.length - 1,
      },
      (i) => {
        if (i === 0) setEditing(e.id);
        if (i === 1) update(e.id, (x) => void (x.retired = !x.retired));
        if (used && i === 2) router.push(`/past/item/${e.id}`);
        if (i === options.length - 2) remove(e);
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
      <DragRow key={e.id} id={e.id} drag={drag} enabled={!dragged || dragged.entry.id === e.id} onLift={lift(e)}>
        <Press
          feedback="highlight"
          onPress={() => {
            if (!drag.justDragged()) menu(e);
          }}
          accessibilityLabel={`${e.text}, ${usageLabel(counts.get(e.id) ?? 0)}. Reword, retire, delete, or see when it was on your list`}
          accessibilityActions={categories
            .filter((c) => c !== category)
            .map((c) => ({ name: c, label: `Move to ${CATEGORY_LABEL[c]}` }))}
          onAccessibilityAction={(a) =>
            useJournal.getState().moveBankEntry(kind, e.id, a.nativeEvent.actionName as Category, null)
          }
        >
          <IdeaRow e={e} used={counts.get(e.id) ?? 0} />
        </Press>
      </DragRow>
    );

  return (
    <View style={styles.block}>
      <SectionLabel>{CATEGORY_LABEL[category]}</SectionLabel>
      <View ref={blockRef} collapsable={false}>
        <Section flush>
          {active.map((e, i) => (
            <View key={e.id}>
              {i > 0 ? <Divider /> : null}
              {row(e)}
              {here && !dragged?.entry.retired && here.before === e.id ? <DropLine at="top" /> : null}
              {here && !dragged?.entry.retired && !here.before && i === active.length - 1 ? (
                <DropLine at="bottom" />
              ) : null}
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
              <Press feedback="highlight" onPress={onToggleRetired} accessibilityState={{ expanded: showRetired }}>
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
        {incoming ? <View pointerEvents="none" style={styles.incoming} /> : null}
      </View>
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
  const [retiredOpen, setRetiredOpen] = useState<readonly Category[]>([]);
  const drag = useIdeaDrag((e, to) => {
    useJournal.getState().moveBankEntry(k, e.id, to.category, to.before);
    // A retired idea stays retired: the list it went to opens, so it does not vanish.
    if (e.retired) setRetiredOpen((open) => [...open.filter((c) => c !== to.category), to.category]);
  });
  return (
    <View style={styles.flex}>
      <Screen
        contentContainerStyle={styles.roomForPlus}
        scrollRef={drag.scrollRef}
        // Never scrollEnabled={false} while dragging: iOS then drops the room for the title and the page jumps.
        onContentSizeChange={drag.onContentSizeChange}
      >
        <Stack.Screen
          options={{ title: k === 'goals' ? 'Goal ideas' : 'Hobby ideas', headerLargeTitleEnabled: true }}
        />
        <Explainer>
          Tap an idea to reword, retire or delete it, or to see the months it was on your list. Hold and drag it to move
          it to another section.
        </Explainer>
        {cats.map((c) => (
          <CategoryBlock
            key={c}
            kind={k}
            category={c}
            categories={cats}
            counts={counts}
            drag={drag}
            showRetired={retiredOpen.includes(c)}
            onToggleRetired={() =>
              setRetiredOpen((open) => (open.includes(c) ? open.filter((x) => x !== c) : [...open, c]))
            }
          />
        ))}
        <DragOrigin register={drag.registerOrigin} />
        <DragOverlay drag={drag}>
          {drag.dragged ? <IdeaRow e={drag.dragged.entry} used={counts.get(drag.dragged.entry.id) ?? 0} /> : null}
        </DragOverlay>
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
  // The section an idea from elsewhere would land in.
  incoming: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1.5,
    borderColor: colors.accent,
    borderRadius: radius.section,
    borderCurve: 'continuous',
  },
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
