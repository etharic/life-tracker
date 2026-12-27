#!/usr/bin/env bash
# Builds Life-Tracker as a framework (LifeTrackerKit) that another app can load on demand, then a stand-in
# host app for the simulator. macOS only.   Output: artifacts/*.xcframework, derived/…/EmbedHost.app
set -euo pipefail
cd "$(dirname "$0")/.."
export LT_EMBED=1 RNS_GAMMA_ENABLED=1 CI=1
cp embed/metro.config.js metro.config.js
# Leave out the libraries that act on the whole app; add the small bridge that replaces them (this checkout only).
node -e '
const fs = require("fs"), p = JSON.parse(fs.readFileSync("package.json"));
p.expo = { ...p.expo, autolinking: { exclude: ["expo-notifications", "expo-background-task", "expo-task-manager"], nativeModulesDir: "./embed/modules" } };
fs.writeFileSync("package.json", JSON.stringify(p, null, 2));'
npx expo prebuild --platform ios --clean --no-install
cat embed/Entry.swift >> ios/LifeTrackerKit/ReactNativeViewController.swift
(cd ios && (pod install || (sleep 15 && pod install) || (sleep 45 && pod install)))
npx expo-brownfield build:ios --release --verbose --scheme LifeTrackerKit --artifacts artifacts > kit.log 2>&1 ||
  { grep -E "error:|BUILD|failed" kit.log | tail -40; tail -30 kit.log; exit 1; }
ls artifacts
python3 - <<'P'
import glob, os
spec = open('embed/project.yml').read()
spec += '    dependencies:\n' + ''.join(
    f'      - framework: ../{p}\n        embed: true\n        link: false\n' for p in sorted(glob.glob('artifacts/*.xcframework')))
open('embed/project.gen.yml', 'w').write(spec)
P
command -v xcodegen >/dev/null || brew install xcodegen
(cd embed && xcodegen generate --spec project.gen.yml)
xcodebuild -project embed/EmbedHost.xcodeproj -scheme EmbedHost -configuration Release -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath derived build > host.log 2>&1 ||
  { grep -E "error:|BUILD" host.log | tail -30; exit 1; }
