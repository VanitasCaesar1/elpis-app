#!/bin/sh
# The Swift port against the TypeScript source, on macOS.
# Usage: run.sh <persona src dir>  (the folder with scene.ts, expressions.ts and theme.ts)
set -e
here=$(cd "$(dirname "$0")" && pwd)
src=$(cd "${1:?usage: run.sh <persona src dir>}" && pwd)
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
bun "$here/golden.ts" "$src" "$out/golden.json"
xcrun --sdk macosx swiftc -O -parse-as-library -o "$out/check" \
  "$here/../ios/PersonaScene.swift" "$here/../ios/FaceEngineView.swift" "$here/../ios/PersonaLayer.swift" "$here/check.swift"
"$out/check" "$out/golden.json"
