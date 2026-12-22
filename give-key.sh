#!/bin/sh
# Opens Elpis on an iPhone or simulator and hands it the Claude key, which it keeps in that device's Keychain.
# Needed once per device. The key comes from this Mac's Keychain and is never printed, written to a file or built in.
#   ./give-key.sh <device UDID>
# It is the password of the Keychain item elpis-anthropic-key, or of the one ELPIS_KEY_ITEM names.
[ -n "$1" ] || { echo "Say which device: ./give-key.sh <UDID>" >&2; exit 1; }
id="$(sed -n 's/.*PRODUCT_BUNDLE_IDENTIFIER = "*\([^";]*\)"*;/\1/p' "$(dirname "$0")/ios/NitroUI.xcodeproj/project.pbxproj" | head -1)"
item="${ELPIS_KEY_ITEM:-elpis-anthropic-key}"
key="$(security find-generic-password -s "$item" -w 2>/dev/null)"
[ -n "$key" ] || { echo "No key in the Keychain under $item. The README says how to put one there." >&2; exit 1; }
if xcrun simctl list devices | grep -q "$1"; then
  SIMCTL_CHILD_ELPIS_KEY="$key" xcrun simctl launch --terminate-running-process "$1" "$id" >/dev/null || exit 1
else
  DEVICECTL_CHILD_ELPIS_KEY="$key" xcrun devicectl device process launch --terminate-existing --device "$1" "$id" >/dev/null || exit 1
fi
echo "Elpis has its key."
