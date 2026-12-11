# ABADDON visual production docs

These are the first deliverables of the "Master visual production & realism directive" (December 2026). They describe
the W 125th St vertical slice (`street.html`) as it actually runs, the rules for making anything that is seen in the
game, and the plan for what comes next.

| # | Document | What it covers |
|---|---|---|
| 1 | [01-technical-audit.md](01-technical-audit.md) | The engine, what the slice renders, measured cost, the gap to the concept art, engine options with evidence |
| 2 | [02-tools.md](02-tools.md) | Tools for creating assets and rendering: what is in use, what is recommended, and what was not used and why |
| 3 | [03-skill-installation-report.md](03-skill-installation-report.md) | The third-party agent skills: source, commit, licence, review, file hashes |
| 4 | [`.claude/skills/abaddon-visual-production/`](../../.claude/skills/abaddon-visual-production/SKILL.md) | The ABADDON visual production skill and its nine references |
| 5 | [05-style-guide.md](05-style-guide.md) | The visual style guide: look, palette, light, materials, signage, people, camera, do and don't |
| 6 | [06-character-spec.md](06-character-spec.md) | The two playable streetwear characters: body, garments, materials, rig, animation, budgets, gaps |
| 7 | [07-nyc-asset-inventory.md](07-nyc-asset-inventory.md) | Every kind of New York street asset, with its status in the slice and its source |
| 8 | [08-folder-structure.md](08-folder-structure.md) | Where production files live now and where they should go |
| 9 | [09-vertical-slice-plan.md](09-vertical-slice-plan.md) | The plan for the first complete street: stages, acceptance tests, status, next steps |

Screenshots in `img/` were taken in headless Chromium (software WebGL, SwiftShader) through the game's follow camera
(`src/camera/follow.ts`) at 1280×720, device scale 2. They are the real output of the code in this commit.

![Concept keyframe (left) and the slice through the game camera (right)](img/side-by-side-concept-vs-slice.jpg)

Left: the concept keyframe (`reference/concepts/abaddon-w125-keyframe.webp`, an AI render supplied by the owner).
Right: the slice at the same kind of framing. The layout matches the concept: storefronts on the left, two players
walking away from the camera, the subway entrance with green globes, a lamp, the street and traffic on the right.
The rendering does not match. The concept has golden-hour sky light, film-quality skin and cloth, and a dense crowd.
The slice is flatter and cooler, its characters and cars are simpler, and it has far fewer people. Section 4 of the
audit lists each gap and what would close it.
