#!/bin/sh
# Builds the engine for macOS with its harness and runs it. No simulator.
set -e
here=$(cd "$(dirname "$0")" && pwd)
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
bun "$here/documents.ts" "$out/documents.json"
swiftc -enable-upcoming-feature InternalImportsByDefault -o "$out/harness" "$here/../ios/PageEngineView.swift" "$here/main.swift"
"$out/harness" "$out/documents.json" "$here/../../../site/public/fonts"
