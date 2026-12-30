import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { formatFull, toISO } from '@/domain/dates';
import { becameOf } from '@/domain/misogi';
import type { ChallengeKind, ISODate } from '@/domain/types';
import { CHALLENGE_COPY } from '@/features/past/challenges';
import { useToday } from '@/features/hooks';
import { dropDraft, useKept } from '@/state/drafts';
import { deleteChallenge } from '@/state/deletions';
import { useJournal } from '@/state/journal';
import { Button, Field, Segmented, TextAction } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Row, Screen, ScreenHeader, Section } from '@/ui/layout';
import { MissingPart, useMissing } from '@/ui/missing';
import { ModalHeader } from '@/ui/modal';
import { T } from '@/ui/text';
import { colors, palette, space, TARGET } from '@/ui/theme';
import { Room } from '@/ui/backdrop';

type Status = 'todo' | 'active' | 'failed' | 'succeeded';

const NOTES_HINT: Record<ChallengeKind, string> = {
  rejections: 'Who you asked, what you said, what you learned.',
  bucket: 'Why it matters, what it takes, how it went.',
  experiments: 'What you are testing, and what you notice day by day.',
};

const toDate = (iso: ISODate) =>
  new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const fromDate = (d: Date) => toISO(d.getFullYear(), d.getMonth() + 1, d.getDate());

/** One item on a challenge list: what it is, when (optional), where it stands, and notes (optional). */
export default function ChallengeEditor() {
  const params = useLocalSearchParams<{ kind: string; id: string; start?: string }>();
  const kind: ChallengeKind = params.kind === 'bucket' || params.kind === 'experiments' ? params.kind : 'rejections';
  const copy = CHALLENGE_COPY[kind];
  const today = useToday();
  const scheme = useColorScheme();
  const existing = useJournal((s) => s.challenges[kind].find((r) => r.id === params.id));
  const months = useJournal((s) => s.months);
  const years = useJournal((s) => s.years);
  const became = existing ? becameOf(kind, existing.id, months, years) : [];
  const form = `challenge:${kind}:${existing ? existing.id : params.start ? 'new-active' : 'new'}`;
  const [title, setTitle] = useKept(form, 'title', existing?.title ?? '');
  const [date, setDate] = useKept<ISODate | null>(form, 'date', existing?.date ?? null);
  const [status, setStatus] = useKept<Status>(
    form,
    'status',
    !existing
      ? params.start
        ? 'active'
        : 'todo'
      : existing.outcome !== 'open'
        ? existing.outcome
        : existing.started
          ? 'active'
          : 'todo',
  );
  const [notes, setNotes] = useKept(form, 'notes', existing?.notes ?? '');

  const save = () => {
    if (!title.trim()) return;
    useJournal.getState().saveChallenge(kind, {
      id: existing?.id,
      title: title.trim(),
      date,
      started: status !== 'todo',
      outcome: status === 'failed' || status === 'succeeded' ? status : 'open',
      notes: notes.replace(/\s+$/, ''),
    });
    dropDraft(form);
    haptic.success();
    router.back();
  };

  const remove = () => {
    if (!existing) return;
    haptic.commit();
    dropDraft(form);
    deleteChallenge(kind, existing.id);
    router.back();
  };
  const missing = useMissing(title.trim() ? null : 'Write what it is first');

  return (
    <Room style={styles.fill}>
      <ModalHeader title="" onClose={() => router.back()} />
      <Screen footer={<Button title="Save" onPress={save} missing={missing} />}>
        <ScreenHeader overline={copy.title} title={existing ? `Edit ${copy.noun}` : `New ${copy.noun}`} />
        {became.length ? (
          <T variant="subhead" tone="ink2">
            {became.join(', ')}
          </T>
        ) : null}
        <MissingPart of={missing}>
          <Field
            value={title}
            onChangeText={setTitle}
            placeholder={copy.question}
            accessibilityLabel={copy.question}
            autoCapitalize="sentences"
            autoFocus={!existing}
            returnKeyType="done"
          />
        </MissingPart>
        <Section>
          <View style={styles.dateRow}>
            <T variant="body" style={styles.flex}>
              Date
            </T>
            {date ? (
              <>
                <DateTimePicker
                  value={toDate(date)}
                  mode="date"
                  display="compact"
                  accentColor={palette[scheme === 'dark' ? 'dark' : 'light'].accent}
                  onValueChange={(_, d) => setDate(fromDate(d))}
                />
                <TextAction title="Remove" tone="ink2" onPress={() => setDate(null)} />
              </>
            ) : (
              <TextAction title="Add a date" onPress={() => setDate(today)} />
            )}
          </View>
        </Section>
        <View style={styles.gap}>
          <T variant="subhead" weight="600" tone="ink2">
            Where it stands
          </T>
          <Segmented
            options={[
              { value: 'todo', label: 'Not started' },
              { value: 'active', label: 'Active' },
              { value: 'failed', label: copy.failed },
              { value: 'succeeded', label: copy.succeeded },
            ]}
            value={status}
            onChange={setStatus}
          />
        </View>
        {kind === 'experiments' ? (
          <View style={styles.labelRow}>
            <T variant="subhead" weight="600" tone="ink2" style={styles.flex}>
              Observations
            </T>
            {/* Each observation starts with its day, so the notes read as a log of the experiment. */}
            <TextAction
              title="Add today’s"
              onPress={() => {
                haptic.select();
                const stamp = `${formatFull(today)}: `;
                setNotes((n) => (n.trim() ? `${n.replace(/\s+$/, '')}\n\n${stamp}` : stamp));
              }}
            />
          </View>
        ) : null}
        <Field
          value={notes}
          onChangeText={setNotes}
          multiline
          minHeight={160}
          placeholder={NOTES_HINT[kind]}
          autoCapitalize="sentences"
        />
        {existing ? (
          <Section flush>
            <Row title={`Delete ${copy.noun}`} onPress={remove} chevron={false} />
          </Section>
        ) : null}
      </Screen>
    </Room>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  gap: { gap: space.s },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TARGET },
});
