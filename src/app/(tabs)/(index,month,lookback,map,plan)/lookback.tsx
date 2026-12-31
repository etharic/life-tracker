import { router, type Href } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Settings,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { STACK_SCALE } from '@/ui/bar';
import { TextField } from '@/ui/text-field';

import { monthOf } from '@/domain/dates';
import { countsOf, type MonthCounts } from '@/domain/shorts';
import type { DayEntry } from '@/domain/types';
import { CHALLENGE_KINDS } from '@/domain/types';
import { CHALLENGE_COPY, CHALLENGE_ROUTE } from '@/features/past/challenges';
import { useToday } from '@/features/hooks';
import { SearchResults } from '@/features/past/search-results';
import { GoodDays, OnThisDay } from '@/features/past/remember';
import { Weekdays } from '@/features/past/stats';
import { useJournal } from '@/state/journal';
import { Icon } from '@/ui/icon';
import { useQuickSearch } from '@/state/quick-search';
import { TextAction } from '@/ui/controls';
import { Row, Rows, Screen } from '@/ui/layout';
import { Ribbon, RibbonStack } from '@/ui/ribbon';
import { MisogiRibbon } from '@/features/year/plan-line';
import { colors, radius, space, type } from '@/ui/theme';
import { NAMES } from '@/domain/names';

type Item = { title: string; href: Href; icon: SFSymbol; value: string };

/** Every list in the archive, grouped by how often it grows, each with a live count. */
function useArchive(): { title: string; items: Item[] }[] {
  const large = useWindowDimensions().fontScale > STACK_SCALE;
  const days = useJournal((s) => s.days);
  const months = useJournal((s) => s.months);
  const years = useJournal((s) => s.years);
  const achievements = useJournal((s) => s.achievements);
  const challenges = useJournal((s) => s.challenges);
  const counts = useJournal((s) => s.counts);
  const through = useJournal((s) => s.through);
  const today = useToday();
  return useMemo(() => {
    // The older months are counted already; this one and the last are counted here.
    const sum: MonthCounts = { titles: 0, weekHighlights: 0, weeks: 0, highlights: 0, kevin: 0 };
    const add = (c: MonthCounts) => (Object.keys(sum) as (keyof MonthCounts)[]).forEach((k) => (sum[k] += c[k]));
    Object.values(counts).forEach(add);
    const live = new Map<string, DayEntry[]>();
    for (const m of Object.keys(months)) if (m > through) live.set(m, []);
    for (const d of Object.values(days)) {
      const m = monthOf(d.date);
      if (m > through) live.set(m, [...(live.get(m) ?? []), d]);
    }
    for (const [m, list] of live) add(countsOf(list, months[m]));
    const thisMonth = (live.get(monthOf(today)) ?? []).filter((d) => d.feeling != null);
    const avg = thisMonth.length ? thisMonth.reduce((k, d) => k + (d.feeling ?? 0), 0) / thisMonth.length : null;
    const n = (x: number) => String(x);
    return [
      {
        title: 'Challenges',
        // Every challenge list there is, so a new one shows up here by itself.
        items: CHALLENGE_KINDS.map((k) => ({
          title: CHALLENGE_COPY[k].title,
          href: CHALLENGE_ROUTE[k],
          icon: CHALLENGE_COPY[k].icon,
          value: n(challenges[k].length),
        })),
      },
      {
        title: 'Every day',
        items: [
          {
            title: 'Day titles',
            href: '/past/titles',
            icon: 'text.book.closed',
            value: n(sum.titles),
          },
          {
            title: 'Feelings',
            href: '/past/feelings',
            icon: 'square.grid.3x3',
            value: avg == null ? '' : large ? avg.toFixed(1) : `${avg.toFixed(1)} this month`,
          },
          { title: 'Health', href: '/past/health', icon: 'heart', value: '' },
        ],
      },
      {
        title: 'Every week',
        items: [
          {
            title: 'Week highlights',
            href: '/past/highlights',
            icon: 'sparkle',
            value: n(sum.weekHighlights),
          },
          {
            title: 'Commitments',
            href: '/past/priorities',
            icon: 'checklist',
            value: n(sum.weeks),
          },
        ],
      },
      {
        title: 'Every month',
        items: [
          {
            title: 'Month highlights',
            href: '/past/month-highlights',
            icon: 'sparkles',
            // Good or bad: the closing highlight and the extreme incident count together.
            value: n(sum.highlights),
          },
          {
            title: 'Kevin’s Rules',
            href: '/past/extremes',
            icon: 'flag',
            value: n(sum.kevin),
          },
          { title: 'Achievements', href: '/past/achievements', icon: 'star', value: n(achievements.length) },
        ],
      },
      {
        title: 'Every year',
        items: [
          {
            title: NAMES.definingPlural,
            href: '/past/defining',
            icon: 'calendar',
            value: n(Object.values(years).filter((y) => y.defining).length),
          },
          {
            title: 'Yearbook',
            href: '/yearbook',
            icon: 'book.closed',
            value: today.slice(0, 4),
          },
        ],
      },
    ];
  }, [days, months, years, achievements, challenges, counts, through, today, large]);
}

/**
 * Look back: no title (the tab bar names it): the weekdays and the archive by how
 * often it grows. Search starts from "Quick search" beside the shrunk tab bar (scroll down to
 * shrink it); it opens the field here at the top, with the results under it.
 */
export default function LookBackHub() {
  // Simulator screenshots fill the field with the launch argument `-LTSearch <words>`. Unused on a phone.
  const [query, setQuery] = useState(() => {
    const v: unknown = Settings.get('LTSearch');
    return typeof v === 'string' ? v : '';
  });
  const groups = useArchive();
  const scroll = useRef<ScrollViewInstance>(null);
  const opened = useQuickSearch((s) => s.open);
  const open = opened || query.length > 0;
  const searching = open && query.trim().length >= 2;
  const lastY = useRef(0);

  // Opened from the pill: back to the top, where the field is.
  useEffect(() => {
    if (opened) scroll.current?.scrollTo({ y: 0, animated: true });
  }, [opened]);
  // Leaving the page: the pill goes with it, and comes back with the next scroll down.
  useFocusEffect(useCallback(() => () => useQuickSearch.getState().setMinimized(false), []));

  // The bar shrinks on a scroll down and grows back on a scroll up or at the top (iOS's own rule);
  // the pill follows the same, since iOS does not say when the bar has shrunk.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y + e.nativeEvent.contentInset.top;
    const dy = y - lastY.current;
    lastY.current = y;
    const q = useQuickSearch.getState();
    if (y <= 8) q.setMinimized(false);
    else if (dy > 2) q.setMinimized(true);
    else if (dy < -6) q.setMinimized(false);
  };
  const close = () => {
    setQuery('');
    useQuickSearch.getState().setOpen(false);
  };

  return (
    <Screen topInset tabRoot scrollRef={scroll} onScroll={onScroll} scrollEventThrottle={16}>
      {open ? (
        <View style={styles.searchLine}>
          <View style={styles.search}>
            <Icon name="magnifyingglass" size={16} color={colors.ink3} />
            <TextField
              value={query}
              onChangeText={setQuery}
              placeholder="Quick search"
              placeholderTextColor={colors.ink3}
              selectionColor={colors.accent}
              returnKeyType="search"
              clearButtonMode="while-editing"
              autoCorrect={false}
              autoCapitalize="none"
              autoFocus={opened}
              style={styles.searchInput}
              accessibilityLabel="Quick search"
            />
          </View>
          <TextAction title="Cancel" onPress={close} />
        </View>
      ) : null}
      {searching ? (
        <SearchResults query={query} />
      ) : (
        <View style={styles.groups}>
          <OnThisDay />
          <GoodDays />
          {/* The weekdays and the archive as ribbons, one on the next, each named on its side. */}
          <RibbonStack>
            <MisogiRibbon />
            <Weekdays />
            {groups.map((g) => (
              <Ribbon key={g.title} label={g.title} tint={colors.ink2}>
                <Rows inset={space.l + 18 + space.m}>
                  {g.items.map((it) => (
                    <Row
                      key={it.title}
                      leading={<Icon name={it.icon} size={18} color={colors.accent} />}
                      title={it.title}
                      value={it.value}
                      onPress={() => router.push(it.href)}
                    />
                  ))}
                </Rows>
              </Ribbon>
            ))}
          </RibbonStack>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space.xxl },
  ribbons: { gap: 2 },
  searchLine: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingHorizontal: space.m,
    minHeight: 44,
    // The search field keeps its box, as iOS search fields do.
    borderRadius: radius.control,
    backgroundColor: colors.fill,
  },
  searchInput: { ...type.body, flex: 1, color: colors.ink, paddingVertical: space.s },
});
