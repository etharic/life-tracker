import { router, Stack } from 'expo-router';

import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';

import { achievementSentence } from '@/domain/achievements';
import { formatMonth } from '@/domain/dates';
import { lastSeen, setSeen } from '@/features/moments/seen-once';
import { StickerFace } from '@/features/moments/sticker';
import { ListScreen } from '@/features/past/lists';
import { useJournal } from '@/state/journal';
import { Boxed } from '@/ui/boxed';
import { haptic } from '@/ui/haptics';
import { CELEBRATE } from '@/ui/motion';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { space } from '@/ui/theme';

function AchievementsPage() {
  const list = useJournal((s) => s.achievements);
  const sorted = [...list].sort((a, b) => (a.earned < b.earned ? 1 : -1));
  // Those that came since the page was last open are pressed on now.
  const [fresh] = useState(() => Math.min(6, list.length - Math.min(list.length, lastSeen('stickers') ?? list.length)));
  useEffect(() => setSeen('stickers', list.length), [list.length]);
  return (
    <>
      <Stack.Screen options={{ title: 'Achievements', headerLargeTitleEnabled: true }} />
      <ListScreen
        explainer="The same priority goal or skill for three months in a row, on more than 80% of the days. Never taken away."
        empty={sorted.length ? null : 'No achievements yet'}
      >
        <View style={styles.page}>
          {sorted.map((a, i) => (
            <Press
              key={`${a.kind}-${a.bankId}-${a.earned}-${a.hours ?? ''}`}
              onPress={() => router.push(`/past/item/${a.bankId}`)}
              containerStyle={styles.cell}
              style={styles.sticker}
              accessibilityLabel={`${a.text}, ${achievementSentence(a)}`}
            >
              <Placed i={i} fresh={i < fresh}>
                <StickerFace a={a} size={104} />
              </Placed>
              <T variant="subhead" weight="600" center numberOfLines={2}>
                {a.text}
              </T>
              <T variant="footnote" tone="ink2" center>
                {achievementSentence(a)}
              </T>
              <T variant="footnote" tone="ink2" center>
                {formatMonth(a.earned.slice(0, 7))}
              </T>
            </Press>
          ))}
        </View>
      </ListScreen>
    </>
  );
}

/** Stuck on by hand: each a little askew. A new one comes down from above and is pressed on. */
function Placed({ i, fresh, children }: { i: number; fresh: boolean; children: ReactNode }) {
  const v = useSharedValue(fresh ? 0 : 1);
  useEffect(() => {
    if (!fresh) return;
    v.set(withDelay(450 + i * 180, withSpring(1, CELEBRATE)));
    const t = setTimeout(haptic.commit, 700 + i * 180);
    return () => clearTimeout(t);
  }, [fresh, i, v]);
  const tilt = ((i * 53) % 13) - 6;
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, v.get() * 2),
    transform: [{ scale: 1.5 - 0.5 * v.get() }, { rotate: `${tilt + 14 * (1 - v.get())}deg` }],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  page: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.xxl },
  cell: { width: '50%' },
  sticker: { alignItems: 'center', gap: 3, paddingHorizontal: space.s },
});

/** This page keeps the boxed design it had (see ui/boxed). */
export default function Achievements() {
  return (
    <Boxed.Provider value>
      <AchievementsPage />
    </Boxed.Provider>
  );
}
