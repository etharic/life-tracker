#!/usr/bin/env bash
# Drives the simulator build with a finger. Pictures are also taken from outside every second, to see a drag half way.
#   tests/ideas-ui/run.sh <Release-iphonesimulator dir> <out dir>
set -uo pipefail
APP=$(ls -d "$1"/*.app | head -1); mkdir -p "$2"; OUT=$(cd "$2" && pwd)
ID=com.etharic.lifetracker
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
d = [d for rt, ds in json.load(sys.stdin)["devices"].items() if "iOS" in rt for d in ds if d["name"].startswith("iPhone") and "Pro" in d["name"] and "Max" not in d["name"]]
print(d[-1]["udid"])')
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$APP"
DATA=$(xcrun simctl get_app_container "$UDID" $ID data)
node scripts/demo-journal.mjs "$DATA/Documents/Journal" "$(date +%F)"
brew list xcodegen >/dev/null 2>&1 || brew install -q xcodegen
(cd tests/ideas-ui && xcodegen generate -q)
mkdir -p "$OUT/during"
(n=0; while :; do n=$((n + 1)); xcrun simctl io "$UDID" screenshot --type=jpeg "$OUT/during/$(printf %04d $n).jpg" >/dev/null 2>&1; sleep 0.5; done) & P=$!
xcodebuild test -project tests/ideas-ui/IdeasUITests.xcodeproj -scheme UITests -destination "id=$UDID" \
  -derivedDataPath tests/ideas-ui/derived -resultBundlePath "$OUT/r.xcresult" > "$OUT/test.log" 2>&1; R=$?
kill $P
grep -E "^Test Case.*(passed|failed)|error:" "$OUT/test.log" | sort -u | cut -c1-400 | tee "$OUT/result.txt"
xcrun xcresulttool export attachments --path "$OUT/r.xcresult" --output-path "$OUT/shots" >/dev/null 2>&1
python3 - "$OUT/shots" <<'P'
import json, os, sys
d = sys.argv[1]
for x in json.load(open(os.path.join(d, 'manifest.json'))):
    for i, a in enumerate(x['attachments']):
        f = os.path.join(d, a['exportedFileName'])
        if f.endswith('.png'): os.replace(f, os.path.join(d, f"{x['testIdentifier'].split('/')[-1][:5]} {i:02d} {a['suggestedHumanReadableName'].split('_')[0]}.png"))
P
cp "$DATA/Documents/Journal/bank.json" "$OUT/" 2>/dev/null
rm -rf "$OUT/r.xcresult"
exit $R
