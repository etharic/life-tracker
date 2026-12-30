import { Stack } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, StyleSheet, View } from 'react-native';

import { backupLine } from '@/domain/prompts';
import { confirmBackup, exportZip } from '@/export/run';
import { useToday } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { logError } from '@/storage/error-log';
import { Boxed } from '@/ui/boxed';
import { Button } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Explainer, Screen, Section } from '@/ui/layout';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

/** The share sheet cannot tell a saved copy from a cancelled one, so the owner is asked. */
function askSaved(): Promise<boolean> {
  return new Promise((resolve) => {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Saved it somewhere off this phone?', options: ['Yes, it’s saved', 'Not yet'], cancelButtonIndex: 1 },
      (i) => resolve(i === 0),
    );
  });
}

function ExportPage() {
  const settings = useJournal((s) => s.settings);
  const today = useToday();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);

  const save = async () => {
    setBusy(true);
    setFailed(false);
    setProgress(0);
    try {
      await exportZip(setProgress);
      if (await askSaved()) {
        confirmBackup();
        haptic.success();
      }
    } catch (e) {
      logError(e, 'background');
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Export', headerLargeTitleEnabled: true }} />
      <Explainer>
        One ZIP with everything you wrote, all your data, the small pictures and your documents. It opens in any
        browser, without this app. The photos, videos and recordings themselves are in Google Photos.
      </Explainer>
      <T variant="headline">{backupLine(settings, today)}</T>
      <Section>
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.accent} />
            <T variant="subhead" tone="ink2">{`Packing the journal${progress ? `, ${Math.round(progress)}%` : ''}`}</T>
          </View>
        ) : (
          <Button
            title={failed ? 'Try again' : 'Save the ZIP'}
            icon="square.and.arrow.up"
            onPress={() => void save()}
          />
        )}
      </Section>
      {failed ? <T variant="body">The ZIP was not finished.</T> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  busy: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 54 },
});

/** This page keeps the boxed design it had (see ui/boxed). */
export default function BackupScreen() {
  return (
    <Boxed.Provider value>
      <ExportPage />
    </Boxed.Provider>
  );
}
