#!/usr/bin/env bash
# Builds the stand-in host app for the simulator around the frameworks in artifacts/.
set -euo pipefail
cd "$(dirname "$0")/.."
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
