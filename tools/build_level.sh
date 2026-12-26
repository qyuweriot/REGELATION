#!/bin/zsh
# build_level.sh <level json> <plate id> [scene.py args]  -> plates/<id>  (and plates/<id>/top when --top WxH is given)
cd "$(dirname "$0")/.."; . tools/env.sh; O=out/build/$2; rm -rf $O/top
tools/render/run.sh $1 $O --passes sky,sun,fire,env ${@:3} && $B -b --factory-startup -P tools/render/pack.py -- $O 2>&1 | grep -a "Error" ; $P tools/render/pack.py --stage2 $O $1 plates/$2
$P -P tools/render/fixholes.py plates/$2
if [ -f $O/top/fire.exr ]; then cp $O/env_sky.exr $O/env_sun.exr $O/top/; $B -b --factory-startup -P tools/render/pack.py -- $O/top 2>&1 | grep -a "Error" ; $P tools/render/pack.py --stage2 $O/top $1 plates/$2/top && $P -P tools/render/fixholes.py plates/$2/top; fi
setopt null_glob; rm -f $O/*.exr $O/passes.npz $O/top/*.exr $O/top/passes.npz
