import { File, Paths } from 'expo-file-system';
import { router, Stack, usePathname, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, Settings, StatusBar, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { nextDayBoundary } from '@/domain/dates';
import { CrashScreen } from '@/features/crash-screen';
import { Restoring } from '@/features/restoring';
import { SaveErrorNotice } from '@/features/save-error';
import { installErrorHandlers, setErrorRoute } from '@/storage/error-log';
import { startReminders } from '@/reminders/scheduler';
import { startPhotos } from '@/photos/service';
import { pageLeft, startSync } from '@/sync/scheduler';
import { makeBook } from '@/export/run';
import { loadDrafts, startDrafts } from '@/state/drafts';
import { useJournal } from '@/state/journal';
import { finishRemovals } from '@/state/media';
import { startSide } from '@/state/side';
import { Empty } from '@/ui/layout';
import { colors } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();
installErrorHandlers();

/** A screen that fails to draw shows this instead of closing the app (Expo Router's boundary). */
export const ErrorBoundary = CrashScreen;

const modal = { presentation: 'modal', headerShown: false, contentStyle: { backgroundColor: colors.bg } } as const;

export default function RootLayout() {
  const status = useJournal((s) => s.status);
  const error = useJournal((s) => s.error);
  const dayStartHour = useJournal((s) => s.settings.dayStartHour);
  const pathname = usePathname();
  useEffect(() => {
    setErrorRoute(pathname);
    return pageLeft;
  }, [pathname]);

  useEffect(() => {
    const from = Date.now();
    void loadDrafts()
      .then(() => useJournal.getState().init())
      .then(() => noteOpening(Date.now() - from))
      .finally(() => void SplashScreen.hideAsync());
  }, []);

  useEffect(() => {
    if (status === 'ready') {
      void finishRemovals();
      const stop = [startSync(), startPhotos(), startSide()];
      return () => stop.forEach((f) => f());
    }
  }, [status]);

  useEffect(() => {
    if (status === 'ready') return startReminders();
  }, [status]);

  // Simulator screenshots open a screen with the launch argument `-LTRoute /month`
  // (deep links there ask "Open in Life-Tracker?" first). Unused on a phone.
  useEffect(() => {
    if (status !== 'ready') return;
    const route: unknown = Settings.get('LTRoute');
    if (typeof route === 'string' && route.startsWith('/')) {
      const t = setTimeout(() => router.navigate(route as Href), 500);
      return () => clearTimeout(t);
    }
  }, [status]);

  // The simulator check of the yearly book: `-LTBook 2026` saves both of that year's books to Documents.
  useEffect(() => {
    if (status !== 'ready') return;
    const raw: unknown = Settings.get('LTBook');
    const year = raw == null ? '' : String(raw);
    if (!/^\d{4}$/.test(year)) return;
    // Each step is written down, so a check that stops says where.
    const log = new File(Paths.document, 'book-check.txt');
    const note = (line: string) => {
      try {
        if (!log.exists) log.create();
        log.writeSync(`${line}\n`, { append: true });
      } catch {
        // The note is only for the check.
      }
    };
    note(`start ${year}`);
    (async () => {
      for (const edition of ['print', 'digital'] as const) {
        const book = await makeBook(year, edition, (_, doing) => note(doing));
        const out = new File(Paths.document, `book-check.${edition === 'print' ? 'pdf' : 'html'}`);
        if (out.exists) out.delete();
        await book.copy(out);
        note(`saved ${edition}`);
      }
    })().catch((e: unknown) => note(`failed: ${e instanceof Error ? e.message : String(e)}`));
  }, [status]);

  useEffect(startDrafts, []);

  // The journal date changes at the day boundary (04:00 by default), also while the app is open.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      const ms = nextDayBoundary(new Date(), dayStartHour).getTime() - Date.now();
      timer = setTimeout(
        () => {
          useJournal.getState().refreshToday();
          arm();
        },
        Math.min(ms + 1000, 2 ** 31 - 1),
      );
    };
    arm();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        useJournal.getState().refreshToday();
        arm();
      }
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [dayStartHour]);

  if (status === 'loading') return <View style={styles.fill} />;
  if (status === 'error') {
    return (
      <View style={[styles.fill, styles.center]}>
        <Empty title="The journal could not be opened" body={error ?? undefined} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.fill}>
      {/* iOS picks the clock's colour itself; worked out here, it could stay dark on dark after a slow start. */}
      <StatusBar barStyle="default" />
      <Stack screenOptions={{ contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="close-day/[date]" options={modal} />
        <Stack.Screen name="challenges" options={modal} />
        <Stack.Screen name="record/[date]" options={modal} />
        <Stack.Screen name="setup/[month]" options={{ ...modal, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="week-close/[week]" options={modal} />
        <Stack.Screen name="week-start/[week]" options={modal} />
        <Stack.Screen name="month-close/[month]" options={{ ...modal, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="year-close/[year]" options={modal} />
        <Stack.Screen name="year-review/[year]" options={{ ...modal, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="misogi/[year]" options={modal} />
        <Stack.Screen name="streak" options={{ ...modal, presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="closing" options={{ ...modal, presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="challenge/[kind]/[id]" options={modal} />
        <Stack.Screen name="document/[owner]" options={modal} />
        <Stack.Screen
          name="video/[owner]"
          options={{
            presentation: 'fullScreenModal',
            headerShown: false,
            contentStyle: { backgroundColor: '#000000' },
          }}
        />
      </Stack>
      <SaveErrorNotice />
      <Restoring />
    </GestureHandlerRootView>
  );
}

/** Simulator check only (`-LTTime 1`): how long reading the journal took, written beside it. */
function noteOpening(ms: number): void {
  if (Settings.get('LTTime') == null) return;
  const f = new File(Paths.document, 'open.json');
  if (!f.exists) f.create();
  f.write(`${f.textSync()}${ms}\n`);
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  center: { justifyContent: 'center' },
});
