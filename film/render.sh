#!/bin/bash
# render.sh <land|port> <folder> [width] [share of samples]: every frame of the cut, by two pages at once, and then the cut
# itself in <folder>/cut. Frames that are there already stay, so it can be stopped and started again: delete what changed.
set -u
C=$1 F=$2 W=${3:-} K=${4:-1}
cd "$(dirname "$0")" && mkdir -p "$F/raw"
export CUT=$C K; [ -n "$W" ] && export W
bun run bundle > /dev/null || exit 1
go() { local only=$1; shift; ONLY=$only node shoot.mjs frames "$F/raw" "$@" > "$F/$only.log" 2>&1 || echo "$only failed: see $F/$only.log"; }
{ go A sea:-14-95 rise:0-155 guitar:-14-95; go ABC strings:0-137 stadium:-14-95 plates:0-123; go CD floor:-14-95 basil:0-111 garden:-14-95; } &
{ go DE hall:0-149 row:-14-95 stars:0-115 sky:-14-95; go GH morning:0-155 clouds:-14-95; } &
wait
node shoot.mjs marks "$F/marks.json" && node cut.mjs "$F/raw" "$F/marks.json" "$F/cut"
