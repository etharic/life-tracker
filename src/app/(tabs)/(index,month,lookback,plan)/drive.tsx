import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, StyleSheet, View } from 'react-native';

import { connectDrive, disconnectDrive, syncNow, useSync } from '@/sync/scheduler';
import { Button } from '@/ui/controls';
import { Icon } from '@/ui/icon';
import { Explainer, Row, Rows, Screen, Section, SectionLabel } from '@/ui/layout';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

/** What connecting does, said once before the sign-in, as Google asks apps to explain access. */
const WHAT = [
  { icon: 'folder', text: 'A Life-Tracker folder is made in your Drive, with Journal and Backups inside.' },
  {
    icon: 'arrow.triangle.2.circlepath',
    text: 'Journal is kept in step: when you open the app, after every save, and now and then in the background.',
  },
  {
    icon: 'clock.arrow.circlepath',
    text: 'Every week a snapshot of your writing goes to Backups. The last 8 are kept, and one a month for a year.',
  },
  { icon: 'lock', text: 'Life-Tracker can only see the files it makes. Nothing else in your Drive.' },
] as const;

/**
 * Google Drive: one sign-in, then everything is automatic (the folders, syncing, weekly
 * snapshots), as Day One and other journals back up. Disconnecting deletes nothing.
 */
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
        message:
          'Nothing is deleted: your files stay on this iPhone and in Drive. Syncing stops until you connect again.',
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
        Your journal lives on this iPhone. Sign in once and Google Drive keeps a copy, with weekly snapshots, in a
        Life-Tracker folder.
      </Explainer>

      {sync.connected ? (
        <>
          <Section>
            <View style={styles.gap}>
              <View style={styles.status}>
                <View style={[styles.dot, { backgroundColor: sync.error ? colors.ink3 : colors.accent }]} />
                <T variant="headline" style={styles.flex}>
                  {sync.syncing ? 'Syncing' : sync.error ? 'Waiting to sync' : 'Up to date'}
                </T>
                {sync.syncing ? <ActivityIndicator color={colors.accent} /> : null}
              </View>
              {sync.account ? (
                <T variant="subhead" tone="ink2">
                  {sync.account}
                </T>
              ) : null}
              <T variant="subhead" tone="ink2">
                {sync.lastSync
                  ? `Last synced ${sync.lastSyncLabel}.${sync.lastSnapshot ? ` Last weekly snapshot ${sync.lastSnapshotLabel}.` : ''}`
                  : 'Not synced yet.'}
              </T>
              {sync.error ? (
                <T variant="subhead" tone="ink2">
                  {sync.error}
                </T>
              ) : null}
              <Button
                title="Sync now"
                kind="secondary"
                compact
                onPress={() => void syncNow()}
                disabled={sync.syncing}
              />
            </View>
          </Section>
          {sync.conflicts ? (
            <>
              <SectionLabel>Changed on two devices</SectionLabel>
              <Section flush>
                <Rows>
                  {sync.conflictPaths.map((p) => (
                    <Row
                      key={p}
                      title={p.split('/').pop() ?? p}
                      detail="Both versions are kept. Choose one."
                      onPress={() => router.push(`/conflict/${encodeURIComponent(p)}`)}
                    />
                  ))}
                </Rows>
              </Section>
            </>
          ) : null}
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
