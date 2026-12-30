import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { yearSuggestions } from '@/domain/chain';
import { isISODate, toISO } from '@/domain/dates';
import { NAMES } from '@/domain/names';
import { emptyYear, type ISODate } from '@/domain/types';
import { MediaEditor } from '@/features/day/media-editor';
import { useToday } from '@/features/hooks';
import { definingFrom, definingKey } from '@/features/year/defining';
import { dropDraft, useKept } from '@/state/drafts';
import { useJournal } from '@/state/journal';
import { Button, Field, TextAction } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Screen, ScreenHeader, Section } from '@/ui/layout';
import { MissingPart, useMissing } from '@/ui/missing';
import { ModalHeader } from '@/ui/modal';
import { SuggestPicker } from '@/ui/suggest-picker';
import { T } from '@/ui/text';
import { colors, palette, space, TARGET } from '@/ui/theme';
import { Room } from '@/ui/backdrop';
import { whole } from '@/features/whole';

const toDate = (iso: ISODate) =>
  new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const fromDate = (d: Date) => toISO(d.getFullYear(), d.getMonth() + 1, d.getDate());

/**
 * A year's defining moment, edited at any time: from the year's month highlights, Kevin's Rules
 * and extreme incidents, or in your own words, with an optional date, notes, photos and voice
 * notes. The review itself (from 25 December) is /year-review; a year's page is /year.
 *   ?date=YYYY-MM-DD  opened from Today's menu: it happened today
 */
function DefiningMoment() {
  const params = useLocalSearchParams<{ year: string; mode?: string; date?: string }>();
  const y = typeof params.year === 'string' && /^\d{4}$/.test(params.year) ? params.year : '';
  const today = useToday();
  const scheme = useColorScheme();
  const months = useJournal((s) => s.months);
  const days = useJournal((s) => s.days);
  const rec = useJournal((s) => s.years[y]) ?? emptyYear(y);
  const items = useMemo(() => yearSuggestions(y, months, days), [y, months, days]);
  const form = `defining:${y}`;
  const [text, setText] = useKept(form, 'text', rec.defining?.text ?? '');
  const [key, setKey] = useKept<string | null>(form, 'key', definingKey(rec.defining, rec.definingFrom));
  const asked = isISODate(params.date) && params.date.startsWith(`${y}-`) ? params.date : null;
  const [date, setDate] = useKept<ISODate | null>(form, 'date', rec.defining?.date ?? asked);
  const [name, setName] = useKept(form, 'name', rec.name);
  const missing = useMissing(text.trim() ? null : 'Pick or write the moment first');
  const [notes, setNotes] = useKept(form, 'notes', rec.notes);

  if (!y) return null;
  if (params.mode === 'view') return <Redirect href={`/year/${y}`} />;
  if (params.mode !== 'edit') return <Redirect href={`/year-review/${y}`} />;

  const save = () => {
    const { defining, from } = definingFrom(text, key, months, date);
    if (!defining) return;
    useJournal.getState().updateYear(y, (r) => {
      r.defining = defining;
      r.definingFrom = from;
      r.notes = notes.trim();
      r.name = name.trim();
    });
    dropDraft(form);
    haptic.success();
    router.back();
  };

  const first = `${y}-01-01`;
  const last = today < `${y}-12-31` ? today : `${y}-12-31`;

  return (
    <Room style={styles.fill}>
      <ModalHeader title="" onClose={() => router.back()} />
      <Screen footer={<Button title="Save" onPress={save} missing={missing} />}>
        <ScreenHeader overline={y} title={NAMES.defining} />
        <MissingPart of={missing}>
          <SuggestPicker
            label={`Which moment defined ${y}?`}
            items={items}
            value={text}
            from={key}
            onChange={(t, from) => {
              setText(t);
              setKey(from?.key ?? null);
            }}
            placeholder="Something you achieved, or something that happened to you"
            heading={`From ${y}`}
            multiline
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
                  minimumDate={toDate(first)}
                  maximumDate={toDate(last < first ? first : last)}
                  accentColor={palette[scheme === 'dark' ? 'dark' : 'light'].accent}
                  onValueChange={(_, d) => setDate(fromDate(d))}
                />
                <TextAction title="Remove" tone="ink2" onPress={() => setDate(null)} />
              </>
            ) : (
              <TextAction title="Add a date" onPress={() => setDate(last < first ? first : last)} />
            )}
          </View>
        </Section>

        <Section>
          <View style={styles.gap}>
            <Field
              value={notes}
              onChangeText={setNotes}
              multiline
              minHeight={120}
              placeholder="What happened, and why it defined the year."
              autoCapitalize="sentences"
            />
            <MediaEditor owner={y} media={rec.media} />
          </View>
        </Section>

        <Field
          label="A name for the year"
          value={name}
          onChangeText={setName}
          placeholder="Optional"
          limit={60}
          returnKeyType="done"
          autoCapitalize="sentences"
        />
      </Screen>
    </Room>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  gap: { gap: space.m },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TARGET },
});

export default whole(DefiningMoment);
