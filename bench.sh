#!/bin/sh
# Measures how smoothly Elpis runs on a device, as an app of its own beside the real one. It asks Claude nothing.
#   ./bench.sh <device UDID>              builds it, installs it and measures it
#   ./bench.sh <device UDID> <some.app>   measures a build made earlier
#   ./bench.sh <device UDID> again        measures the one that is on it
cd "$(dirname "$0")" || exit 1
[ -n "$1" ] || { echo "Say which device: ./bench.sh <UDID>" >&2; exit 1; }
project=ios/NitroUI.xcodeproj/project.pbxproj log=/tmp/elpis-bench.log
real="$(sed -n 's/.*PRODUCT_BUNDLE_IDENTIFIER = "*\([^";]*\)"*;/\1/p' "$project" | head -1)" id="$real.bench"
xcrun simctl list devices | grep -q "$1" && simulator=1
if [ "$2" = again ]; then :
elif [ -n "$2" ]; then
  if [ -n "$simulator" ]; then xcrun simctl install "$1" "$2"; else xcrun devicectl device install app --device "$1" "$2"; fi > "$log" 2>&1 || { tail -5 "$log"; exit 1; }
else
  env="$(mktemp)" kept="$(mktemp)"
  echo "NITRO_PUBLIC_ELPIS_DEMO=bench" > "$env"
  cp "$project" "$kept"
  trap 'cp "$kept" "$project"; rm -f "$env" "$kept"' EXIT
  trap 'exit 1' INT TERM
  sed -i '' "s/PRODUCT_BUNDLE_IDENTIFIER = .*;/PRODUCT_BUNDLE_IDENTIFIER = \"$id\";/" "$project"
  # A locked phone takes the app but won't open it, which is fine: it's opened again below.
  bun run ios --device "$1" --release --env-file "$env" > "$log" 2>&1 || grep -q "BUILD SUCCEEDED" "$log" || { grep -E "error:" "$log" | cut -c1-300 | head; exit 1; }
fi
if [ -n "$simulator" ]; then
  xcrun simctl launch --console-pty --terminate-running-process "$1" $id 2>&1
else
  xcrun devicectl device process launch --console --environment-variables '{"OS_ACTIVITY_DT_MODE":"enable"}' --terminate-existing --device "$1" $id 2>&1
fi | while IFS= read -r line; do
  case "$line" in
    *"= Locked"*) echo "The phone is locked: unlock it and run this again."; break ;;
    *"BENCH done"*) pkill -f "launch.*$id"; break ;;
    *BENCH*) echo "${line#*BENCH }" ;;
  esac
done
