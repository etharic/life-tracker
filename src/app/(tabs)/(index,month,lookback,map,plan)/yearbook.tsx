import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { exportBook, exportBookWithSound } from '@/export/run';
import { useJournal } from '@/state/journal';
import { logError } from '@/storage/error-log';
import { Row, Rows, Screen, Section, SectionLabel } from '@/ui/layout';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

/** The books of the years. */
export default function Yearbook() {
  const lines = useJournal((s) => s.lines);
  const [busy, setBusy] = useState<string | null>(null);
  const [bookError, setBookError] = useState<string | null>(null);
  const years = useMemo(() => [...new Set(Object.keys(lines).map((m) => m.slice(0, 4)))].sort().reverse(), [lines]);
  const book = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setBookError(null);
    try {
      await fn();
    } catch (e) {
      logError(e, 'background');
      setBookError(`${label} did not finish. Try again.`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Yearbook' }} />
      <SectionLabel>Yearly book</SectionLabel>
      <Section flush>
        {years.length ? (
          <Rows>
            {years.flatMap((y) => [
              <Row
                key={y}
                title={`The ${y} book`}
                detail={
                  busy === `The ${y} book`
                    ? 'Making the PDF'
                    : 'Day titles, months, feelings, writing and photos. Printable.'
                }
                trailing={busy === `The ${y} book` ? <ActivityIndicator color={colors.accent} /> : undefined}
                onPress={busy ? undefined : () => void book(`The ${y} book`, () => exportBook(y))}
              />,
              <Row
                key={`${y}-sound`}
                title={`The ${y} book with sound and video`}
                detail={
                  busy === `The ${y} book with sound`
                    ? 'Gathering the voice notes and videos'
                    : 'The same book as one page for any browser, playing every voice note and video.'
                }
                trailing={busy === `The ${y} book with sound` ? <ActivityIndicator color={colors.accent} /> : undefined}
                onPress={busy ? undefined : () => void book(`The ${y} book with sound`, () => exportBookWithSound(y))}
              />,
            ])}
          </Rows>
        ) : (
          <View style={styles.pad}>
            <T variant="subhead" tone="ink2">
              The first book appears once you have written a day.
            </T>
          </View>
        )}
      </Section>
      {bookError ? (
        <T variant="subhead" tone="ink2">
          {bookError}
        </T>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ pad: { padding: space.l } });
