#!/bin/bash
# Builds Run Coach and installs it on your iPhone (the Watch app follows automatically).
#
#   ios/install.sh            build and install
#   ios/install.sh --build    build only
#
# With a free Apple ID the app stops opening after 7 days; run this again to renew it.
# Your data stays on the phone: reinstalling over the top keeps it.
#
# The Apple team ID is read from Xcode's settings when this runs, so it is never
# written into the repository.

set -euo pipefail
cd "$(dirname "$0")/RunCoach"

TEAM=$(defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null | grep -o 'teamID = [A-Z0-9]*' | head -1 | awk '{print $3}')
if [ -z "${TEAM}" ]; then
  echo "No Apple ID found in Xcode. Open Xcode → Settings → Accounts and sign in." >&2
  exit 1
fi

DD="${TMPDIR:-/tmp}/runcoach-build"
python3 make_project.py >/dev/null
echo "Building…"
xcodebuild -project RunCoach.xcodeproj -scheme RunCoach -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath "${DD}" \
  -allowProvisioningUpdates DEVELOPMENT_TEAM="${TEAM}" build -quiet 2>&1 | sed "s/${TEAM}/<team>/g"
APP="${DD}/Build/Products/Release-iphoneos/RunCoach.app"

# Safety check: only the web app's own files may be inside.
if find "${APP}/web" \( -name 'private' -o -name '*backup*' -o -name '.git' \) | grep -q .; then
  echo "Refusing to install: unexpected files in the app bundle." >&2
  exit 1
fi
[ "${1:-}" = "--build" ] && { echo "Built ${APP}"; exit 0; }

PHONE=$(xcrun devicectl list devices 2>/dev/null | awk '/iPhone/ && /physical/ && !/unavailable/ {for (i=1;i<=NF;i++) if ($i ~ /^[0-9A-F]{8}-[0-9A-F]{16}$/) print $i}' | head -1)
if [ -z "${PHONE}" ]; then
  echo "No iPhone found. Unlock it, keep it on the same Wi-Fi as this Mac (or plug it in), and try again." >&2
  exit 1
fi
echo "Installing on your iPhone…"
xcrun devicectl device install app --device "${PHONE}" "${APP}" >/dev/null
echo "Done. Open Run Coach on your iPhone."
