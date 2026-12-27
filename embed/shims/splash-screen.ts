import { requireNativeModule } from 'expo';

/**
 * The start screen of the embedded build. The real module shows the carrying app's launch storyboard and is set up while
 * an app launches, so LifeTrackerEntry (embed/Entry.swift) shows Life-Tracker's own; it goes at the same moment.
 */
const host = requireNativeModule<{ ready(): void }>('LifeTrackerHost');
export const preventAutoHideAsync = async (): Promise<boolean> => true;
export const hideAsync = async (): Promise<void> => host.ready();
