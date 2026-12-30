/** No background work in the embedded build: iOS accepts background tasks only while an app launches, and Life-Tracker loads later. */
export enum BackgroundTaskStatus {
  Restricted = 1,
  Available = 2,
}
export enum BackgroundTaskResult {
  Success = 1,
  Failed = 2,
}
export const getStatusAsync = async () => BackgroundTaskStatus.Restricted;
export const registerTaskAsync = async (_name: string, _options?: unknown): Promise<void> => {};
export const unregisterTaskAsync = async (_name: string): Promise<void> => {};
