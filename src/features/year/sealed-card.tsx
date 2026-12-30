import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActionSheetIOS, StyleSheet, View } from 'react-native';

import { daysBetween, formatFull } from '@/domain/dates';
import { isSealed } from '@/domain/misogi';
import type { ISODate, SealedNote } from '@/domain/types';
import { Safe } from '@/features/moments/safe';
import { lastSeen, setSeen } from '@/features/moments/seen-once';
import { removeSealedNote } from '@/state/media';
import { sealedNoteUri } from '@/state/recordings';
import { TextAction } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * The voice note sealed at a year's review (`year`). Its own card, in the ember wash:
 *   locked     a lock, when it was made and when it opens; only its length is read
 *   editable   during the edit window after the sitting: play back, record again or remove
 *   open       from its date: tap to play, never on its own
 *   missing    the file is gone: said plainly, nothing breaks
 */
export function SealedCard({
  year,
  note,
  today,
  editable,
}: {
  year: string;
  note: SealedNote;
  today: ISODate;
  editable?: boolean;
}) {
  const uri = sealedNoteUri(year, note.path);
  const locked = isSealed(note, today) && !editable;
  const [opened, setOpened] = useState(() => lastSeen(`safe:${year}`) === 1);
  // Just recorded: the door shuts on it, once for each recording.
  const [shuts] = useState(() => !!editable && lastSeen(`shut:${note.path}`) !== 1);
  useEffect(() => {
    if (editable) setSeen(`shut:${note.path}`, 1);
  }, [editable, note.path]);
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  }, []);
  useEffect(
    () => () => {
      try {
        player.pause();
      } catch {
        // Already released with the screen.
      }
    },
    [player],
  );

  const made = `A note from 25 December ${year}`;
  const opens = formatFull(note.sealedUntil);

  if (!uri) {
    return (
      <View style={styles.card} accessible accessibilityLabel={`Voice note missing. ${made}.`}>
        <Icon name="waveform.slash" size={20} color={colors.ink2} />
        <View style={styles.flex}>
          <T variant="journalTitle">Voice note missing</T>
          <T variant="footnote" tone="ink2">
            {`${made}. Its file is no longer in the Journal folder.`}
          </T>
        </View>
      </View>
    );
  }

  if (locked) {
    const left = Math.max(0, daysBetween(today, note.sealedUntil));
    return (
      <View style={styles.safe}>
        <Safe
          days={left}
          canOpen={false}
          onLocked={() => {
            haptic.select();
            ActionSheetIOS.showActionSheetWithOptions(
              { title: 'Sealed', message: `This note opens on ${opens}.`, options: ['OK'], cancelButtonIndex: 0 },
              () => undefined,
            );
          }}
        />
        <T variant="footnote" tone="ink2" center>
          {`${made}. ${status.duration > 0 ? `${clock(status.duration)}, opens` : 'Opens'} ${opens}`}
        </T>
      </View>
    );
  }
  // Its day has come: the door is opened once by hand. After that it is an ordinary recording.
  if (!editable && !opened) {
    return (
      <Safe
        days={0}
        canOpen
        onOpen={() => {
          setSeen(`safe:${year}`, 1);
          setOpened(true);
        }}
      />
    );
  }

  const playing = status.playing;
  const toggle = () => {
    if (playing) player.pause();
    else {
      if (status.duration > 0 && status.currentTime >= status.duration - 0.1) void player.seekTo(0);
      player.play();
    }
  };
  const time = playing || status.currentTime > 0 ? status.currentTime : status.duration;

  return (
    <View style={styles.cardCol}>
      {editable ? (
        <Safe days={Math.max(0, daysBetween(today, note.sealedUntil))} canOpen={false} shuts={shuts} />
      ) : null}
      <View style={styles.rowTop}>
        <Press
          onPress={toggle}
          accessibilityLabel={`${playing ? 'Pause' : 'Play'} the note from 25 December ${year}, ${clock(status.duration)}`}
          style={styles.play}
        >
          <Icon name={playing ? 'pause.fill' : 'play.fill'} size={22} color={colors.onAccent} />
        </Press>
        <View style={styles.flex}>
          <T variant="journalTitle">{editable ? 'Your sealed note' : `From you, 25 December ${year}`}</T>
          <T variant="footnote" tone="ink2" style={styles.tabular}>
            {editable ? `${clock(time)}, sealed until ${opens}` : clock(time)}
          </T>
        </View>
      </View>
      {editable ? (
        <View style={styles.actions}>
          <TextAction
            title="Record again"
            onPress={() => {
              player.pause();
              router.push(`/record/sealed-${year}`);
            }}
          />
          <TextAction
            title="Remove"
            tone="ink2"
            onPress={() => {
              haptic.commit();
              player.pause();
              void removeSealedNote(year);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  safe: { gap: space.s },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.s,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    paddingLeft: space.m,
  },
  cardCol: {
    gap: space.m,
    paddingVertical: space.s,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    paddingLeft: space.m,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  play: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  actions: { flexDirection: 'row', gap: space.xl },
  tabular: { fontVariant: ['tabular-nums'] },
});
