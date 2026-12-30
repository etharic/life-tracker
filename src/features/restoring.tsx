import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { disconnectDrive, syncNow, useSyncState } from '@/sync/scheduler';
import { Button, TextAction } from '@/ui/controls';
import { enterSoft, exitSoft } from '@/ui/motion';
import { Bar } from '@/ui/bar';
import { T } from '@/ui/text';
import { colors, GUTTER, space } from '@/ui/theme';

/**
 * A new iPhone is filled from the copy in Drive. Nothing can be written before it is done, so that nothing written
 * now can stand in the way of what is still coming.
 */
export function Restoring() {
  const r = useSyncState((s) => s.restoring);
  const syncing = useSyncState((s) => s.syncing);
  if (!r) return null;
  const waits = r.stopped && !syncing;
  return (
    <Animated.View entering={enterSoft} exiting={exitSoft} style={styles.page} accessibilityViewIsModal>
      <T variant="title" center>
        Bringing your journal back
      </T>
      <T variant="body" tone="ink2" center>
        {waits ? 'It stopped half way. What has arrived is kept.' : 'From the copy in Google Drive. This happens once.'}
      </T>
      <View style={styles.bar}>
        <Bar share={r.all ? r.done / r.all : 0} />
      </View>
      <T variant="footnote" tone="ink2" center style={styles.count}>
        {r.all ? `${r.done} of ${r.all}` : ' '}
      </T>
      {waits ? (
        <>
          <Button title="Go on" onPress={() => void syncNow()} />
          <TextAction title="Disconnect Drive" onPress={() => void disconnectDrive()} />
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    gap: space.m,
    paddingHorizontal: GUTTER * 2,
    backgroundColor: colors.bg,
  },
  bar: { marginTop: space.l },
  count: { fontVariant: ['tabular-nums'] },
});
