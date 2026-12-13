#!/usr/bin/env bash
# Make a KTX2 (Basis Universal) copy of every character GLB: <name>.ktx2.glb next to <name>.glb.
# Phones keep KTX2 textures compressed in graphics memory (JPEG/PNG/WebP are expanded to raw RGBA), so the same
# detail costs several times less memory. Colour maps use ETC1S (small); normal, ORM and occlusion maps use UASTC
# (normals break up under ETC1S) and are capped at 512 px: a phone shows a person a few hundred pixels tall, and the
# UASTC normals are most of the file. Phones load the .ktx2.glb (falling back to the WebP .glb if it fails);
# desktops keep the WebP .glb, whose download is smaller and whose memory they can afford.
# Needs KTX-Software >= 4.3 (Apache-2.0, Khronos; `ktx` on PATH) and glTF-Transform CLI 4.5.1 (MIT).
# Usage: tools/characters/ktx2.sh [dir]   (default public/assets/characters)
set -euo pipefail
DIR=${1:-public/assets/characters}
GT="npx --yes @gltf-transform/cli@4.5.1"
TMP=$(mktemp -d)
for f in "$DIR"/*.glb; do
  case "$f" in *.ktx2.glb) continue ;; esac
  n=$(basename "$f" .glb)
  $GT png "$f" "$TMP/a.glb" --formats "*" >/dev/null # WebP back to PNG: the encoder reads PNG/JPEG
  $GT resize "$TMP/a.glb" "$TMP/b.glb" --width 512 --height 512 --pattern "*normal*" >/dev/null
  $GT uastc "$TMP/b.glb" "$TMP/c.glb" --slots "normalTexture" --level 2 --rdo --rdo-lambda 4 --zstd 18 >/dev/null
  $GT etc1s "$TMP/c.glb" "$TMP/d.glb" --quality 160 >/dev/null
  $GT meshopt "$TMP/d.glb" "$DIR/$n.ktx2.glb" --level medium >/dev/null
  echo "$n $(stat -c%s "$f") -> $(stat -c%s "$DIR/$n.ktx2.glb")"
done
rm -rf "$TMP"
