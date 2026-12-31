import type { ExpoConfig } from 'expo/config';

const PAPER = '#FBF5EC';
const PHOTOS = 'Photos you choose are added to that day in your journal.';
// One wording for every plugin that touches the microphone (the last plugin to run wins).
const MIC = 'Record voice notes and videos for a day in your journal.';
const CAMERA = 'Take photos and videos for a day in your journal.';

/**
 * The app's own Google client (an iOS OAuth client ID: a public identifier, not a secret), so
 * connecting Drive is one sign-in. Kept in google-client.json in the private repository, or given
 * to a build as GOOGLE_IOS_CLIENT_ID; a build without one shows Drive as unavailable.
 */
function googleClientId(): string {
  if (process.env.GOOGLE_IOS_CLIENT_ID) return process.env.GOOGLE_IOS_CLIENT_ID.trim();
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return String((require('./google-client.json') as { iosClientId?: string }).iosClientId ?? '').trim();
  } catch {
    return '';
  }
}
const GOOGLE = googleClientId();
/** Google sends the sign-in back to the reversed client ID, registered as a URL scheme. */
const GOOGLE_SCHEME = GOOGLE ? `com.googleusercontent.apps.${GOOGLE.replace(/\.apps\.googleusercontent\.com$/, '')}` : '';

const config: ExpoConfig = {
  name: 'Life-Tracker',
  slug: 'life-tracker',
  version: '1.47.0',
  scheme: 'lifetracker',
  orientation: 'portrait',
  icon: './assets/icon.png',
  // Light and dark, following the system appearance.
  userInterfaceStyle: 'automatic',
  platforms: ['ios'],
  ios: {
    bundleIdentifier: 'com.etharic.lifetracker',
    icon: { light: './assets/icon.png', dark: './assets/icon-dark.png', tinted: './assets/icon-tinted.png' },
    // Codemagic's build counter, so SideStore always sees a newer build.
    buildNumber: process.env.BUILD_NUMBER ? String(100 + Number(process.env.BUILD_NUMBER)) : '1',
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      CADisableMinimumFrameDurationOnPhone: true,
      // Each page decides the clock's colour, as inside Clearline.
      UIViewControllerBasedStatusBarAppearance: true,
      NSPhotoLibraryUsageDescription: 'Photos you choose are added to that day in your journal.',
      ...(GOOGLE_SCHEME ? { CFBundleURLTypes: [{ CFBundleURLSchemes: [GOOGLE_SCHEME] }] } : {}),
    },
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: PAPER,
        image: './assets/splash.png',
        imageWidth: 120,
        dark: { backgroundColor: '#16110D', image: './assets/splash-dark.png' },
      },
    ],
    // The Journal folder appears in the Files app: On My iPhone > Life-Tracker.
    ['expo-file-system', { enableFileSharing: true, supportsOpeningDocumentsInPlace: true }],
    ['expo-image-picker', { photosPermission: PHOTOS, cameraPermission: CAMERA, microphonePermission: MIC }],
    ['expo-audio', { microphonePermission: MIC }],
    'expo-sharing',
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-web-browser',
    'expo-video',
    // Drive sync also runs now and then while the app is closed, when iOS allows it.
    'expo-background-task',
    // Reminders are local notifications only. Free signing (SideStore) cannot carry the push
    // entitlement, so remote notifications stay off and aps-environment is never written.
    ['expo-notifications', { enableRemoteNotifications: false }],
    // Only for the build that goes inside another app (embed/build.sh); the app itself never sees it.
    ...(process.env.LT_EMBED
      ? [['expo-brownfield', { ios: { targetName: 'LifeTrackerKit', bundleIdentifier: 'com.etharic.lifetracker.kit' } }] as [string, unknown]]
      : []),
  ],
  extra: { googleIosClientId: GOOGLE },
  experiments: { typedRoutes: true, reactCompiler: true },
};

export default config;
