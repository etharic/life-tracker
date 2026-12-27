#!/usr/bin/env bash
# Every screen, with the app's own screenshot script, light and dark.
#   embed/screens.sh <products dir> <out dir> original|inside
set -euo pipefail
cd "$(dirname "$0")/.."
WHERE=Documents; ARGS=""
[ "$3" = inside ] && WHERE="Library/Application Support/LifeTracker" && ARGS=" -OpenLT 1"
for MODE in light dark; do
  # The same script for both: set the appearance, allow three seconds more per launch, and point it at the journal.
  sed -e "s#^echo \"Simulator \$UDID\"#&\nMODE=$MODE#" \
      -e "s#^xcrun simctl bootstatus.*#&\nxcrun simctl ui \"\$UDID\" appearance $MODE#" \
      -e "s#appearance light#appearance $MODE#" \
      -e "s#sleep 6#sleep 9#; s#sleep 7#sleep 10#; s#sleep 8#sleep 11#" \
      -e "s#\$DATA/Documents#\$DATA/$WHERE#g" \
      -e "s#simctl launch \"\$UDID\" \"\$BUNDLE\"#&$ARGS#" \
      scripts/screenshots.sh > "scripts/.screens-$MODE.sh"
  bash "scripts/.screens-$MODE.sh" "$1" "$2/$MODE"
  # The start: ten quick pictures of a cold launch.
  UDID=$(xcrun simctl list devices booted -j | python3 -c 'import json,sys; print([d["udid"] for v in json.load(sys.stdin)["devices"].values() for d in v][0])')
  APP=$(ls -d "$1"/*.app | head -1); BUNDLE=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")
  xcrun simctl ui "$UDID" appearance "$MODE"; xcrun simctl terminate "$UDID" "$BUNDLE" || true
  mkdir -p "$2/start-$MODE"; xcrun simctl launch "$UDID" "$BUNDLE"$ARGS
  for i in 01 02 03 04 05 06 07 08 09 10; do xcrun simctl io "$UDID" screenshot "$2/start-$MODE/$i.png" >/dev/null; done
done
cp ~/Library/Logs/DiagnosticReports/*.ips "$2/" 2>/dev/null || true
