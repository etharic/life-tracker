import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { formatMonth } from '@/domain/dates';
import { Months } from '@/features/month/months';
import { Empty, Screen } from '@/ui/layout';
import { BACK_FROM_EDGE } from '@/ui/pager';
import { useNeed, whole } from '@/features/whole';

/** Any month, opened from Look back. */
function AnyMonthScreen() {
  const params = useLocalSearchParams<{ month: string }>();
  const valid = typeof params.month === 'string' && /^\d{4}-\d{2}$/.test(params.month);
  const [month, setMonth] = useState(valid ? params.month : '');
  useNeed(month ? [month] : []);
  return (
    <Screen>
      <Stack.Screen
        options={{ title: valid ? formatMonth(month) : '', headerLargeTitleEnabled: true, ...BACK_FROM_EDGE }}
      />
      {valid ? <Months month={month} onMonth={setMonth} /> : <Empty title="This month could not be found" />}
    </Screen>
  );
}

export default whole(AnyMonthScreen);
