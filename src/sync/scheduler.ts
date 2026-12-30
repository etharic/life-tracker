import { AppState } from 'react-native';
import { create } from 'zustand';

import { flushWrites, journalStore, onLocalWrite, useJournal } from '../state/journal';
import { AuthLostError, builtInClientId, connectedAccount, isConnected, signIn, signOut, storedClientId } from './auth';
import { buildZip } from '../export/run';
import { scheduleBackgroundSync, stopBackgroundSync } from './background';
import {
  listConflicts,
  readManifest,
  resetManifest,
  resolveConflict,
  runSync,
  snapshotDue,
  uploadSnapshot,
} from './drive';

interface SyncState {
  connected: boolean;
  account: string | null;
  clientId: string | null;
  syncing: boolean;
  lastSync: number | null;
  error: string | null;
  conflicts: string[];
  lastSnapshot: number | null;
  /** This build carries the app's Google client: connecting is one sign-in. */
  available: boolean;
}

export const useSyncState = create<SyncState>()(() => ({
  connected: false,
  account: null,
  clientId: null,
  syncing: false,
  lastSync: null,
  error: null,
  conflicts: [],
  lastSnapshot: null,
  available: !!builtInClientId(),
}));

function relative(ms: number | null): string {
  if (!ms) return '';
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function useSync() {
  const s = useSyncState();
  return {
    ...s,
    conflicts: s.conflicts.length,
    conflictPaths: s.conflicts,
    lastSyncLabel: relative(s.lastSync),
    lastSnapshotLabel: relative(s.lastSnapshot),
  };
}

let running: Promise<void> | null = null;
let again = false;

/** Sync now; if a sync is running, run once more after it. */
export async function syncNow(): Promise<void> {
  if (!useSyncState.getState().connected) return;
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    useSyncState.setState({ syncing: true });
    try {
      do {
        again = false;
        await flushWrites();
        const r = await runSync(journalStore(), useJournal.getState().unreadable);
        if (r.downloaded + r.repaired > 0) await useJournal.getState().reload();
        // What was entered meanwhile has just been added to the repaired files: send them as well.
        if (r.repaired) again = true;
        useSyncState.setState({ lastSync: Date.now(), error: null, conflicts: [...new Set(r.conflicts)].sort() });
      } while (again);
      // Once a week, a snapshot of the writing goes to Backups/ (photos and videos are already in Journal/).
      if (await snapshotDue()) await snapshot();
    } catch (e) {
      if (e instanceof AuthLostError) {
        useSyncState.setState({ connected: false, error: e.message });
      } else {
        const msg = String(e instanceof Error ? e.message : e);
        useSyncState.setState({
          error: /network|offline|internet|timed out/i.test(msg)
            ? 'Offline. Changes stay on this iPhone and sync when you are online.'
            : msg,
        });
      }
    } finally {
      useSyncState.setState({ syncing: false });
      running = null;
    }
  })();
  return running;
}

async function snapshot(): Promise<void> {
  const day = useJournal.getState().today;
  const name = `Life-Tracker ${day}.zip`;
  const zip = await buildZip('text', undefined, { skipArchive: true, name });
  try {
    await uploadSnapshot(zip, name, day);
    useSyncState.setState({ lastSnapshot: Date.now() });
  } finally {
    if (zip.exists) zip.delete();
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
function soon(ms = 4000) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
}

/** Sync on open, on return to the app, and shortly after every save. Returns a stop function. */
export function startSync(): () => void {
  void (async () => {
    const [connected, account, clientId, manifest, conflicts] = await Promise.all([
      isConnected(),
      connectedAccount(),
      storedClientId(),
      readManifest(),
      listConflicts(),
    ]);
    useSyncState.setState({
      connected,
      account,
      clientId,
      lastSync: manifest.lastSync,
      lastSnapshot: manifest.lastSnapshot ?? null,
      conflicts,
    });
    if (connected) {
      void scheduleBackgroundSync();
      void syncNow();
    }
  })();
  const stopWrites = onLocalWrite(() => soon());
  let lastActive = 0;
  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active' && Date.now() - lastActive > 30_000) {
      lastActive = Date.now();
      void syncNow();
    }
    // Leaving the app: push what is pending right away.
    if (s === 'background') void syncNow();
  });
  return () => {
    stopWrites();
    sub.remove();
    clearTimeout(timer);
  };
}

/** One sign-in: the folders are made and the first sync and snapshot run straight away. */
export async function connectDrive(): Promise<void> {
  await signIn();
  useSyncState.setState({
    connected: true,
    clientId: await storedClientId(),
    account: await connectedAccount(),
    error: null,
  });
  void scheduleBackgroundSync();
  await syncNow();
}

export async function disconnectDrive(): Promise<void> {
  await stopBackgroundSync();
  await signOut();
  await resetManifest();
  useSyncState.setState({
    connected: false,
    account: null,
    lastSync: null,
    lastSnapshot: null,
    conflicts: [],
    error: null,
  });
}

export async function resolve(path: string, keep: 'local' | 'remote'): Promise<void> {
  await resolveConflict(journalStore(), path, keep);
  if (keep === 'remote') await useJournal.getState().reload();
  useSyncState.setState({ conflicts: await listConflicts() });
  void syncNow();
}
