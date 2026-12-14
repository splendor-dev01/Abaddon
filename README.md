# ABADDON: THE FINAL CONFLICT

(Formerly *Fault Line*.) Browser-first open-world game where every player joins **Team Save the World** or
**Team Destroy the World**. The playable area today is
about 10 km² of real Midtown Manhattan (30th to about 66th Street, river to river). See `HANDOFF.md` for the vision and
priorities and `DATA_SOURCES.md` for data provenance.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build into dist/
npm run preview    # serve dist/
npm start          # after a build: the game + City War server on one URL, http://localhost:8787/
```

**Online play:** `npm start` serves the built game and the City War server together; everyone on that URL plays in
the same city. Free hosting: one Cloudflare Worker, `abaddon-api` (game + server, `wrangler.jsonc`, `cloudflare/worker.ts`),
with Supabase for accounts, the city and player progress (`supabase/migrations/`). Or the `Dockerfile` (Render: `render.yaml`, Fly.io: `fly.toml`). See
`docs/CITY_WAR.md`, "Hosting it online".

**W 125th St vertical slice:** `http://localhost:5173/street.html` is one street in Harlem, built from NYC data,
with the two streetwear player characters (Tab switches) seen through the game's follow camera. Controls: WASD,
Shift to run, Space, mouse, wheel, Tab, R for rain, H for the help panel. The visual production docs are in
`docs/visual/`.

## Layout

| Path | What it holds |
|---|---|
| `src/main.ts` | Boot sequence, frame loop, debug hook `window.__fl` |
| `src/core/` | Utilities, renderer/scene/camera/lights, geometry helpers, shared state, viewport |
| `src/data/` | Loads `public/data/nyc-midtown.json`; projection, grid axes, districts and zones |
| `src/world/` | Land and parks, street data and graph, road meshes, building collision, building meshes and facades, tile streaming, street furniture and signals, Times Square billboards, far-shore stand-ins, the Times Square objective marker |
| `src/environment/` | Sky, sun path, day/night, clouds, stars, rain, water, quality presets |
| `src/traffic/` | Cars, taxis and buses on the real street graph with signals |
| `src/crowds/` | Sidewalk pedestrians: instanced far away, skinned people (pooled) near the camera |
| `src/navigation/` | A* on the street graph, team staging areas |
| `src/characters/` | `humans.ts` (loads the character GLBs, palette material, animation helpers), `skins.ts` (skin sets, faction palettes, civilian outfits), `rig.ts` (fighter rig + emblem), `pose.ts` (mocap blending and overlays) |
| `src/combat/` | Fighters, attacks, effects, bot AI, player control, per-fighter simulation |
| `src/camera/` | Third-person camera and the opening flyover |
| `src/globe/` | The opening Earth and city markers |
| `src/ui/` | HUD, input (keyboard, mouse, touch), character builder and wardrobe, command center, settings and stats, minimap |
| `src/net/` | Live presence through the claude.ai artifact `room` capability (works only inside claude.ai), recruit button |
| `admin.html`, `src/admin/` | The private admin dashboard (`/admin`): eight live player statistics for announcements; see `docs/ADMIN_DASHBOARD.md` |
| `reference/` | The original single-file prototype, kept unchanged as the behavioral baseline |
| `scripts/screenshots.mjs` | Headless browser tour that captures screenshots and render stats |
| `tools/characters/` | Character build pipeline (headless Blender): `build_humans.py`, `outfits.py`; dev pages `viewer.html`, `skins.html` |
| `assets-src/` | Licensed inputs for the pipeline (MakeHuman CC0 mesh/targets, MPFB2 CC0 rig, CMU mocap) |
| `public/assets/characters/` | Built character GLBs (body, skeleton, outfits, animation clips) |
| `docs/` | `AUDIT.md` (status against the directive), `RESEARCH.md` (techniques studied), `CHARACTERS.md` (pipeline), `CITY_WAR.md` (City War rules, server, tests) |
| `src/conflict/` | City War: rules (shared with the server), links, in-game integration, prison, UI |
| `server/` | `citywar-server.ts`: the authoritative City War server (Node + `ws`) |

## Characters

Players, bots and nearby pedestrians are skinned 3D humans built from MakeHuman's CC0 base mesh and animated with CMU
motion capture. Rebuild them with `python -I tools/characters/build_humans.py` (needs the `bpy` pip package); see
`docs/CHARACTERS.md`.

## Status

The code was split mechanically from the single-file prototype: each module holds the prototype's code for that
section, with module imports instead of one shared closure. TypeScript runs in non-strict mode for now; tightening the
types is incremental work.

**City War** (the main mode) runs in two ways; see `docs/CITY_WAR.md`:

- Solo (default): the City War rules run in the page against bots, and the world is saved on this device.
- Online: `npm run citywar-server` starts the authoritative Node server (port 8787); open the game with
  `?server=ws://<host>:8787`. The server decides captures, sentences, bribes, escapes, money and city control, and
  saves the world to disk, so it survives disconnects and restarts.

`?mode=skirmish` keeps the original Times Square tug of war, whose peer-to-peer multiplayer still relies on the
claude.ai artifact runtime (`window.claude.use('room')`). A City War server cannot run inside the artifact: online
City War needs the Node server hosted somewhere the players can reach.
