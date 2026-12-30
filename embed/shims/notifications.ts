/**
 * Stands in for expo-notifications in the embedded build only (embed/metro.config.js), with the same calls
 * src/reminders/scheduler.ts makes. The app that carries Life-Tracker does the scheduling: see LifeTrackerHostModule.swift.
 */
import { requireNativeModule, type EventSubscription } from 'expo-modules-core';

interface Host {
  permission(): Promise<string>;
  askPermission(): Promise<string>;
  setReminders(json: string): void;
  hasTap(): boolean;
  clearTap(): void;
  addListener(event: 'onTap', listener: () => void): EventSubscription;
}
const host = requireNativeModule<Host>('LifeTrackerHost');

export interface NotificationPermissionsStatus {
  granted: boolean;
  canAskAgain: boolean;
}
const status = (p: string): NotificationPermissionsStatus => ({ granted: p === 'granted', canAskAgain: p !== 'denied' });

export const SchedulableTriggerInputTypes = { DATE: 'date' } as const;

interface Request {
  content: { title: string; body: string };
  trigger: { type: 'date'; date: Date };
}
let plan: { at: number; title: string; body: string }[] = [];

/** How a reminder shows while the app is open is the carrying app's to answer (it knows which side is in front). */
export function setNotificationHandler(_handler: unknown): void {}

export const getPermissionsAsync = async () => status(await host.permission());
export const requestPermissionsAsync = async (_options?: unknown) => status(await host.askPermission());

export async function cancelAllScheduledNotificationsAsync(): Promise<void> {
  plan = [];
  host.setReminders('[]');
}

export async function scheduleNotificationAsync({ content, trigger }: Request): Promise<void> {
  plan.push({ at: trigger.date.getTime(), title: content.title, body: content.body });
  host.setReminders(JSON.stringify(plan));
}

export const getLastNotificationResponse = (): object | null => (host.hasTap() ? {} : null);
export const clearLastNotificationResponse = (): void => host.clearTap();
export const addNotificationResponseReceivedListener = (listener: () => void) => host.addListener('onTap', listener);
