import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { daysInMonth, formatMonth, monthName, monthOf } from '@/domain/dates';
import { daysPassed } from '@/domain/progress';
import { useToday } from '@/features/hooks';
import type { MonthId } from '@/domain/types';
import { Months } from '@/features/month/months';
import { useNeed } from '@/features/whole';
import { TextAction } from '@/ui/controls';
import { Screen, TopBar } from '@/ui/layout';
import { T } from '@/ui/text';

export default function MonthScreen() {
  const today = useToday();
  const now = monthOf(today);
  // The month looked at; null is this one, so a new month comes by itself.
  const [other, setOther] = useState<MonthId | null>(null);
  const month = other ?? now;
  useNeed([month]);
  return (
    <Screen topInset tabRoot>
      <TopBar
        title={month.slice(0, 4) === now.slice(0, 4) ? monthName(month) : formatMonth(month)}
        trailing={
          month === now ? (
            <T variant="subhead" tone="ink2" chrome style={styles.tabular}>
              {`Day ${daysPassed(month, today)} of ${daysInMonth(month)}`}
            </T>
          ) : (
            <TextAction title={monthName(now)} onPress={() => setOther(null)} accessibilityLabel="Back to this month" />
          )
        }
      />
      <Months month={month} onMonth={(m) => setOther(m === now ? null : m)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
});
