#!/usr/bin/env bash
# Runs the tests named in tests/sim/RUN (Class/test, one a line; all without it) on a simulator with an invented
# journal, films them, and makes one sheet of frames for every stretch a test marked with film("name") { … }.
#   tests/sim/run.sh <app> <out dir>
set -uo pipefail
APP=$1; mkdir -p "$2"; OUT=$(cd "$2" && pwd)
ID=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")
NAME=${DEVICE:-iPhone 17 Pro}
UDID=$(xcrun simctl list devices available -j | NAME="$NAME" python3 -c '
import json, os, sys
d = [d for rt, ds in json.load(sys.stdin)["devices"].items() if "iOS" in rt for d in ds]
print(([x for x in d if x["name"] == os.environ["NAME"]] or [x for x in d if "Pro" in x["name"]] or d)[-1]["udid"])')
# Midday for the tests: near midnight the journal's day and the clock's are not the same.
sudo ln -sf "/usr/share/zoneinfo/Etc/GMT$(printf '%+d' $((10#$(date -u +%H) - 12)))" /etc/localtime; date
sudo mdutil -a -i off >/dev/null 2>&1 || true
xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 || true
xcrun simctl ui "$UDID" appearance "${LOOK:-light}"
[ -n "${TEXT:-}" ] && xcrun simctl ui "$UDID" content_size "$TEXT"
xcrun simctl install "$UDID" "$APP" || exit 1
xcrun simctl privacy "$UDID" grant microphone "$ID"
DATA=$(xcrun simctl get_app_container "$UDID" "$ID" data)
command -v xcodegen >/dev/null || brew install -q xcodegen
command -v ffmpeg >/dev/null || brew install -q ffmpeg
# Yesterday has a photo, a video and a recording, as a version before 1.47 kept them.
Y=$(date -v-1d +%F); F="$OUT/made"; mkdir -p "$F"
ffmpeg -v error -y -f lavfi -i "mandelbrot=s=2000x1500" -frames:v 1 -q:v 3 "$F/${Y}_10-00-00.jpg"
ffmpeg -v error -y -f lavfi -i "testsrc2=s=1280x720:r=30:d=6" -f lavfi -i "sine=440:d=6" -c:v h264_videotoolbox -b:v 90M -minrate 90M -c:a aac -shortest "$F/${Y}_11-00-00.mov"
ffmpeg -v error -y -f lavfi -i "sine=330:d=7.4" -ac 1 -c:a aac "$F/${Y}_12-00-00.m4a"
ffmpeg -v error -y -f lavfi -i "sine=520:d=5" -ac 1 -c:a aac "$OUT/sealed.m4a"
MEDIA="$F" SEALED="$OUT/sealed.m4a" node tests/sim/journal.mjs "$DATA/Documents/Journal" "$(date +%F)" "${YEARS:-1}"
node tests/sim/pixel.mjs "$OUT/pixel" "$DATA/Documents/Journal" & PIXEL=$!
node tests/sim/drive.mjs "$OUT/drive" "$DATA" & DRIVE=$!
(cd tests/sim && xcodegen generate -q)
ONLY=(); [ -f tests/sim/RUN ] && while read -r t; do [ -n "$t" ] && ONLY+=("-only-testing:UITests/$t"); done < tests/sim/RUN
run() { xcodebuild "$@" -project tests/sim/SimTests.xcodeproj -scheme UITests -destination "id=$UDID" -derivedDataPath tests/sim/derived; }
run build-for-testing > "$OUT/build.log" 2>&1 || { grep error: "$OUT/build.log"; exit 1; }
# A film a test asks for is a recording of its own: the test waits until it runs (Support.swift).
rm -rf /tmp/simfilm; mkdir -p /tmp/simfilm "$OUT/films"
(cd /tmp/simfilm; while :; do
  if [ -f go ]; then
    N=$(cat go); rm -f go stop log; [ -f "$OUT/films/$N.mp4" ] && N="$N again"
    xcrun simctl io "$UDID" recordVideo --codec h264 --force "$OUT/films/$N.mp4" 2> log & R=$!
    for _ in $(seq 60); do grep -q "Recording started" log && break; sleep 0.1; done
    touch on; for _ in $(seq 900); do [ -f stop ] && break; sleep 0.1; done
    kill -INT $R; wait $R; rm -f stop on
  fi; sleep 0.1
done) & P=$!
# What else keeps this Mac busy: a slow stretch is then no riddle.
(while :; do echo "== $(date +%T) $(sysctl -n vm.loadavg)"; ps -Ao pcpu,rss,comm -r | sed -n 2,6p | sed 's|/.*/||'; sleep 10; done) > "$OUT/load.txt" & LOAD=$!
run test-without-building -retry-tests-on-failure -test-iterations 2 ${ONLY[@]+"${ONLY[@]}"} -resultBundlePath "$OUT/r.xcresult" > "$OUT/test.log" 2>&1; R=$?
kill $P $LOAD
grep -E "^Test Case.*(passed|failed)|error:|^NOTE" "$OUT/test.log" | sort -u | cut -c1-400 | tee "$OUT/result.txt"
xcrun xcresulttool export attachments --path "$OUT/r.xcresult" --output-path "$OUT/shots" >/dev/null 2>&1
python3 - "$OUT" <<'P'
import json, os, subprocess, sys
out = sys.argv[1]; d = out + '/shots'
for x in json.load(open(d + '/manifest.json')):
    for i, a in enumerate(x['attachments']):
        f = os.path.join(d, a['exportedFileName'])
        if f.endswith('.png'):
            n = f"{x['testIdentifier'].split('/')[-1][4:-2]} {i:02d} {a['suggestedHumanReadableName'].split('_')[0]}"
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-vf', 'scale=600:-1', '-q:v', '3', os.path.join(d, n + '.jpg')]); os.remove(f)
for f in sorted(os.listdir(out + '/films')):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{out}/films/{f}', '-vf', 'fps=30,mpdecimate=hi=768:lo=256:frac=0.02,scale=230:-1,tile=10x5', '-frames:v', '1', '-q:v', '3', f'{out}/film {f[:-4]}.jpg'])
P
xcrun simctl spawn "$UDID" log show --last 20m --predicate "process == \"$(basename "$APP" .app)\" AND messageType >= error" --style compact 2>/dev/null | tail -300 > "$OUT/app.log"
cp "$DATA"/Documents/*.json "$DATA"/Documents/typed.txt "$DATA"/Documents/spy.txt "$DATA"/Documents/book-check.* "$OUT/" 2>/dev/null
(cd "$DATA/Documents" && find . -maxdepth 4 -not -path './.*/*' | head -200 > "$OUT/files.txt")
kill $PIXEL $DRIVE; rm -rf "$OUT/drive/kept"
for f in "$OUT"/pixel/LifeTracker_*; do [ -f "$f" ] && { echo "== $(basename "$f")"; ffprobe -v error -show_entries format=duration:format_tags=creation_time,date:stream=codec_name,width,height,nb_frames -of compact "$f"; mdls -n kMDItemContentCreationDate "$f"; sips -g pixelWidth -g creation "$f" 2>/dev/null; tail -c 60 "$f" | strings; }; done > "$OUT/pixel.txt" 2>&1
(cd "$DATA/Documents/Journal" && find . -path '*media*' -o -path '*thumbs*' -o -name '.photos.json' | sort; cat "$(date -v-1d +%Y)/$(date -v-1d +%Y-%m)/$Y.json") > "$OUT/journal after.txt"
rm -rf "$OUT/r.xcresult" "$OUT"/pixel/*.mov
exit $R
