import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addMonths, dayNumber, monthDates, monthName, monthOf, MONTHS, weekdayShort } from '@/domain/dates';
import { averageOf, METRIC_KEYS, METRICS, sumsOf, valueOf, type Metric } from '@/domain/health';
import type { MonthId } from '@/domain/types';
import { useToday } from '@/features/hooks';
import { HealthChart } from '@/features/past/health-chart';
import { needSide, needSums, takeIn, useSide } from '@/state/side';
import { Segmented } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Empty, Screen } from '@/ui/layout';
import { BACK_FROM_EDGE, Pager } from '@/ui/pager';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, GUTTER, space, TARGET } from '@/ui/theme';

type Scope = 'month' | 'year';
const COUNTED: Metric[] = ['sleep', 'steps', 'exercise', 'daylight'];
/** Months counted from here, so the pages beside each other are months beside each other. */
const numberOf = (m: MonthId) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;
const monthAt = (i: number): MonthId => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;

/** Apple Health over a month or a year, as the shortcut brought it. What it has no reading for is left out. */
export default function HealthPage() {
  const today = useToday();
  const { month } = useLocalSearchParams<{ month?: string }>();
  const [scope, setScope] = useState<Scope>('month');
  const [at, setAt] = useState<MonthId>(/^\d{4}-\d{2}$/.test(month ?? '') ? month! : monthOf(today));
  const sums = useSide((s) => s.sums);
  useEffect(() => {
    if (!sums) void needSums();
  }, [sums]);
  useFocusEffect(useCallback(() => void takeIn(), []));

  const nowIndex = scope === 'month' ? numberOf(monthOf(today)) : Number(today.slice(0, 4));
  const index = scope === 'month' ? numberOf(at) : Number(at.slice(0, 4));
  const go = (i: number) => {
    if (i > nowIndex) return;
    haptic.select();
    const m = scope === 'month' ? monthAt(i) : `${i}-${at.slice(5)}`;
    setAt(m > monthOf(today) ? monthOf(today) : m);
  };
  if (sums && !Object.keys(sums).length)
    return (
      <>
        <Stack.Screen options={{ title: 'Health' }} />
        <Screen>
          <Empty
            title="Nothing from Apple Health yet"
            body="Once a day, a shortcut on this iPhone hands over yesterday’s sleep, steps, heart and weight. They show up here after its first run."
          />
        </Screen>
      </>
    );
  return (
    <>
      <Stack.Screen options={{ title: 'Health', ...BACK_FROM_EDGE }} />
      <Screen>
        <Segmented
          options={[
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
          ]}
          value={scope}
          onChange={setScope}
        />
        <View style={styles.turner}>
          <Press onPress={() => go(index - 1)} style={styles.turn} accessibilityLabel="Previous">
            <Icon name="chevron.left" size={17} color={colors.accent} weight="semibold" />
          </Press>
          <T variant="title" center accessibilityRole="header" style={styles.flex}>
            {scope === 'month' ? `${monthName(at)} ${at.slice(0, 4)}` : at.slice(0, 4)}
          </T>
          <Press
            onPress={() => go(index + 1)}
            disabled={index >= nowIndex}
            style={styles.turn}
            accessibilityLabel="Next"
          >
            <Icon name="chevron.right" size={17} color={colors.accent} weight="semibold" />
          </Press>
        </View>
        <Pager
          key={scope}
          index={index}
          max={nowIndex}
          swipe
          fit
          onIndex={go}
          render={(i) => (
            <View style={styles.page}>
              {scope === 'month' ? <OfMonth month={monthAt(i)} /> : <OfYear year={String(i)} />}
            </View>
          )}
        />
      </Screen>
    </>
  );
}

function OfMonth({ month }: { month: MonthId }) {
  const health = useSide((s) => s.health[month]);
  useEffect(() => {
    if (!health) void needSide([month]);
  }, [health, month]);
  if (!health) return null;
  const sums = sumsOf(health);
  const shown = METRIC_KEYS.filter((m) => sums[m]);
  if (!shown.length) return <Empty title="No readings this month" />;
  return shown.map((m) => (
    <HealthChart
      key={m}
      label={METRICS[m].label}
      average={averageOf([sums], m)}
      counted={COUNTED.includes(m)}
      show={METRICS[m].show}
      readings={monthDates(month).map((d) => ({
        name: `${weekdayShort(d)} ${dayNumber(d)}`,
        value: valueOf(health[d], m) ?? null,
      }))}
    />
  ));
}

function OfYear({ year }: { year: string }) {
  const sums = useSide((s) => s.sums);
  if (!sums) return null;
  const months = MONTHS.map((_, i) => addMonths(`${year}-01`, i));
  const shown = METRIC_KEYS.filter((m) => months.some((x) => sums[x]?.[m]));
  if (!shown.length) return <Empty title="No readings this year" />;
  return shown.map((m) => (
    <HealthChart
      key={m}
      label={METRICS[m].label}
      average={averageOf(
        months.map((x) => sums[x]),
        m,
      )}
      counted={COUNTED.includes(m)}
      show={METRICS[m].show}
      readings={months.map((x, i) => ({ name: MONTHS[i], value: averageOf([sums[x]], m) }))}
    />
  ));
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  turner: { flexDirection: 'row', alignItems: 'center' },
  turn: { width: TARGET, height: TARGET, alignItems: 'center', justifyContent: 'center' },
  page: { paddingHorizontal: GUTTER, gap: space.xxl },
});
