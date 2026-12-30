import { Stack } from 'expo-router';
import { useMemo } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatMonth, monthOf } from '@/domain/dates';
import type { DayEntry } from '@/domain/types';
import { EntryRow } from '@/features/past/entry-row';
import { useYearsBack } from '@/features/whole';
import { Empty } from '@/ui/layout';
import { T } from '@/ui/text';
import { colors, GUTTER, space } from '@/ui/theme';
import { Room } from '@/ui/backdrop';

/** Every day title, newest first, grouped by month. Tap opens the day. */
export default function DayTitles() {
  const { parts, more, done } = useYearsBack((p) => Object.values(p.days).some((d) => d.title.trim()));
  const insets = useSafeAreaInsets();
  const sections = useMemo(() => {
    const titled = parts.flatMap((p) =>
      Object.values(p.days)
        .filter((d) => d.title.trim())
        .sort((a, b) => (a.date < b.date ? 1 : -1)),
    );
    const out: { title: string; data: DayEntry[] }[] = [];
    for (const d of titled) {
      const m = monthOf(d.date);
      if (!out.length || out[out.length - 1].title !== m) out.push({ title: m, data: [] });
      out[out.length - 1].data.push(d);
    }
    return out;
  }, [parts]);

  return (
    <Room style={styles.list}>
      {/* The list comes first so the native large title tracks its scrolling. */}
      <SectionList
        style={styles.list}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: insets.bottom + space.huge }}
        sections={sections}
        keyExtractor={(d) => d.date}
        stickySectionHeadersEnabled={false}
        onEndReached={more}
        onEndReachedThreshold={1}
        ListEmptyComponent={
          done ? (
            <Empty
              title="No day titles yet"
              body="Give a day a one-line title when you close it, and it appears here."
            />
          ) : undefined
        }
        renderSectionHeader={({ section }) => (
          <T variant="overline" tone="ink2" style={styles.header}>
            {formatMonth(section.title)}
          </T>
        )}
        renderItem={({ item, index, section }) => {
          const incident =
            parts.find((p) => item.date.startsWith(p.year))?.months[monthOf(item.date)]?.extremeIncident?.date ===
            item.date;
          const first = index === 0;
          const last = index === section.data.length - 1;
          return (
            <View style={[styles.cell, first && styles.first, last && styles.last]}>
              {!first ? <View style={styles.sepLine} /> : null}
              <EntryRow day={item} incident={incident} />
            </View>
          );
        }}
      />
      <Stack.Screen options={{ title: 'Day titles', headerLargeTitleEnabled: false }} />
    </Room>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  header: { marginTop: space.xl, marginBottom: space.s, marginLeft: space.xs },
  // A plain list on the paper: lines between the titles, no grouped box around them.
  cell: { marginHorizontal: -space.l },
  first: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
  last: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.hairline },
  sepLine: { height: StyleSheet.hairlineWidth, backgroundColor: colors.hairline, marginLeft: space.l },
});
