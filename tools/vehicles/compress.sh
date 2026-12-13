#!/usr/bin/env bash
# Compress the built vehicle GLB for the web: dedup, weld, quantized + meshopt-compressed meshes.
# Tool: glTF-Transform CLI 4.5.1 (MIT). Usage: tools/vehicles/compress.sh  (reads assets-src/vehicles/*_raw.glb)
set -euo pipefail
cd "$(dirname "$0")/../.."
GT="npx --yes @gltf-transform/cli@4.5.1"
mkdir -p public/assets/vehicles
for f in assets-src/vehicles/*_raw.glb; do
  n=$(basename "$f" _raw.glb)
  $GT dedup "$f" /tmp/veh_a.glb >/dev/null
  $GT meshopt /tmp/veh_a.glb "public/assets/vehicles/$n.glb" --level medium >/dev/null
  echo "$n $(stat -c%s "$f") -> $(stat -c%s public/assets/vehicles/$n.glb)"
done
