import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

const TASK = 'life-tracker-drive-sync';

/**
 * While the app is closed, iOS wakes it now and then (about every few hours, on its own schedule,
 * more often on Wi-Fi and power) to send what still waits. Inside another app this does nothing.
 */
TaskManager.defineTask(TASK, async () => {
  try {
    // Asked for only here: the scheduler starts this file.
    await (await import('./scheduler')).syncInBackground();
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
    // Background refresh turned off in Settings: the copy is still made whenever the app is used.
  }
}

export async function stopBackgroundSync(): Promise<void> {
  try {
    if (await TaskManager.isTaskRegisteredAsync(TASK)) await BackgroundTask.unregisterTaskAsync(TASK);
  } catch {
    // Nothing to stop.
  }
}
