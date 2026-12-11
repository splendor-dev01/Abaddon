#!/usr/bin/env bash
# Compress the built character GLBs for the web (run after build_humans.py):
#   dedup, eye textures to 256 px, textures to WebP, meshes quantized + meshopt-compressed.
# The game decodes them with three's MeshoptDecoder. Tool: glTF-Transform CLI 4.5.1 (MIT, Don McCurdy).
# Usage: tools/characters/compress.sh <in_dir> <out_dir>
set -euo pipefail
IN=${1:?input dir}; OUT=${2:?output dir}
GT="npx --yes @gltf-transform/cli@4.5.1"
mkdir -p "$OUT"
TMP=$(mktemp -d)
for f in "$IN"/*.glb; do
  n=$(basename "$f")
  $GT dedup "$f" "$TMP/a.glb" >/dev/null
  $GT resize "$TMP/a.glb" "$TMP/b.glb" --width 256 --height 256 --pattern "*eye*" >/dev/null
  $GT webp "$TMP/b.glb" "$TMP/c.glb" --quality 88 >/dev/null
  $GT meshopt "$TMP/c.glb" "$OUT/$n" --level medium >/dev/null
  echo "$n $(stat -c%s "$f") -> $(stat -c%s "$OUT/$n")"
done
rm -rf "$TMP"
