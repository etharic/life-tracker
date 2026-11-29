import { Stack } from 'expo-router';
import { Boxed } from '@/ui/boxed';

import { HighlightsList } from '@/features/past/lists';

function ScreenPage() {
  return (
    <>
      <Stack.Screen options={{ title: 'Weekly highlights', headerLargeTitleEnabled: true }} />
      <HighlightsList />
    </>
  );
}

/** This page keeps the boxed design it had (see ui/boxed). */
export default function Screen() {
  return (
    <Boxed.Provider value>
      <ScreenPage />
    </Boxed.Provider>
  );
}
