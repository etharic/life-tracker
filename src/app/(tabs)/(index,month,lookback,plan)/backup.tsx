import { Stack } from 'expo-router';
import { ActionSheetIOS } from 'react-native';

import { backupLine } from '@/domain/prompts';
import { confirmBackup, exportZip } from '@/export/run';
import { useToday } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { logError } from '@/storage/error-log';
import { Boxed } from '@/ui/boxed';
import { Explainer, Screen, Section } from '@/ui/layout';
import { T } from '@/ui/text';
import { WorkButton, type Tell } from '@/ui/work-button';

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
  const save = async (tell: Tell) => {
    try {
      await exportZip((percent) => tell(percent / 100, `Packing the journal, ${Math.round(percent)}%`));
    } catch (e) {
      logError(e, 'background');
      throw e;
    }
    if (!(await askSaved())) return false;
    confirmBackup();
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
        <WorkButton
          title="Save the ZIP"
          icon="square.and.arrow.up"
          working="Packing the journal"
          failed="The ZIP was not finished."
          work={save}
        />
      </Section>
    </Screen>
  );
}

/** This page keeps the boxed design it had (see ui/boxed). */
export default function BackupScreen() {
  return (
    <Boxed.Provider value>
      <ExportPage />
    </Boxed.Provider>
  );
}
