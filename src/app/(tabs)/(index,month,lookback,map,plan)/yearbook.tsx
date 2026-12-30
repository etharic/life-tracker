import { Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeOutDown } from 'react-native-reanimated';

import { monthNumber, printedMonths } from '@/domain/yearbook';
import type { Edition } from '@/export/book';
import { bookTitle, makeBook, shareBook } from '@/export/run';
import { useToday } from '@/features/hooks';
import { lastSeen, setSeen } from '@/features/moments/seen-once';
import { Strip } from '@/features/yearbook/strip';
import { useJournal } from '@/state/journal';
import { logError } from '@/storage/error-log';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Empty, Explainer, Screen } from '@/ui/layout';
import { EASE_OUT } from '@/ui/motion';
import { BACK_FROM_EDGE, Pager } from '@/ui/pager';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, GUTTER, space, TARGET } from '@/ui/theme';
import { WorkButton, type Tell } from '@/ui/work-button';

/** The newest month that has come out of the slot, in any year. */
const NEWEST = 'book';
/** The strip hangs still while the page itself comes in; then the new month prints. */
const WAIT_MS = 450;

/** The yearbook: a year as a strip that grows month by month, and the finished book in two editions. */
export default function Yearbook() {
  const today = useToday();
  const lines = useJournal((s) => s.lines);
  const name = useJournal((s) => s.years);
  const years = useMemo(() => [...new Set(Object.keys(lines).map((m) => Number(m.slice(0, 4))))].sort(), [lines]);
  const last = years.at(-1) ?? Number(today.slice(0, 4));
  const first = years[0] ?? last;
  const [picked, setPicked] = useState<number | null>(null);
  const at = picked ?? last;
  const [making, setMaking] = useState<{ year: number; run: number; out: number } | null>(null);

  const go = (y: number) => {
    if (y < first || y > last) return;
    haptic.select();
    setPicked(y);
  };
  const make = (edition: Edition) => async (tell: Tell) => {
    const year = String(at);
    const s = useJournal.getState();
    const months = printedMonths(year, s.today, s.lines, s.months);
    setMaking((m) => ({ year: at, run: (m?.run ?? 0) + 1, out: 0 }));
    try {
      const book = await makeBook(year, edition, (month, doing) => {
        const part = month ? Number(month.slice(5)) / 13 : 0.95;
        tell(part, doing);
        const out = month ? months.filter((m) => m <= month).length : months.length;
        setMaking((m) => m && { ...m, out });
      });
      tell(1);
      setMaking((m) => m && { ...m, out: months.length });
      await shareBook(book, edition);
    } catch (e) {
      logError(e, 'background');
      // The strip as it hangs, whole again.
      setMaking((m) => m && { ...m, out: months.length });
      throw e;
    }
  };

  if (!years.length)
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Yearbook' }} />
        <Empty title="No yearbook yet" body="The first one starts once you have written a day." />
      </Screen>
    );
  const called = name[String(at)]?.name.trim();
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Yearbook', ...BACK_FROM_EDGE }} />
      <View style={styles.turner}>
        <Turn name="chevron.left" label="Previous year" off={at <= first} onPress={() => go(at - 1)} />
        <View style={styles.flex}>
          <T variant="title" center accessibilityRole="header">
            {bookTitle(String(at))}
          </T>
          {called ? (
            <T variant="journalTitle" tone="ink2" center>
              {called}
            </T>
          ) : null}
        </View>
        <Turn name="chevron.right" label="Next year" off={at >= last} onPress={() => go(at + 1)} />
      </View>
      <View style={styles.buttons} key={at}>
        <WorkButton
          title="Book to print"
          icon="printer"
          working="Opening the year"
          failed="The book was not finished."
          work={make('print')}
        />
        <WorkButton
          title="Digital book"
          icon="book"
          kind="secondary"
          working="Opening the year"
          failed="The book was not finished."
          work={make('digital')}
        />
      </View>
      <Pager
        index={at}
        min={first}
        max={last}
        swipe
        fit
        onIndex={go}
        render={(y) => (
          <View style={styles.page}>
            <Year year={y} shown={y === at} making={making?.year === y ? making : null} />
          </View>
        )}
      />
      <Explainer>
        The book to print has everything you wrote and all your data. The digital one adds the small pictures: tapped,
        the original plays from a folder with the album beside the book, or opens in Google Photos.
      </Explainer>
    </Screen>
  );
}

function Year({ year, shown, making }: { year: number; shown: boolean; making: { run: number; out: number } | null }) {
  const today = useToday();
  const lines = useJournal((s) => s.lines);
  const records = useJournal((s) => s.months);
  const months = useMemo(() => printedMonths(String(year), today, lines, records), [year, today, lines, records]);
  // What was out already when this page opened. The first time ever, that is everything.
  const [had] = useState(() => {
    const seen = lastSeen(NEWEST);
    return seen === undefined ? months.length : months.filter((m) => monthNumber(m) <= seen).length;
  });
  const [out, setOut] = useState(had);
  useEffect(() => {
    if (!shown || !months.length) return;
    const newest = Math.max(lastSeen(NEWEST) ?? 0, monthNumber(months[months.length - 1]));
    const t = setTimeout(() => {
      setOut(months.length);
      setSeen(NEWEST, newest);
    }, WAIT_MS);
    return () => clearTimeout(t);
  }, [shown, months]);

  if (!months.length) return <Empty title="Nothing printed yet" body="Each month prints here once it is closed." />;
  return (
    // For a book, the strip that hangs there drops away and the whole year is printed again.
    <Animated.View key={making?.run ?? 0} exiting={FadeOutDown.duration(220).easing(EASE_OUT)}>
      <Strip months={months} from={making ? 0 : had} out={making ? making.out : out} />
    </Animated.View>
  );
}

function Turn({
  name,
  label,
  off,
  onPress,
}: {
  name: 'chevron.left' | 'chevron.right';
  label: string;
  off: boolean;
  onPress: () => void;
}) {
  return (
    <Press onPress={onPress} disabled={off} style={styles.turn} accessibilityLabel={label}>
      <Icon name={name} size={17} color={colors.accent} weight="semibold" />
    </Press>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  turner: { flexDirection: 'row', alignItems: 'center' },
  turn: { width: TARGET, height: TARGET, alignItems: 'center', justifyContent: 'center' },
  buttons: { gap: space.s },
  page: { paddingHorizontal: GUTTER, minHeight: 260 },
});
