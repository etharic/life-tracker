import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View, type ViewInstance } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import type { ISODate, MediaRef } from '@/domain/types';
import { googleLink } from '@/photos/names';
import { isHere, mediaUri, removeMedia, smallUri } from '@/state/media';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { enterPop, exitSoft, layoutMove } from '@/ui/motion';
import { PhotoView, type Place } from '@/ui/photo-view';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, radius, space } from '@/ui/theme';

import { Developing } from './polaroid';

function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The original is in Google Photos: opens it there. */
function openInGoogle(media: MediaRef) {
  if (media.photos) void Linking.openURL(googleLink(media.photos)).catch(() => undefined);
}
const IN_GOOGLE = 'Opens it in Google Photos';

let audioModeSet = false;

export function AudioChip(p: { date: ISODate; media: MediaRef; onRemove?: () => void }) {
  if (isHere(p.date, p.media)) return <AudioPlayer {...p} />;
  const length = clock(p.media.duration ?? 0);
  return (
    <Press
      onPress={() => openInGoogle(p.media)}
      onLongPress={p.onRemove}
      accessibilityLabel={`Recording, ${length}`}
      accessibilityHint={IN_GOOGLE}
      style={styles.audio}
    >
      <Icon name="play.fill" size={15} color={colors.accent} />
      <T variant="subhead" weight="600" tone="accent" style={styles.tabular} chrome>
        {length}
      </T>
    </Press>
  );
}

function AudioPlayer({ date, media, onRemove }: { date: ISODate; media: MediaRef; onRemove?: () => void }) {
  const player = useAudioPlayer(mediaUri(date, media));
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    if (!audioModeSet) {
      audioModeSet = true;
      void setAudioModeAsync({ playsInSilentMode: true });
    }
  }, []);
  const playing = status.playing;
  const toggle = () => {
    if (playing) player.pause();
    else {
      if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.1))
        void player.seekTo(0);
      player.play();
    }
  };
  const time = playing || status.currentTime > 0 ? status.currentTime : status.duration;
  return (
    <Press
      onPress={toggle}
      onLongPress={onRemove}
      accessibilityLabel={`${playing ? 'Pause' : 'Play'} recording, ${clock(status.duration)}`}
      style={styles.audio}
    >
      <Icon name={playing ? 'pause.fill' : 'play.fill'} size={15} color={colors.accent} />
      <T variant="subhead" weight="600" tone="accent" style={styles.tabular} chrome>
        {clock(time)}
      </T>
    </Press>
  );
}

export function PhotoThumb({
  date,
  media,
  size = 64,
  onRemove,
}: {
  date: ISODate;
  media: MediaRef;
  size?: number;
  onRemove?: () => void;
}) {
  const here = isHere(date, media);
  const small = smallUri(date, media) ?? undefined;
  const uri = here ? mediaUri(date, media) : null;
  const thumb = useRef<ViewInstance>(null);
  const [ratio, setRatio] = useState(4 / 3);
  // Where it grows from: measured as it is tapped, so it is right wherever the page has scrolled to.
  const [open, setOpen] = useState<Place | null>(null);
  const grow = () =>
    thumb.current?.measureInWindow((x, y, width, height) => {
      haptic.select();
      setOpen({ x, y, width, height });
    });
  return (
    <>
      <Press
        onPress={uri ? grow : () => openInGoogle(media)}
        onLongPress={onRemove}
        accessibilityLabel="Photo"
        accessibilityHint={uri ? (onRemove ? 'Shows it whole. Long press to remove' : 'Shows it whole') : IN_GOOGLE}
      >
        {/* Its place stays empty while the picture itself is on the screen. */}
        <View ref={thumb} collapsable={false} pointerEvents="box-none" style={open ? styles.away : undefined}>
          <Image
            source={{ uri: small }}
            style={[styles.photo, { width: size, height: size }]}
            contentFit="cover"
            recyclingKey={media.path}
            transition={120}
            onLoad={(e) => e.source.height > 0 && setRatio(e.source.width / e.source.height)}
          />
          <View style={[StyleSheet.absoluteFill, styles.over]}>
            <Developing path={media.path} uri={small} />
          </View>
        </View>
      </Press>
      {open && uri ? (
        <PhotoView
          from={open}
          round={radius.control}
          uri={uri}
          small={small}
          ratio={ratio}
          onClosed={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

/** A video: its own first frame with a play mark over it, as Photos shows one. Tapping plays it full screen. */
export function VideoTile({ date, media, onRemove }: { date: ISODate; media: MediaRef; onRemove?: () => void }) {
  const poster = smallUri(date, media);
  return (
    <Press
      onPress={() =>
        isHere(date, media)
          ? router.push({ pathname: '/video/[owner]', params: { owner: date, path: media.path } })
          : openInGoogle(media)
      }
      onLongPress={onRemove}
      accessibilityLabel="Play video"
      accessibilityHint={onRemove ? 'Long press to remove' : undefined}
      style={styles.video}
    >
      {poster ? (
        <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} />
      ) : null}
      <View style={styles.playMark}>
        <Icon name="play.fill" size={14} color="#FFFFFF" />
      </View>
    </Press>
  );
}

/** The extension in capitals, PDF or DOCX, as Files labels a document. */
const docType = (m: MediaRef) => (/\.([a-z0-9]+)$/i.exec(m.path)?.[1] ?? 'file').toUpperCase();

/** A document from Files: its type and its own name; tapping reads it in the app. */
export function DocumentTile({ date, media, onRemove }: { date: ISODate; media: MediaRef; onRemove?: () => void }) {
  const name = (media.name ?? media.path.replace(/^media\//, '')).replace(/\.[a-z0-9]{1,5}$/i, '');
  return (
    <Press
      onPress={() => router.push({ pathname: '/document/[owner]', params: { owner: date, path: media.path } })}
      onLongPress={onRemove}
      accessibilityLabel={`Document, ${name}`}
      accessibilityHint={onRemove ? 'Opens it. Long press to remove' : 'Opens it'}
      style={styles.doc}
    >
      <Icon name="doc.text.fill" size={20} color={colors.accent} />
      <View style={styles.docText}>
        <T variant="footnote" weight="600" numberOfLines={2}>
          {name}
        </T>
        <T variant="caption" tone="ink2">
          {docType(media)}
        </T>
      </View>
    </Press>
  );
}

const remove = (date: ISODate, m: MediaRef) => () => {
  haptic.commit();
  void removeMedia(date, m);
};

export function MediaStrip({ date, media, editable }: { date: ISODate; media: MediaRef[]; editable?: boolean }) {
  if (!media.length) return null;
  // A new photo or recording pops into place; removed ones fade. Nothing moves when a day opens.
  return (
    <LayoutAnimationConfig skipEntering>
      <View style={styles.strip}>
        {media.map((m) => (
          <Animated.View key={m.path} entering={enterPop} exiting={exitSoft} layout={layoutMove}>
            {m.kind === 'photo' ? (
              <PhotoThumb date={date} media={m} onRemove={editable ? remove(date, m) : undefined} />
            ) : m.kind === 'video' ? (
              <VideoTile date={date} media={m} onRemove={editable ? remove(date, m) : undefined} />
            ) : m.kind === 'document' ? (
              <DocumentTile date={date} media={m} onRemove={editable ? remove(date, m) : undefined} />
            ) : (
              <AudioChip date={date} media={m} onRemove={editable ? remove(date, m) : undefined} />
            )}
          </Animated.View>
        ))}
      </View>
    </LayoutAnimationConfig>
  );
}

const styles = StyleSheet.create({
  away: { opacity: 0 },
  over: { borderRadius: radius.control, overflow: 'hidden', pointerEvents: 'box-none' },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, alignItems: 'center' },
  photo: { borderRadius: radius.control, backgroundColor: colors.fill },
  audio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    height: 64,
    paddingHorizontal: space.l + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  tabular: { fontVariant: ['tabular-nums'] },
  doc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    height: 64,
    maxWidth: 200,
    paddingHorizontal: space.m,
    borderRadius: radius.control,
    backgroundColor: colors.accentSoft,
  },
  docText: { flexShrink: 1 },
  video: {
    width: 64,
    height: 64,
    borderRadius: radius.control,
    // Video is dark in both appearances, like a player: ink turned white at night.
    backgroundColor: '#1F1E1C',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  playMark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    paddingLeft: 2,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
