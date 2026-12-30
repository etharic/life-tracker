import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatWeekRange, monthName } from '@/domain/dates';
import { NAMES } from '@/domain/names';
import { buildIndex, mergeIndex, searchIndex, type SearchDoc, type SearchHit } from '@/domain/search';
import type { MonthId, WeekId } from '@/domain/types';
import { useJournal } from '@/state/journal';
import { Divider, Section } from '@/ui/layout';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

import { EntryRow, Marked } from './entry-row';
import { useYearsBack, type YearPart } from '@/features/whole';

function whereOf(hit: SearchHit): string {
  const { kind, ref } = hit.doc;
  switch (kind) {
    case 'week':
      return `Week highlight, ${formatWeekRange(ref as WeekId)}`;
    case 'month':
      return `Month highlight, ${monthName(ref as MonthId)} ${ref.slice(0, 4)}`;
    case 'defining':
      return `${NAMES.defining}, ${ref}`;
    case 'misogi':
      return `${NAMES.misogi}, ${ref}`;
    default:
      return '';
  }
}

function OtherRow({ hit }: { hit: SearchHit }) {
  const where = whereOf(hit);
  return (
    <Press
      feedback="highlight"
      onPress={() => router.push(hit.doc.route as Href)}
      accessibilityLabel={`${where}: ${hit.doc.head.text}`}
    >
      <View style={styles.other}>
        <T variant="footnote" weight="600" tone="ink2">
          {where}
        </T>
        <T variant="journalBody" numberOfLines={3}>
          <Marked text={hit.doc.head.text} marks={hit.headMarks} />
        </T>
      </View>
    </Press>
  );
}

const everything = () => true;

function same(a: YearPart, b: YearPart): boolean {
  const eq = <T,>(x: Record<string, T>, y: Record<string, T>) => {
    const k = Object.keys(x);
    return k.length === Object.keys(y).length && k.every((i) => x[i] === y[i]);
  };
  return eq(a.days, b.days) && eq(a.months, b.months);
}

/** Results for a query of two or more characters, newest first. */
export function SearchResults({ query }: { query: string }) {
  const years = useJournal((s) => s.years);
  const { parts, more: older, done } = useYearsBack(everything);
  // Year after year, newest first: what is found shows while older years are still being read.
  useEffect(() => {
    if (!done) older();
  }, [done, older, parts]);
  // Folding every entry is done once for each year, not on every keystroke.
  const [folded] = useState(() => new Map<string, { part: YearPart; docs: SearchDoc[] }>());
  const index = useMemo(() => {
    const docs = parts.flatMap((p) => {
      const known = folded.get(p.year);
      if (known && same(known.part, p)) return known.docs;
      const made = buildIndex({ days: p.days, months: p.months, years: {} });
      folded.set(p.year, { part: p, docs: made });
      return made;
    });
    return mergeIndex(docs, buildIndex({ days: {}, months: {}, years }));
  }, [parts, years, folded]);
  const day = (d: string) => parts.find((p) => d in p.days)?.days[d];
  const incidentOf = (d: string) => parts.find((p) => d.startsWith(p.year))?.months[d.slice(0, 7)]?.extremeIncident;
  const [q, setQ] = useState(query);
  useEffect(() => {
    const t = setTimeout(() => setQ(query), 150);
    return () => clearTimeout(t);
  }, [query]);
  const { hits, more } = useMemo(() => searchIndex(index, q), [index, q]);
  const shown = q.trim();
  return (
    <>
      <T variant="footnote" tone="ink2" style={styles.count}>
        {hits.length
          ? more
            ? `Showing the newest ${hits.length}`
            : `${hits.length} ${hits.length === 1 ? 'result' : 'results'}`
          : done
            ? `Nothing found for “${shown}”.`
            : 'Looking through the years'}
      </T>
      {hits.length ? (
        <Section flush>
          {hits.map((h, i) => (
            <View key={h.doc.key}>
              {i > 0 ? <Divider /> : null}
              {h.doc.kind === 'day' && day(h.doc.ref) ? (
                <EntryRow
                  day={day(h.doc.ref)!}
                  match={{ headMarks: h.headMarks, snippet: h.snippet, snippetMarks: h.snippetMarks }}
                  incident={incidentOf(h.doc.ref)?.date === h.doc.ref}
                />
              ) : (
                <OtherRow hit={h} />
              )}
            </View>
          ))}
        </Section>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  count: { paddingHorizontal: space.xs },
  other: {
    gap: 3,
    paddingVertical: space.m,
    paddingHorizontal: space.l,
    borderLeftWidth: 4,
    borderLeftColor: colors.track,
  },
});
