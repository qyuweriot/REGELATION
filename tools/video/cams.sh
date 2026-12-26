#!/bin/zsh
# cams.sh <level id> <cams.json> [WxH] [spp]  -> $VID_WORK/plates/<level id>_<camera name>/  (one Blender at a time)
cd "$(dirname "$0")/../.."; . tools/env.sh; L=levels/$1.json; O=$VID_WORK/build/$1; mkdir -p $O $VID_WORK/plates
[ -f $O/geo.npz ] || $P tools/render/build_geo.py $L $O/geo.npz ${GEORES:-.025}
$B -b --factory-startup -P tools/video/cams.py -- $L $O/geo.npz $O --cams $2 --res ${3:-2560x1440} --spp ${4:-40} > $O/log.txt 2>&1; grep -a "Error\|Trace\|GROUND" $O/log.txt
for n in $($P -c "import json,sys;print(*json.load(open('$2')))" | tr ' ' '\n'); do D=$VID_WORK/plates/$1_$n
  $B -b --factory-startup -P tools/render/pack.py -- $O/$n 2>&1 | grep -a "Error"; $P tools/video/pack_cam.py $O/$n $L $D plates/$1; rm -f $O/$n/*.exr $O/$n/passes.npz; done
