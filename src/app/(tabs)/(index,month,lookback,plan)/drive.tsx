import { Stack } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, StyleSheet, View } from 'react-native';

import { connectDrive, disconnectDrive, syncNow, useSync } from '@/sync/scheduler';
import { Button } from '@/ui/controls';
import { Icon } from '@/ui/icon';
import { Explainer, Row, Screen, Section } from '@/ui/layout';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

/** What connecting does, said once before the sign-in, as Google asks apps to explain access. */
const WHAT = [
  { icon: 'iphone', text: 'The journal itself stays on this iPhone. Nothing that happens in Drive can change it.' },
  {
    icon: 'arrow.up.doc',
    text: 'What you write is copied when you leave a page or the app. Without the internet it catches up later.',
  },
  {
    icon: 'clock.arrow.circlepath',
    text: 'When an older month changes, the version before is kept for a year.',
  },
  { icon: 'arrow.down.doc', text: 'On a new iPhone, signing in here brings the whole journal back.' },
  { icon: 'lock', text: 'Life Tracker sees only the files it makes. Nothing else in your Drive.' },
] as const;

/** Google Drive: one sign-in, then the copy is kept without a thought. Disconnecting deletes nothing. */
export default function DriveScreen() {
  const sync = useSync();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      await connectDrive();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/cancel/i.test(msg) ? null : msg);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: 'Disconnect Google Drive?',
        message: 'Nothing is deleted, here or in Drive. New entries are no longer copied until you connect again.',
        options: ['Disconnect', 'Cancel'],
        destructiveButtonIndex: 0,
        cancelButtonIndex: 1,
      },
      (i) => {
        if (i === 0) void disconnectDrive();
      },
    );

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Google Drive', headerLargeTitleEnabled: true }} />
      <Explainer>
        Everything you write, with small pictures of your photos and your documents, is copied to your own Google Drive.
        The photos, videos and recordings themselves are in Google Photos.
      </Explainer>

      {sync.connected ? (
        <>
          <Section>
            <View style={styles.gap}>
              <View style={styles.status}>
                <View style={[styles.dot, { backgroundColor: sync.error ? colors.ink3 : colors.accent }]} />
                <T variant="headline" style={styles.flex}>
                  {sync.syncing ? 'Copying' : sync.error ? 'Waiting' : 'Up to date'}
                </T>
                {sync.syncing ? <ActivityIndicator color={colors.accent} /> : null}
              </View>
              {sync.account ? (
                <T variant="subhead" tone="ink2">
                  {sync.account}
                </T>
              ) : null}
              <T variant="subhead" tone="ink2">
                {sync.lastSync ? `Everything had arrived ${sync.lastSyncLabel}.` : 'Nothing copied yet.'}
              </T>
              {sync.error ? (
                <T variant="subhead" tone="ink2">
                  {sync.error}
                </T>
              ) : null}
              <Button
                title="Copy now"
                kind="secondary"
                compact
                onPress={() => void syncNow()}
                disabled={sync.syncing}
              />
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
              {WHAT.map((w) => (
                <View key={w.icon} style={styles.what}>
                  <Icon name={w.icon} size={18} color={colors.accent} />
                  <T variant="subhead" style={styles.flex}>
                    {w.text}
                  </T>
                </View>
              ))}
            </View>
          </Section>
          {sync.available ? (
            <View style={styles.gap}>
              <Button
                title={busy ? 'Signing in' : 'Sign in with Google'}
                onPress={() => void connect()}
                disabled={busy}
              />
              {sync.error || error ? (
                <T variant="subhead" tone="ink2">
                  {error ?? sync.error}
                </T>
              ) : null}
            </View>
          ) : (
            <T variant="subhead" tone="ink2">
              This build of Life-Tracker has no Google sign-in. The next update brings it.
            </T>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.m },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  dot: { width: 10, height: 10, borderRadius: 5 },
  what: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m },
});
