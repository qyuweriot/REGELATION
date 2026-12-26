#!/bin/zsh
# build_all.sh "<ids>" [scene.py args]: plates one after another (one Blender at a time)
cd "$(dirname "$0")/.."; for i in ${=1}; do s=$(date +%s); tools/build_level.sh levels/$i.json $i ${@:2} 2>&1 | grep -a "packed\|Error\|Trace"; echo "$i $(( $(date +%s)-s ))s"; done
