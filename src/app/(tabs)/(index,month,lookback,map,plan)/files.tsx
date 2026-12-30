import * as DocumentPicker from 'expo-document-picker';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { restoreZip } from '@/export/run';
import { Button } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Screen, Section } from '@/ui/layout';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

export default function FilesScreen() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const restore = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/zip', 'public.zip-archive'],
      copyToCacheDirectory: true,
    });
    if (res.canceled) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await restoreZip(res.assets[0].uri);
      haptic.success();
      setMessage(
        `${r.added} ${r.added === 1 ? 'file' : 'files'} restored.${r.skipped ? ` ${r.skipped} already here were left as they are.` : ''}`,
      );
    } catch (e) {
      setMessage(`The ZIP could not be read. ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Restore', headerLargeTitleEnabled: true }} />
      <Section>
        <View style={styles.gap}>
          <T variant="subhead" tone="ink2">
            Bring back a journal from a ZIP made with Export, for example from Google Drive or a USB drive. Files
            already here are never overwritten.
          </T>
          <Button
            title="Restore from a ZIP"
            kind="secondary"
            icon="arrow.down.doc"
            onPress={() => void restore()}
            disabled={busy}
          />
        </View>
      </Section>

      {busy ? <ActivityIndicator color={colors.accent} /> : null}
      {message ? (
        <T variant="subhead" tone="ink2">
          {message}
        </T>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.m },
});
