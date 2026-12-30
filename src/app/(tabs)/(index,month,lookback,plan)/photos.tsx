import * as Clipboard from 'expo-clipboard';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, StyleSheet, View } from 'react-native';

import { connectPhotos, disconnectPhotos, sendAgain, usePhotos } from '@/photos/service';
import { Button } from '@/ui/controls';
import { Explainer, Row, Screen, Section } from '@/ui/layout';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

const STEPS = [
  'In Photo Bridge on this iPhone, add a phone. Name it Life Tracker and choose yourself.',
  'Make the invitation, tap Send, then Copy.',
  'Come back here and tap Use the invitation.',
];

const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;

/** Where the originals of all photos, videos and recordings go. Connected once; after that nothing needs doing. */
export default function PhotosScreen() {
  const { connected, waiting, late, problems } = usePhotos();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await connectPhotos(await Clipboard.getStringAsync());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const disconnect = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: 'Disconnect Google Photos?',
        message: 'New photos, videos and recordings then stay only on this iPhone.',
        options: ['Disconnect', 'Cancel'],
        destructiveButtonIndex: 0,
        cancelButtonIndex: 1,
      },
      (i) => i === 0 && void disconnectPhotos(),
    );

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Google Photos', headerLargeTitleEnabled: true }} />
      <Explainer>
        Every photo, video and recording goes in full quality to the album “Life Tracker” in your Google Photos, through
        your Pixel. Once it is there, only a small picture stays on this iPhone. A tap on it opens the original.
      </Explainer>
      {connected ? (
        <>
          <Section>
            <View style={styles.gap}>
              <View style={styles.status}>
                <View style={[styles.dot, { backgroundColor: late ? colors.ink3 : colors.accent }]} />
                <T variant="headline" style={styles.flex}>
                  {waiting ? `${files(waiting)} on the way` : 'Everything is there'}
                </T>
              </View>
              {waiting ? (
                <T variant="subhead" tone="ink2">
                  {late
                    ? `${files(late)} waited for more than a week. Check that the Pixel is on and Photo Bridge is running.`
                    : 'They go on Wi-Fi, also while the app is closed. Until Google Photos has them, they stay here.'}
                </T>
              ) : null}
              {problems.slice(0, 5).map((p) => (
                <T key={p.name} variant="footnote" tone="ink2">
                  {`${p.name}: ${p.problem}`}
                </T>
              ))}
              {problems.length ? (
                <Button title="Try again" kind="secondary" compact onPress={() => void sendAgain()} />
              ) : null}
            </View>
          </Section>
          <Section flush>
            <Row title="Disconnect" onPress={disconnect} chevron={false} />
          </Section>
        </>
      ) : (
        <>
          <Section>
            <View style={styles.gap}>
              {STEPS.map((s, i) => (
                <View key={s} style={styles.step}>
                  <T variant="headline" tone="accent" style={styles.number}>
                    {i + 1}
                  </T>
                  <T variant="body" style={styles.flex}>
                    {s}
                  </T>
                </View>
              ))}
            </View>
          </Section>
          <Button title={busy ? 'Connecting' : 'Use the invitation'} onPress={() => void connect()} disabled={busy} />
        </>
      )}
      {error ? <T variant="body">{error}</T> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.m },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  dot: { width: 10, height: 10, borderRadius: 5 },
  step: { flexDirection: 'row', gap: space.m },
  number: { width: 16, fontVariant: ['tabular-nums'] },
});
