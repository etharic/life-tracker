import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, StyleSheet, View } from 'react-native';

import type { MediaRef } from '@/domain/types';
import { addDocument, addPhoto, addVideo, type MediaOwner } from '@/state/media';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, radius, space } from '@/ui/theme';

import { MediaStrip } from './media';
import { developing } from './polaroid';

/**
 * The photos and voice notes of a day (or of a year's defining moment), with three round
 * buttons at the end of the row: record a voice note, the camera (photo or video), and + for the
 * library or a document from Files. Attachments stand in the order they were taken. Long press
 * an item to remove it.
 */
const photoOf = (a: ImagePicker.ImagePickerAsset) => ({
  uri: a.uri,
  width: a.width,
  height: a.height,
  exif: a.exif,
  fileName: a.fileName,
});

const videoOf = (a: ImagePicker.ImagePickerAsset) => ({
  uri: a.uri,
  duration: a.duration,
  width: a.width,
  height: a.height,
  fileName: a.fileName,
  fileSize: a.fileSize,
});

export function MediaEditor({ owner, media }: { owner: MediaOwner; media: MediaRef[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(`The ${what} could not be added. ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const pickPhotos = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 1,
      // The EXIF carries when each photo was taken: its name and place among the day's attachments.
      exif: true,
    });
    if (res.canceled) return;
    await run('photo', async () => {
      for (const a of res.assets) await addPhoto(owner, photoOf(a));
    });
  };

  const pickVideos = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsMultipleSelection: true,
      selectionLimit: 5,
      // Keep the original file: no re-encoding on the phone.
      videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
    });
    if (res.canceled) return;
    await run('video', async () => {
      for (const a of res.assets) await addVideo(owner, videoOf(a));
    });
  };

  const pickDocuments = async () => {
    const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (res.canceled) return;
    await run('document', async () => {
      for (const a of res.assets) await addDocument(owner, { uri: a.uri, name: a.name, size: a.size });
    });
  };

  // The camera, inside the app: a photo, or a video (swipe to Video in the camera).
  const shoot = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError('The camera is off. Turn it on in Settings, under Clearline, to take photos and videos here.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images', 'videos'],
      quality: 1,
      exif: true,
      videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
    });
    if (res.canceled) return;
    await run('photo or video', async () => {
      for (const a of res.assets) {
        if (a.type === 'video') await addVideo(owner, { ...videoOf(a), justTaken: true });
        else {
          // Saved first; then it develops in its place.
          const m = await addPhoto(owner, { ...photoOf(a), justTaken: true });
          developing.add(m.path);
        }
      }
    });
  };

  const addMedia = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: ['Photo from library', 'Video from library', 'Document from Files', 'Cancel'],
        cancelButtonIndex: 3,
      },
      (i) => {
        if (i === 0) void pickPhotos();
        if (i === 1) void pickVideos();
        if (i === 2) void pickDocuments();
      },
    );

  return (
    <>
      <View style={styles.mediaRow}>
        <MediaStrip date={owner} media={media} editable />
        <Press
          onPress={() => router.push(`/record/${owner}`)}
          disabled={busy}
          style={[styles.add, styles.record]}
          accessibilityLabel="Record a voice note"
        >
          <Icon name="mic.fill" size={20} color={colors.accent} weight="semibold" />
        </Press>
        <Press
          onPress={() => void shoot()}
          disabled={busy}
          style={[styles.add, styles.record]}
          accessibilityLabel="Take a photo or a video"
        >
          <Icon name="camera.fill" size={20} color={colors.accent} weight="semibold" />
        </Press>
        <Press
          onPress={addMedia}
          disabled={busy}
          style={styles.add}
          accessibilityLabel="Add a photo, a video or a document"
        >
          {busy ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Icon name="plus" size={20} color={colors.ink2} weight="semibold" />
          )}
        </Press>
      </View>
      {media.length ? (
        <T variant="footnote" tone="ink2">
          Long press an attachment to remove it.
        </T>
      ) : null}
      {error ? (
        <T variant="footnote" tone="ink2">
          {error}
        </T>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  mediaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  // Round icon buttons, the height of a photo in the row.
  add: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.hairline,
    backgroundColor: colors.surface,
  },
  record: { backgroundColor: colors.accentSoft, borderColor: colors.accentSoft },
});
