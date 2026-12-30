// Copied to the project root by embed/build.sh, for the embedded build only: the modules that would act on the
// whole carrying app are swapped for stand-ins. Imports made inside the stand-ins themselves get the real module.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);
const shims = path.join(__dirname, 'embed', 'shims');
const SWAP = {
  'expo-notifications': 'notifications.ts',
  'expo-background-task': 'background-task.ts',
  'expo-task-manager': 'task-manager.ts',
  'expo-file-system': 'file-system.ts',
  'expo-splash-screen': 'splash-screen.ts',
};
const src = path.join(__dirname, 'src') + path.sep;
config.resolver.resolveRequest = (context, name, platform) =>
  SWAP[name] && context.originModulePath.startsWith(src)
    ? { type: 'sourceFile', filePath: path.join(shims, SWAP[name]) }
    : context.resolveRequest(context, name, platform);
module.exports = config;
