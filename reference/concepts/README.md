# Concept images

Supplied by the owner in December 2026 as the visual target. They are AI-generated renders, not photographs and not
frames from any game engine. They set mood, composition and character design, not geography.

| File | Shows | Notes |
|---|---|---|
| `target-harlem-dusk.png` / `abaddon-w125-keyframe.webp` | The same image in two formats (1672×941): a wet W 125th St at dusk, storefronts with a BODEGA sign, the male and female players walking away from the camera, a subway entrance with green globes, a mock-up HUD | The bridge at the end of the street is the Manhattan Bridge, about 11 km south; it cannot be seen from W 125th St. The slice's stand-in silhouette (`src/street/bridge.ts`) is off by default (`?bridge=1` shows it). The concept's coloured route bullets are an MTA design, so the slice writes the routes as plain text; see `docs/visual/08-merge-review-2026-12-11.md` §8.7 |
| `target-character-duo.png` / `abaddon-characters-turnaround.webp` | The same image in two formats (1312×1199): the two players, front view, streetwear in black, white and purple | The sneakers show a swoosh-style mark on a well-known high-top design (third-party trademarks). The game uses an original ABADDON chevron instead |

These images are for reference only. They are not shipped in the build and are not used as textures.

## "Choose your side" key art (not in the repo)

The owner sent this image in the chat in December 2026. The session could not save it to disk, so it is not in this
folder; add it here as `choose-your-side.png` if wanted. It shows the ABADDON logo and the two faction players:

* **Hero, Team Save the World:** a Black man with a short fade and a stubble beard. He wears a black hooded tactical
  jacket with blue panels, a white front panel and a blue hood lining, and has a glowing blue globe on the chest. He
  has blue/white shoulders and white rolled cuffs, black gloves with blue accents, and a black belt with a silver
  buckle and pouches. He wears black cargo pants with blue thigh pouches and straps, knee pads, and blue/black
  high-tops with glowing light-blue soles. His insignia is a globe in a laurel with a star.
* **Destroyer, Team Destroy the World:** a woman with a very high ponytail of red and black braids and a black
  lower-face mask. She wears a black cropped jacket with a high collar and red shoulder and sleeve panels, and a black
  crop top. She wears black cargo pants with red slash stripes, belts, a hanging strap and a thigh strap with a
  pouch. She has black gloves with red, and black combat boots with red soles and laces. Her insignia is a red
  spiked skull.

`docs/CHARACTERS.md` ("Hero and Destroyer") explains how the game models follow it and where they differ.
