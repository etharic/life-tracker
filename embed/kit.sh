#!/usr/bin/env bash
# Builds Life-Tracker as a framework (LifeTrackerKit) that another app can load on demand, then a stand-in
# host app for the simulator. macOS only.   Output: artifacts/*.xcframework, derived/…/EmbedHost.app
set -euo pipefail
cd "$(dirname "$0")/.."
export LT_EMBED=1 RNS_GAMMA_ENABLED=1 CI=1
cp embed/metro.config.js metro.config.js
cp -R modules/. embed/modules/
# Leave out the libraries that act on the whole app; add the small bridge that replaces them (this checkout only).
node -e '
const fs = require("fs"), p = JSON.parse(fs.readFileSync("package.json"));
p.expo = { ...p.expo, autolinking: { exclude: ["expo-notifications", "expo-background-task", "expo-task-manager"], nativeModulesDir: "./embed/modules" } };
fs.writeFileSync("package.json", JSON.stringify(p, null, 2));'
npx expo prebuild --platform ios --clean --no-install
cat embed/Entry.swift >> ios/LifeTrackerKit/ReactNativeViewController.swift
# The start screen's logo, in both looks, as the app's own launch storyboard has it.
LOGO=ios/$(ls ios | grep -m1 xcodeproj | sed 's/.xcodeproj//')/Images.xcassets/SplashScreenLogo.imageset
for x in "Light image@3x" "Dark dark_image@3x"; do
  set -- $x; printf '\nprivate let startLogo%s = "%s"\n' "$1" "$(base64 -i "$LOGO/$2.png" | tr -d '\n')" >> ios/LifeTrackerKit/ReactNativeViewController.swift
done
(cd ios && (pod install || (sleep 15 && pod install) || (sleep 45 && pod install)))
npx expo-brownfield build:ios --release --verbose --scheme LifeTrackerKit --artifacts artifacts > kit.log 2>&1 ||
  { grep -E "error:|BUILD|failed" kit.log | tail -40; tail -30 kit.log; exit 1; }
ls artifacts
