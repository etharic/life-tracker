import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { bankList, stillOffered } from '@/domain/bank';
import { addMonths, monthName, monthOf } from '@/domain/dates';
import { activateQuestion } from '@/domain/misogi';
import { NAMES } from '@/domain/names';
import {
  CATEGORY_LABEL,
  CHECK_KEYS,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  kindOf,
  type Bank,
  type Category,
  type Choice,
  type GoalCategory,
  type HobbyCategory,
  type MonthSetup,
} from '@/domain/types';
import { helloAgain } from '@/features/day/hello';
import { useDayLookup, useMonthsMap, useToday } from '@/features/hooks';
import { askList } from '@/features/list-question';
import { Glance } from '@/features/setup/glance';
import { runHint, usageCounts, usageLabel } from '@/features/setup/usage';
import { dropDraft, useKept } from '@/state/drafts';
import { useJournal } from '@/state/journal';
import { AddButton, Button, Field, Segmented } from '@/ui/controls';
import { Flow } from '@/ui/flow';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Divider, Screen, Section } from '@/ui/layout';
import { MissingPart, NOTHING_MISSING, useMissing } from '@/ui/missing';
import { ModalHeader } from '@/ui/modal';
import { Press } from '@/ui/press';
import { StepHead } from '@/ui/steps';
import { SuggestPicker } from '@/ui/suggest-picker';
import { T } from '@/ui/text';
import { TextField } from '@/ui/text-field';
import { colors, space, TARGET, type } from '@/ui/theme';
import { launchStep } from '@/ui/launch';
import { whole } from '@/features/whole';

type Draft = {
  goals: Partial<Record<GoalCategory, Choice>>;
  hobbies: Partial<Record<HobbyCategory, Choice>>;
  priority: GoalCategory | null;
  priorityKind: 'build' | 'break';
  skill: HobbyCategory | null;
  weeklyChecks: Record<(typeof CHECK_KEYS)[number], string>;
  outlook: string;
  extremeThing: string;
};

/** Pages: four goal pages, priority, four hobby pages, skill, checks, outlook, extreme thing. */
type Page =
  | { step: 1; kind: 'goal'; category: GoalCategory }
  | { step: 2; kind: 'priority' }
  | { step: 3; kind: 'hobby'; category: HobbyCategory }
  | { step: 4; kind: 'skill' }
  | { step: 5; kind: 'checks' }
  | { step: 6; kind: 'outlook' }
  | { step: 7; kind: 'extreme' };

const PAGES: Page[] = [
  ...GOAL_CATEGORIES.map((category) => ({ step: 1 as const, kind: 'goal' as const, category })),
  { step: 2, kind: 'priority' },
  ...HOBBY_CATEGORIES.map((category) => ({ step: 3 as const, kind: 'hobby' as const, category })),
  { step: 4, kind: 'skill' },
  { step: 5, kind: 'checks' },
  { step: 6, kind: 'outlook' },
  { step: 7, kind: 'extreme' },
];

const STEP_NAMES = ['Goals', 'Priority', 'Hobbies', 'Skill', 'Commitments', 'Outlook', 'Kevin’s Rule'];
/** How many pages each of the seven parts has. */
const PARTS = STEP_NAMES.map((_, i) => PAGES.filter((p) => p.step === i + 1).length);
/** After the last question: the new month at a glance. */
const GLANCE = PAGES.length;

/** Where a page stands: “Goals, 2 of 4”. */
function whereabouts(index: number): string {
  const at = PAGES[index];
  if (!at) return '';
  const name = STEP_NAMES[at.step - 1];
  const same = PAGES.filter((p) => p.step === at.step);
  return same.length > 1 ? `${name}, ${same.indexOf(at) + 1} of ${same.length}` : name;
}

function initialDraft(
  setup: MonthSetup | null,
  prev: MonthSetup | null,
  keep: { lineup: boolean; priority: boolean; skill: boolean },
  bank: Bank,
): Draft {
  if (setup) return { ...setup };
  const base: Draft = {
    goals: {},
    hobbies: {},
    priority: null,
    priorityKind: 'build',
    skill: null,
    weeklyChecks: { check_1: '', check_2: '', check_3: '' },
    outlook: '',
    extremeThing: '',
  };
  if (!prev) return base;
  if (keep.lineup) {
    base.goals = { ...prev.goals };
    base.hobbies = { ...prev.hobbies };
    base.weeklyChecks = { ...prev.weeklyChecks };
  }
  if (keep.priority) {
    base.goals[prev.priority] = prev.goals[prev.priority];
    base.priority = prev.priority;
    base.priorityKind = prev.priorityKind;
  }
  // The skill carries over until you decide to move on.
  if (keep.skill) {
    base.hobbies[prev.skill] = prev.hobbies[prev.skill];
    base.skill = prev.skill;
  }
  // An idea deleted or moved to another section since then is not carried over: that section asks again.
  for (const c of GOAL_CATEGORIES) if (!stillOffered(bank, 'goals', c, base.goals[c])) delete base.goals[c];
  for (const c of HOBBY_CATEGORIES) if (!stillOffered(bank, 'hobbies', c, base.hobbies[c])) delete base.hobbies[c];
  if (base.priority && !base.goals[base.priority]) base.priority = null;
  if (base.skill && !base.hobbies[base.skill]) base.skill = null;
  return base;
}

function ChoiceList({
  category,
  value,
  onChange,
}: {
  category: Category;
  value: Choice | undefined;
  onChange: (c: Choice) => void;
}) {
  const kind = kindOf(category);
  const bank = useJournal((s) => s.bank);
  const months = useMonthsMap();
  const counts = useMemo(() => usageCounts(months), [months]);
  const offered: { id: string; text: string }[] = bankList(bank, kind, category).filter(
    (e) => !e.retired || e.id === value?.bankId,
  );
  // This month's choice stays on its list even if the idea was deleted or moved since.
  const entries =
    value && !offered.some((e) => e.id === value.bankId)
      ? [{ id: value.bankId, text: value.text }, ...offered]
      : offered;
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');

  const add = (written: string) => {
    const text = written.trim();
    setDraft('');
    setAdding(false);
    if (!text) return;
    const e = useJournal.getState().addBankEntry(kind, category, text);
    onChange({ text: e.text, bankId: e.id });
  };

  return (
    <View style={styles.gap}>
      {entries.length ? (
        <Section flush>
          {entries.map((e, i) => {
            const selected = value?.bankId === e.id;
            return (
              <View key={e.id}>
                {i > 0 ? <Divider inset={space.l + 36} /> : null}
                <Press
                  feedback="highlight"
                  onPress={() => {
                    haptic.select();
                    onChange({ text: e.text, bankId: e.id });
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${e.text}, ${usageLabel(counts.get(e.id) ?? 0)}`}
                  style={selected ? styles.selectedRow : undefined}
                >
                  <View style={styles.choice}>
                    <View style={[styles.radio, selected && styles.radioOn]}>
                      {selected ? <View style={styles.radioDot} /> : null}
                    </View>
                    <View style={styles.flex}>
                      <T variant="body">{e.text}</T>
                      <T variant="footnote" tone="ink2">
                        {usageLabel(counts.get(e.id) ?? 0)}
                      </T>
                    </View>
                    {i === entries.length - 1 && !adding ? (
                      <AddButton
                        onPress={() => setAdding(true)}
                        label={`New ${CATEGORY_LABEL[category].toLowerCase()} idea`}
                      />
                    ) : null}
                  </View>
                </Press>
              </View>
            );
          })}
        </Section>
      ) : (
        <View style={styles.emptyLine}>
          <T variant="subhead" tone="ink2" style={styles.flex}>
            {`Your bank has no ${CATEGORY_LABEL[category].toLowerCase()} ideas yet. Add the first one.`}
          </T>
          {adding ? null : (
            <AddButton onPress={() => setAdding(true)} label={`New ${CATEGORY_LABEL[category].toLowerCase()} idea`} />
          )}
        </View>
      )}
      {adding ? (
        <View style={styles.newIdea}>
          <TextField
            autoFocus
            value={draft}
            onChangeText={setDraft}
            onDone={add}
            doneOnBlur
            onBlur={() => setAdding(false)}
            returnKeyType="done"
            placeholder={`A new ${CATEGORY_LABEL[category].toLowerCase()} idea`}
            placeholderTextColor={colors.ink3}
            selectionColor={colors.accent}
            style={styles.newInput}
            maxLength={60}
          />
        </View>
      ) : null}
    </View>
  );
}

function StarCards<C extends Category>({
  categories,
  choices,
  value,
  onChange,
}: {
  categories: readonly C[];
  choices: Partial<Record<C, Choice>>;
  value: C | null;
  onChange: (c: C) => void;
}) {
  return (
    <View style={styles.gapS}>
      {categories.map((c) => {
        const selected = value === c;
        return (
          <Press
            key={c}
            onPress={() => {
              haptic.select();
              onChange(c);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${CATEGORY_LABEL[c]}: ${choices[c]?.text ?? ''}`}
            style={[styles.card, selected && styles.cardOn]}
          >
            <View style={styles.flex}>
              <T variant="overline" tone={selected ? 'accent' : 'ink2'}>
                {CATEGORY_LABEL[c]}
              </T>
              <T variant="headline">{choices[c]?.text ?? ''}</T>
            </View>
            <Icon name="star.fill" size={22} color={selected ? colors.accent : colors.track} />
          </Press>
        );
      })}
    </View>
  );
}

function SetupFlow() {
  const params = useLocalSearchParams<{ month: string }>();
  const month = typeof params.month === 'string' && /^\d{4}-\d{2}$/.test(params.month) ? params.month : '';
  const months = useMonthsMap();
  const lookup = useDayLookup();
  const today = useToday();
  const rec = months.get(month);
  const prevRec = months.get(addMonths(month, -1));
  const form = `setup:${month}`;
  const [draft, setDraft] = useKept<Draft>(form, 'draft', () =>
    initialDraft(
      rec?.setup ?? null,
      prevRec?.setup ?? null,
      {
        lineup: prevRec?.close ? prevRec.close.keepLineup : true,
        priority: prevRec?.close ? prevRec.close.keepPriority : false,
        skill: prevRec?.close ? prevRec.close.keepSkill : true,
      },
      useJournal.getState().bank,
    ),
  );
  const challenges = useJournal((st) => st.challenges);
  const existingLink = useJournal((st) => st.months[month]?.kevinLink ?? null);
  const [kevinPick, setKevinPick] = useKept<{ kind: 'bucket' | 'rejections'; id: string } | null>(
    form,
    'kevin',
    existingLink ? { kind: existingLink.kind, id: existingLink.id } : null,
  );
  // Not-started or active bucket items, and not-started rejection items.
  const listItems = useMemo(
    () => [
      ...challenges.bucket
        .filter((b) => b.outcome === 'open')
        .map((b) => ({ key: `bucket:${b.id}`, text: b.title, sub: b.started ? 'Bucket list, active' : 'Bucket list' })),
      ...challenges.rejections
        .filter((r) => r.outcome === 'open' && !r.started)
        .map((r) => ({ key: `rejections:${r.id}`, text: r.title, sub: 'Rejection list' })),
    ],
    [challenges],
  );
  const [index, setIndex] = useKept(form, 'page', () => launchStep() ?? 0);
  // Once the month is saved: what it looks like, in place of the questions.
  const [done, setDone] = useState(false);
  const name = monthName(month);
  const [editing] = useState(!!rec?.setup);

  /** What a page still needs, in a few words; null when it is answered. */
  const needs = (() => {
    const page = PAGES[index];
    switch (page.kind) {
      case 'goal':
        return draft.goals[page.category] ? null : 'Pick a goal first';
      case 'hobby':
        return draft.hobbies[page.category] ? null : 'Pick a hobby first';
      case 'priority':
        return draft.priority ? null : 'Pick your priority first';
      case 'skill':
        return draft.skill ? null : 'Pick your skill first';
      case 'checks':
        return CHECK_KEYS.every((k) => draft.weeklyChecks[k].trim()) ? null : 'Write all three first';
      case 'outlook':
        return null;
      case 'extreme':
        return draft.extremeThing.trim() ? null : 'Write it down first';
    }
  })();
  const missing = useMissing(needs);

  const finish = async () => {
    const setup: MonthSetup = {
      goals: draft.goals as MonthSetup['goals'],
      hobbies: draft.hobbies as MonthSetup['hobbies'],
      priority: draft.priority!,
      priorityKind: draft.priorityKind,
      skill: draft.skill!,
      weeklyChecks: {
        check_1: draft.weeklyChecks.check_1.trim(),
        check_2: draft.weeklyChecks.check_2.trim(),
        check_3: draft.weeklyChecks.check_3.trim(),
      },
      outlook: draft.outlook.trim(),
      extremeThing: draft.extremeThing.trim(),
    };
    // Kevin's Rule from a list keeps its link while its text still equals the list item.
    const item = kevinPick ? challenges[kevinPick.kind].find((x) => x.id === kevinPick.id) : undefined;
    const prevLink = useJournal.getState().months[month]?.kevinLink ?? null;
    const link =
      kevinPick && item && setup.extremeThing
        ? prevLink && prevLink.kind === kevinPick.kind && prevLink.id === kevinPick.id
          ? prevLink
          : { kind: kevinPick.kind, id: kevinPick.id, confirmed: null, outcomeConfirmed: null }
        : null;
    useJournal.getState().updateMonth(month, (m) => {
      m.setup = setup;
      m.kevinLink = link;
    });
    dropDraft(form);
    const q = activateQuestion(link, item);
    if (q) {
      const a = await askList(q);
      if (a) useJournal.getState().answerList({ month }, 'activate', a);
    }
    haptic.success();
    if (editing) router.back();
    else setDone(true);
  };

  const next = () => (index === PAGES.length - 1 ? void finish() : setIndex(index + 1));
  /** From the glance: a month that has begun is seen in use on Today; one prepared early goes back to Plan. */
  const leave = () => {
    router.dismissAll();
    if (month <= monthOf(today)) {
      router.navigate('/');
      helloAgain();
    } else router.navigate('/plan');
  };

  const render = (i: number) => {
    if (i === GLANCE) {
      const saved = rec?.setup;
      return <Screen inFlow>{saved ? <Glance month={month} setup={saved} /> : null}</Screen>;
    }
    const page = PAGES[i];
    let title = '';
    let prompt = '';
    let body: React.ReactNode = null;
    switch (page.kind) {
      case 'goal':
        title = `${CATEGORY_LABEL[page.category]} goal`;
        prompt = 'Pick one from your ideas, or add a new one.';
        body = (
          <ChoiceList
            category={page.category}
            value={draft.goals[page.category]}
            onChange={(c) => setDraft((d) => ({ ...d, goals: { ...d.goals, [page.category]: c } }))}
          />
        );
        break;
      case 'hobby':
        title = `${CATEGORY_LABEL[page.category]} hobby`;
        prompt = 'Pick one from your ideas, or add a new one.';
        body = (
          <ChoiceList
            category={page.category}
            value={draft.hobbies[page.category]}
            onChange={(c) => setDraft((d) => ({ ...d, hobbies: { ...d.hobbies, [page.category]: c } }))}
          />
        );
        break;
      case 'priority': {
        title = 'Your priority';
        prompt = 'Which goal matters most this month?';
        const p = draft.priority;
        const hint =
          p && draft.goals[p]
            ? runHint(months, 'priority', month, draft.goals[p]!.bankId, draft.goals[p]!.text, lookup)
            : null;
        body = (
          <View style={styles.gap}>
            <StarCards
              categories={GOAL_CATEGORIES}
              choices={draft.goals}
              value={p}
              onChange={(c) => setDraft((d) => ({ ...d, priority: c }))}
            />
            <T variant="subhead" weight="600" tone="ink2">
              Are you building it or breaking it?
            </T>
            <Segmented
              options={[
                { value: 'build', label: 'Build' },
                { value: 'break', label: 'Break' },
              ]}
              value={draft.priorityKind}
              onChange={(v) => setDraft((d) => ({ ...d, priorityKind: v }))}
            />
            {hint ? (
              <T variant="subhead" tone="ink2">
                {hint}
              </T>
            ) : null}
          </View>
        );
        break;
      }
      case 'skill': {
        title = 'Your skill';
        prompt = 'Which hobby are you building as a skill?';
        const s = draft.skill;
        const hint =
          s && draft.hobbies[s]
            ? runHint(months, 'skill', month, draft.hobbies[s]!.bankId, draft.hobbies[s]!.text, lookup)
            : null;
        body = (
          <View style={styles.gap}>
            <StarCards
              categories={HOBBY_CATEGORIES}
              choices={draft.hobbies}
              value={s}
              onChange={(c) => setDraft((d) => ({ ...d, skill: c }))}
            />
            <T variant="subhead" tone="ink2">
              A skill carries over until you decide to move on.
            </T>
            {hint ? (
              <Section>
                <T variant="subhead">{hint}</T>
              </Section>
            ) : null}
          </View>
        );
        break;
      }
      case 'checks':
        title = 'Other commitments';
        prompt = 'Three things to do once a week. Each gets one box per week.';
        body = (
          <View style={styles.gap}>
            {CHECK_KEYS.map((k, i) => (
              <Field
                key={k}
                accessibilityLabel={`Weekly check ${i + 1}`}
                value={draft.weeklyChecks[k]}
                onChangeText={(t) => setDraft((d) => ({ ...d, weeklyChecks: { ...d.weeklyChecks, [k]: t } }))}
                placeholder={`Weekly check ${i + 1}`}
                maxLength={60}
                returnKeyType="next"
              />
            ))}
          </View>
        );
        break;
      case 'outlook':
        title = 'Outlook';
        prompt = `What you want from ${name}, one per line. Tick each off on the Month page.`;
        body = (
          <Field
            value={draft.outlook}
            onChangeText={(t) => setDraft((d) => ({ ...d, outlook: t }))}
            multiline
            minHeight={180}
            placeholder={'Finish the valuation chapters\nLand two interviews\nKeep the 5 pm dinner rule'}
          />
        );
        break;
      case 'extreme':
        title = NAMES.kevin;
        prompt = `The most extreme thing you will do in ${name}. At the end of the month the app asks if it was done.`;
        body = (
          <SuggestPicker
            label=""
            items={listItems}
            value={draft.extremeThing}
            from={kevinPick ? `${kevinPick.kind}:${kevinPick.id}` : null}
            onChange={(t, from) => {
              setDraft((d) => ({ ...d, extremeThing: t }));
              const [kind, id] = (from?.key ?? '').split(':');
              setKevinPick(from && (kind === 'bucket' || kind === 'rejections') ? { kind, id } : null);
            }}
            placeholder="Run 10 km without stopping"
            heading="From your lists"
          />
        );
        break;
    }
    return (
      <Screen inFlow>
        <StepHead title={title} prompt={prompt} />
        <MissingPart of={i === index ? missing : NOTHING_MISSING}>{body}</MissingPart>
        {page.kind === 'goal' || page.kind === 'hobby' ? (
          <T variant="footnote" tone="ink2" center>
            New ideas are saved to your bank for later months.
          </T>
        ) : null}
      </Screen>
    );
  };

  if (!month) return null;

  return (
    <Flow
      header={
        <ModalHeader
          title={done ? '' : editing ? `Edit ${name}` : `Set up ${name}`}
          onClose={done ? leave : () => router.back()}
          closeIcon="xmark"
          fullScreen
        />
      }
      parts={done ? null : PARTS}
      label={whereabouts(index)}
      index={done ? GLANCE : index}
      render={render}
      footer={
        done ? (
          <Button title="Done" onPress={leave} />
        ) : (
          <View style={styles.footer}>
            {index > 0 ? (
              <View style={styles.back}>
                <Button title="Back" kind="secondary" onPress={() => setIndex(index - 1)} />
              </View>
            ) : null}
            <View style={styles.flex}>
              <Button
                title={index === PAGES.length - 1 ? (editing ? 'Save changes' : `Start ${name}`) : 'Next'}
                onPress={next}
                missing={missing}
              />
            </View>
          </View>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.l },
  gapS: { gap: space.s },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    minHeight: TARGET + 12,
  },
  // The filled radio says which is chosen: no tinted band behind it.
  selectedRow: {},
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.boxBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  radioOn: { borderColor: colors.accent },
  emptyLine: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.accent },
  newIdea: { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: colors.accent },
  newInput: { ...type.body, color: colors.ink, minHeight: TARGET + 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.l,
    paddingLeft: space.m,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  // The chosen one takes the ember rule down its side.
  cardOn: { borderLeftColor: colors.accent },
  footer: { flexDirection: 'row', gap: space.s, alignItems: 'flex-end' },
  back: { width: 110 },
});

export default whole(SetupFlow);
