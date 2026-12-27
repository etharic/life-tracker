#!/usr/bin/env bash
# Opens the stand-in host on a simulator and pictures it before, during and after Life-Tracker.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=screens; mkdir -p $OUT
APP=derived/Build/Products/Release-iphonesimulator/EmbedHost.app; ID=com.etharic.embedhost
U=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
d = [x for rt, ds in json.load(sys.stdin)["devices"].items() if "iOS" in rt for x in ds if x["name"].startswith("iPhone") and "Pro" in x["name"] and "Max" not in x["name"]]
print(d[-1]["udid"])')
xcrun simctl boot "$U" || true; xcrun simctl bootstatus "$U" -b
xcrun simctl install "$U" "$APP"
DATA=$(xcrun simctl get_app_container "$U" $ID data)
node scripts/demo-journal.mjs "$DATA/Library/Application Support/LifeTracker/Journal" "$(date +%F)"
xcrun simctl launch "$U" $ID; sleep 5; xcrun simctl io "$U" screenshot $OUT/1-host.png
xcrun simctl terminate "$U" $ID
xcrun simctl launch "$U" $ID -OpenLT 1 -CloseLT 1; sleep 11; xcrun simctl io "$U" screenshot $OUT/2-life-tracker.png
sleep 9; xcrun simctl io "$U" screenshot $OUT/3-back-in-host.png
xcrun simctl spawn "$U" launchctl list | grep -q "UIKitApplication:$ID" && echo "still running" >> "$DATA/Documents/proof.txt" || echo "NOT RUNNING" >> "$DATA/Documents/proof.txt"
{ echo "Documents holds: $(ls "$DATA/Documents" | tr "\n" " ")"; echo "LifeTracker holds: $(ls -A "$DATA/Library/Application Support/LifeTracker" | tr "\n" " ")"; } >> "$DATA/Documents/proof.txt"
cat "$DATA/Documents/proof.txt" | tee $OUT/proof.txt
xcrun simctl spawn "$U" log show --last 3m --predicate 'process == "EmbedHost"' --style compact > $OUT/app.log 2>/dev/null || true
cp ~/Library/Logs/DiagnosticReports/EmbedHost* $OUT/ 2>/dev/null || true
