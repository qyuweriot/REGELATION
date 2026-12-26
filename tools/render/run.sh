#!/bin/zsh
# run.sh level.json outdir [scene.py args…] : geometry + render, prints only the useful lines
cd "$(dirname "$0")/../.."; . tools/env.sh; mkdir -p $2
$P tools/render/build_geo.py $1 $2/geo.npz ${GEORES:-.035} && $B -b --factory-startup -P tools/render/scene.py -- $1 $2/geo.npz $2 ${@:3} > $2/log.txt 2>&1; grep -a "Error\|Trace\|trees\|RENDERED\|skytypes" $2/log.txt
