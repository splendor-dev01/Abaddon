# Splash art (offline renders)

The splash (`index.html` `#loading`) uses two still images. Both are rendered offline, not at load time.

## `space-2560.webp` / `space-1600.webp`: Earth and planets

- `render.html` is a three.js page. It draws:
  - Earth: day map, city lights on the night side, a cloud layer and an atmosphere rim;
  - the Moon, Mars, Jupiter and Saturn with its rings;
  - a real star map behind them.
- `shot.cjs` screenshots it with headless Chromium:
  `node shot.cjs '<params json>' out.png`.
  The parameters used are in `DATA_SOURCES.md`.
- The page loads its textures from its own folder. Download them from the sources listed under "Splash screen" in
  `DATA_SOURCES.md`, then save them as:
  `t_day.jpg`, `t_night.jpg`, `t_clouds.jpg`, `t_stars.jpg`, `t_moon.jpg`, `t_jup.jpg`, `t_sat.jpg`, `t_mars.jpg`, `t_ring.png`.
  Two need processing first:
  - `t_night.jpg`: only the orange city lights are kept from the Black Marble image.
    Compute `clip(r - 0.95*b - 4)/255*3.2`, raise it to the power 0.85, then tint it (1, 0.78, 0.48).
  - `t_stars.jpg`: the star map with the curve `clip(1.05*v)^0.9`.
- Copy `three.module.js` and `three.core.js` from `node_modules/three/build/` into the same folder.
- The textures are not committed, because they total about 60 MB.

## `midtown-chaos-1920.webp` / `-1120.webp`: Midtown under attack

- `midtown-chaos.cjs` drives the game itself through `vite preview`. It:
  - moves to 7th Ave at W 41st St at night;
  - sets car wrecks burning and blasts going off;
  - places three Heroes and three Destroyers in a firefight;
  - sends the crowd running toward the camera.
- Every element is the game's own: the NYC Open Data buildings and the game's 3D people, guns, fire and lights.
- The shot used:
  `C='{"burns":[[18,-5],[27,7.5],[45,-3],[70,5]],"booms":[[0.2,60,6],[0.55,30,3],[0.8,42,-6]],"fov":48,"camH":1.8,"lookH":7,"back":2,"clearAll":26,"crowd":28,"c0":5,"cSpan":34,"cW":24}' N=24 KEEP=14 node midtown-chaos.cjs`.
  Frame 14 was taken, cropped to y 330–1080, and saved as WebP at quality 78.
