# Fault Line — notes for Claude Code

Read `HANDOFF.md` first: it holds the vision, the owner's priorities and rules (real, licensed data; no placeholders
presented as real; verify every milestone in a real browser with screenshots; report limitations honestly).

- `npm run dev` — Vite dev server. `npm run build` — typecheck + production build. `npm run typecheck`.
- `node scripts/screenshots.mjs --url <url> --out shots/<name>` — headless tour with screenshots and render stats.
  `--ref` runs the original prototype in `reference/` for side-by-side comparison.
- `reference/fault-line-nyc.html` is the original single-file prototype. Keep it unchanged: it is the behavioral baseline.
- Keep every existing feature (skins, wardrobe, combat, bots, multiplayer) when refactoring.
- Data provenance and licenses live in `DATA_SOURCES.md`; update it whenever data changes.
