import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { journalStore } from '../state/journal';
import { isConnected } from './auth';
import { runSync } from './drive';

const TASK = 'life-tracker-drive-sync';

/**
 * While the app is closed, iOS wakes it now and then (about every few hours, on its own schedule,
 * more often on Wi-Fi and power) to send what is new to Drive and fetch changes, as Photos and
 * mail apps do. Only files move here; the app shows what came in the next time it opens.
 */
TaskManager.defineTask(TASK, async () => {
  try {
    if (await isConnected()) await runSync(journalStore());
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Asks iOS for background syncs (at most every 4 hours); harmless when already asked. */
export async function scheduleBackgroundSync(): Promise<void> {
  try {
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (!(await TaskManager.isTaskRegisteredAsync(TASK)))
      await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: 4 * 60 });
  } catch {
    // Background refresh turned off in Settings: syncing still happens whenever the app is used.
  }
}

export async function stopBackgroundSync(): Promise<void> {
  try {
    if (await TaskManager.isTaskRegisteredAsync(TASK)) await BackgroundTask.unregisterTaskAsync(TASK);
  } catch {
    // Nothing to stop.
  }
}
