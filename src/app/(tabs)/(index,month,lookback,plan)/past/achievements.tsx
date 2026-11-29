import { router, Stack } from 'expo-router';
import { Boxed } from '@/ui/boxed';

import { AchievementBanner } from '@/features/achievements';
import { ListScreen } from '@/features/past/lists';
import { useJournal } from '@/state/journal';
import { Press } from '@/ui/press';

function AchievementsPage() {
  const list = useJournal((s) => s.achievements);
  const sorted = [...list].sort((a, b) => (a.earned < b.earned ? 1 : -1));
  return (
    <>
      <Stack.Screen options={{ title: 'Achievements', headerLargeTitleEnabled: true }} />
      <ListScreen
        explainer="The same priority goal or skill for three months in a row, on more than 80% of the days. Never taken away."
        empty={sorted.length ? null : 'No achievements yet'}
      >
        {sorted.map((a) => (
          <Press key={`${a.kind}-${a.bankId}-${a.earned}`} onPress={() => router.push(`/past/item/${a.bankId}`)}>
            <AchievementBanner a={a} />
          </Press>
        ))}
      </ListScreen>
    </>
  );
}

/** This page keeps the boxed design it had (see ui/boxed). */
export default function Achievements() {
  return (
    <Boxed.Provider value>
      <AchievementsPage />
    </Boxed.Provider>
  );
}
