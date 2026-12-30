import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { useJournal } from '@/state/journal';
import { isYearOwner, mediaUri } from '@/state/media';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';
import { Room } from '@/ui/backdrop';
import { whole } from '@/features/whole';

/**
 * A document kept with a day (or a year): read in the app, as Quick Look shows one: PDFs, Office
 * files, text and pictures. Share hands it to any other app (Files, Mail, Books).
 */
function DocumentScreen() {
  const { owner, path } = useLocalSearchParams<{ owner: string; path: string }>();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const ref = useJournal((s) =>
    (isYearOwner(owner) ? s.years[owner]?.media : s.days[owner]?.media)?.find((m) => m.path === path),
  );
  const uri = mediaUri(owner, { kind: 'document', path });
  const folder = uri.slice(0, uri.lastIndexOf('/') + 1);
  const title = ref?.name ?? path.replace(/^media\//, '');

  return (
    <Room style={styles.fill}>
      <View style={[styles.bar, { paddingTop: insets.top + space.s }]}>
        <Press onPress={() => router.back()} accessibilityLabel="Close" hitSlop={12} style={styles.button}>
          <Icon name="xmark" size={16} color={colors.ink} weight="semibold" />
        </Press>
        <T variant="headline" numberOfLines={1} style={styles.title} accessibilityRole="header">
          {title}
        </T>
        <Press
          onPress={() => void Sharing.shareAsync(uri, { dialogTitle: title })}
          accessibilityLabel="Share or open in another app"
          hitSlop={12}
          style={styles.button}
        >
          <Icon name="square.and.arrow.up" size={17} color={colors.accent} weight="semibold" />
        </Press>
      </View>
      {failed ? (
        <View style={styles.center}>
          <T variant="body" tone="ink2" center>
            This document cannot be shown here. Share opens it in another app.
          </T>
        </View>
      ) : (
        <WebView
          source={{ uri }}
          allowingReadAccessToURL={folder}
          originWhitelist={['file://*']}
          style={styles.web}
          onLoadEnd={() => setLoading(false)}
          onError={() => setFailed(true)}
        />
      )}
      {loading && !failed ? <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.accent} /> : null}
    </Room>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingBottom: space.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  title: { flex: 1, textAlign: 'center' },
  button: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  web: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
});

export default whole(DocumentScreen);
