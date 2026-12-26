# Sourced from the project root. Blender, the Python environment and the 3D material are shared between games
# and live outside this repository: GAME_TOOLS (default: ../game-tools) holds
#   Blender.app  venv/ (tools/requirements.txt)  polyhaven/<asset>/ and hdri/  models/ (spruce.blend, scans.npz)  playwright/
export GAME_TOOLS=${GAME_TOOLS:-${PWD:h}/game-tools}
B=${BLENDER:-$GAME_TOOLS/Blender.app/Contents/MacOS/Blender}; P=${PYTHON:-$GAME_TOOLS/venv/bin/python}
