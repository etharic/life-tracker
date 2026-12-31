import { AppState } from 'react-native';
import { create } from 'zustand';

import { FileStore } from '../storage/file-store';
import { beforeEveryWrite, flushWrites, settleNow, summaries, useJournal } from '../state/journal';
import { sideDamaged } from '../state/side';
import { googleDrive } from './api';
import { AuthLostError, builtInClientId, connectedAccount, isConnected, signIn, signOut } from './auth';
import { scheduleBackgroundSync, stopBackgroundSync } from './background';
import { Copy } from './copy';

/** When the copy in Google Drive is brought up to date, and what the app says about it (sync/copy.ts does the work). */
interface SyncState {
  connected: boolean;
  account: string | null;
  syncing: boolean;
  /** The last time everything had arrived. */
  lastSync: number | null;
  /** Something has waited for a week and has not arrived: only then does Today speak of it. */
  late: boolean;
  error: string | null;
  /** This phone is being filled from the copy: how far, of how many files. Nothing can be written meanwhile. */
  restoring: { done: number; all: number; stopped: boolean } | null;
  /** This build carries the app's Google client: connecting is one sign-in. */
  available: boolean;
}

export const useSyncState = create<SyncState>()(() => ({
  connected: false,
  account: null,
  syncing: false,
  lastSync: null,
  late: false,
  error: null,
  restoring: null,
  available: !!builtInClientId(),
}));

/** Its own way to the files: what the copy writes itself is no change to send. */
const files = new FileStore();
const copy = new Copy(files, googleDrive(files), {
  today: () => useJournal.getState().today,
  through: () => summaries().all.through,
  months: () => Object.keys(summaries().all.counts),
});
// Noted before each file changes, whether Drive is connected or not. A note that fails never stops the writing.
export const noteChange = (path: string) => copy.touch(path).then(waitForMore, () => undefined);
beforeEveryWrite(noteChange);

function relative(ms: number | null): string {
  if (!ms) return '';
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function useSync() {
  const s = useSyncState();
  return { ...s, lastSyncLabel: relative(s.lastSync) };
}

const isLate = (failing: number | null) => failing != null && Date.now() - failing >= 7 * 24 * 3_600_000;

let running: Promise<void> | null = null;

/** Sends what waits. Does nothing, not even a request, when nothing does. */
export function syncNow(): Promise<void> {
  if (!useSyncState.getState().connected || useJournal.getState().status !== 'ready') return Promise.resolve();
  running ??= work().finally(() => (running = null));
  return running;
}

async function work(): Promise<void> {
  const state = await copy.open();
  const set = useSyncState.setState;
  set({ syncing: true });
  try {
    await flushWrites();
    const r = await copy.run([...useJournal.getState().unreadable, ...sideDamaged()], (done, all) =>
      set({ restoring: { done, all, stopped: false } }),
    );
    if (r.brought) {
      await useJournal.getState().reload();
      await settleNow();
    }
    // What came while it was sending, or was entered while a file was damaged and has just joined it.
    if (await copy.waiting()) await copy.run();
    set({ error: null, restoring: null, lastSync: state.done, late: false });
  } catch (e) {
    const msg = String(e instanceof Error ? e.message : e);
    const offline = /network|offline|internet|timed out|connection/i.test(msg);
    if (e instanceof AuthLostError) set({ connected: false });
    set({
      late: isLate(state.failing),
      error: offline ? 'No internet. It catches up by itself.' : msg,
      restoring:
        state.phase === 'restoring'
          ? { ...(useSyncState.getState().restoring ?? { done: 0, all: 0 }), stopped: true }
          : null,
    });
  } finally {
    set({ syncing: false });
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** During long writing, every few minutes. Leaving a page or the app sends it at once. */
function waitForMore(): void {
  timer ??= setTimeout(() => {
    timer = undefined;
    void syncNow();
  }, 4 * 60_000);
}

/** A page was left: what was changed on it goes now, once its last words are in their file. */
export function pageLeft(): void {
  setTimeout(() => {
    void flushWrites()
      .then(() => copy.waiting())
      .then((w) => (w ? syncNow() : undefined))
      .catch(() => undefined);
  }, 600);
}

/** Starts with the app: catches up with whatever was not sent. Returns a stop function. */
export function startSync(): () => void {
  void (async () => {
    const [connected, account, state] = await Promise.all([isConnected(), connectedAccount(), copy.open()]);
    useSyncState.setState({ connected, account, lastSync: state.done, late: isLate(state.failing) });
    if (!connected) return;
    void scheduleBackgroundSync();
    await syncNow();
  })();
  const sub = AppState.addEventListener('change', (s) => {
    if (s !== 'inactive') void syncNow();
  });
  return () => {
    sub.remove();
    clearTimeout(timer);
    timer = undefined;
  };
}

/** For the background task, where no page has opened the journal. */
export async function syncInBackground(): Promise<void> {
  if (!(await isConnected())) return;
  useSyncState.setState({ connected: true });
  if (useJournal.getState().status !== 'ready') await useJournal.getState().init();
  await syncNow();
}

/** One sign-in. A phone without a journal is filled from the copy first; any other starts its copy. */
export async function connectDrive(): Promise<void> {
  await signIn();
  useSyncState.setState({ connected: true, account: await connectedAccount(), error: null });
  void scheduleBackgroundSync();
  await syncNow();
}

export async function disconnectDrive(): Promise<void> {
  await stopBackgroundSync();
  await signOut();
  // What was sent stays known, so that connecting again goes on from there.
  useSyncState.setState({ connected: false, account: null, error: null, restoring: null });
}

/** The folder of the two-way sync before 1.47, once every photo, video and recording is in Google Photos. */
export async function retireOldFolder(): Promise<void> {
  if (useSyncState.getState().connected) await copy.retireOld();
}
