import * as THREE from 'three';
import { clamp, createRng, tileableFbm } from './prng';
import { MaterialLibrary, MissionStage } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  options: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    clamp?: boolean;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (options.clamp) {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  } else {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates weathered elastomeric/concrete rooftop deck PBR maps
 * with expansion seams, tar patches, aggregate grit, and organic rain dampness.
 */
function buildRoofDeckMaps(size: number, anisotropy: number) {
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  const rng = createRng(104729);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const macro = tileableFbm(u, v, 4, 4, 11);
      const mid = tileableFbm(u, v, 12, 3, 29);
      const fine = tileableFbm(u, v, 36, 2, 53);
      const grit = rng();

      // Organic dampness / rain puddle mask (smooth transitions)
      const wetField = tileableFbm(u + 0.13, v + 0.41, 3, 4, 71);
      const wetness = clamp((wetField - 0.56) * 5.2, 0, 1);

      // Base slate-charcoal weathered rooftop concrete/membrane
      let base = 68 + (macro - 0.5) * 26 + (mid - 0.5) * 16 + (fine - 0.5) * 10 + (grit - 0.5) * 8;
      // Subtle warm/cool mineral variation
      let r = base + (macro - 0.5) * 5;
      let g = base + 1;
      let b = base + 4 - (mid - 0.5) * 3;

      // Slight tar soot blotches
      const grime = clamp((tileableFbm(u, v, 6, 3, 97) - 0.63) * 3.0, 0, 0.45);
      r *= 1 - grime;
      g *= 1 - grime * 0.98;
      b *= 1 - grime * 0.94;

      // Wet areas darken significantly & flatten bump
      const darkFactor = 1 - wetness * 0.48;
      r *= darkFactor;
      g *= darkFactor * 0.99;
      b *= darkFactor * 1.03;

      // Roughness: dry matte ~0.86, damp ~0.42, wet puddle ~0.08
      let rough = 218 + (mid - 0.5) * 28 + (grit - 0.5) * 14;
      rough = rough * (1 - wetness) + 20 * wetness;

      // Bump height
      let h = 128 + (mid - 0.5) * 44 + (fine - 0.5) * 48 + (grit - 0.5) * 34;
      h = h * (1 - wetness * 0.85) + 122 * (wetness * 0.85);

      aImg.data[idx] = clamp(r, 12, 230);
      aImg.data[idx + 1] = clamp(g, 12, 230);
      aImg.data[idx + 2] = clamp(b, 14, 235);
      aImg.data[idx + 3] = 255;

      const rv = clamp(rough, 14, 248);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const hv = clamp(h, 0, 255);
      bImg.data[idx] = hv;
      bImg.data[idx + 1] = hv;
      bImg.data[idx + 2] = hv;
      bImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Expansion joint grid lines (4x4 slabs per tile)
  const cells = 4;
  const step = size / cells;
  for (let i = 0; i < cells; i++) {
    const pos = Math.round(i * step);
    // Subtle slab tone shift
    for (let j = 0; j < cells; j++) {
      const shade = (rng() - 0.5) * 14;
      aCtx.fillStyle = shade > 0 ? `rgba(180,185,192,${shade / 255})` : `rgba(10,12,16,${-shade / 255})`;
      aCtx.fillRect(i * step, j * step, step, step);
    }

    // Joint sealant groove
    aCtx.fillStyle = 'rgba(18, 20, 24, 0.78)';
    aCtx.fillRect(pos, 0, 3, size);
    aCtx.fillRect(0, pos, size, 3);
    // Slightly glossy tar edge
    rCtx.fillStyle = 'rgba(70, 70, 70, 0.55)';
    rCtx.fillRect(pos - 1, 0, 5, size);
    rCtx.fillRect(0, pos - 1, size, 5);
    // Recessed bump groove
    bCtx.fillStyle = 'rgba(28, 28, 28, 0.9)';
    bCtx.fillRect(pos, 0, 3, size);
    bCtx.fillRect(0, pos, size, 3);
  }

  // Realistic tar repair patches
  for (let p = 0; p < 5; p++) {
    const px = rng() * (size - 80);
    const py = rng() * (size - 80);
    const pw = 28 + rng() * 58;
    const ph = 18 + rng() * 44;
    aCtx.fillStyle = `rgba(26, 28, 32, ${0.32 + rng() * 0.22})`;
    aCtx.fillRect(px, py, pw, ph);
    aCtx.strokeStyle = 'rgba(16, 17, 20, 0.55)';
    aCtx.lineWidth = 2;
    aCtx.strokeRect(px, py, pw, ph);
    rCtx.fillStyle = 'rgba(105, 105, 105, 0.5)';
    rCtx.fillRect(px, py, pw, ph);
    bCtx.strokeStyle = 'rgba(175, 175, 175, 0.5)';
    bCtx.strokeRect(px, py, pw, ph);
  }

  // Fine hairline cracks
  aCtx.strokeStyle = 'rgba(15, 16, 18, 0.48)';
  bCtx.strokeStyle = 'rgba(35, 35, 35, 0.65)';
  for (let c = 0; c < 6; c++) {
    let cx = rng() * size;
    let cy = rng() * size;
    let ang = rng() * Math.PI * 2;
    aCtx.beginPath();
    bCtx.beginPath();
    aCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    aCtx.lineWidth = 1;
    bCtx.lineWidth = 1.2;
    for (let s = 0; s < 14; s++) {
      ang += (rng() - 0.5) * 0.85;
      cx += Math.cos(ang) * (6 + rng() * 9);
      cy += Math.sin(ang) * (6 + rng() * 9);
      aCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    aCtx.stroke();
    bCtx.stroke();
  }

  return {
    map: finalizeTexture(albedoC, anisotropy, { srgb: true, repeatX: 5.2, repeatY: 4.1 }),
    roughnessMap: finalizeTexture(roughC, anisotropy, { srgb: false, repeatX: 5.2, repeatY: 4.1 }),
    bumpMap: finalizeTexture(bumpC, anisotropy, { srgb: false, repeatX: 5.2, repeatY: 4.1 }),
  };
}

/**
 * Generates poured architectural concrete with tie holes and vertical rain streaks.
 */
function buildConcreteMaps(size: number, anisotropy: number, baseTone = 108, seed = 2021) {
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rng = createRng(seed);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const macro = tileableFbm(u, v, 3, 4, seed + 1);
      const streak = tileableNoise2D(u * 28, v * 3, 28, 3, seed + 17);
      const fine = tileableFbm(u, v, 24, 2, seed + 33);
      const speck = rng();

      // Stronger water staining near top & bottom
      const edgeStain = Math.pow(Math.max(0, 1 - v * 2.2), 1.8) * 0.34 + Math.pow(Math.max(0, v * 2.0 - 1.25), 2) * 0.28;
      const drip = clamp((streak - 0.45) * 0.55, 0, 0.35) * (0.4 + edgeStain * 2.1);

      let lum = baseTone + (macro - 0.5) * 28 + (fine - 0.5) * 14 + (speck - 0.5) * 9;
      lum *= 1 - drip - edgeStain * 0.45;

      const r = lum + 3 + (macro - 0.5) * 4;
      const g = lum + 1;
      const b = lum - 2;

      aImg.data[idx] = clamp(r, 18, 225);
      aImg.data[idx + 1] = clamp(g, 18, 225);
      aImg.data[idx + 2] = clamp(b, 18, 225);
      aImg.data[idx + 3] = 255;

      const rv = clamp(210 - drip * 95 + (fine - 0.5) * 32, 95, 248);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const hv = clamp(128 + (fine - 0.5) * 58 + (speck - 0.5) * 38, 10, 245);
      bImg.data[idx] = hv;
      bImg.data[idx + 1] = hv;
      bImg.data[idx + 2] = hv;
      bImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Formwork panel lines & tie-rod cone holes
  const cols = 2;
  const rows = 2;
  const cw = size / cols;
  const ch = size / rows;
  aCtx.strokeStyle = 'rgba(28, 30, 34, 0.35)';
  bCtx.strokeStyle = 'rgba(60, 60, 60, 0.55)';
  aCtx.lineWidth = 2;
  bCtx.lineWidth = 2;
  for (let i = 0; i < cols; i++) {
    aCtx.beginPath();
    aCtx.moveTo(i * cw, 0);
    aCtx.lineTo(i * cw, size);
    aCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(i * cw, 0);
    bCtx.lineTo(i * cw, size);
    bCtx.stroke();
  }
  for (let j = 0; j < rows; j++) {
    aCtx.beginPath();
    aCtx.moveTo(0, j * ch);
    aCtx.lineTo(size, j * ch);
    aCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, j * ch);
    bCtx.lineTo(size, j * ch);
    bCtx.stroke();
  }

  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const pts = [
        [i * cw + cw * 0.22, j * ch + ch * 0.25],
        [i * cw + cw * 0.78, j * ch + ch * 0.25],
        [i * cw + cw * 0.22, j * ch + ch * 0.75],
        [i * cw + cw * 0.78, j * ch + ch * 0.75],
      ];
      for (const [hx, hy] of pts) {
        aCtx.fillStyle = 'rgba(24, 24, 26, 0.55)';
        aCtx.beginPath();
        aCtx.arc(hx, hy, 4, 0, Math.PI * 2);
        aCtx.fill();
        // Tiny rust/drip smear underneath tie hole
        const grad = aCtx.createLinearGradient(hx, hy, hx, hy + 26);
        grad.addColorStop(0, 'rgba(54, 42, 32, 0.34)');
        grad.addColorStop(1, 'rgba(54, 42, 32, 0)');
        aCtx.fillStyle = grad;
        aCtx.fillRect(hx - 2.5, hy, 5, 26);

        bCtx.fillStyle = 'rgba(25, 25, 25, 0.8)';
        bCtx.beginPath();
        bCtx.arc(hx, hy, 4, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  return {
    map: finalizeTexture(albedoC, anisotropy, { srgb: true, repeatX: 2, repeatY: 1 }),
    roughnessMap: finalizeTexture(roughC, anisotropy, { srgb: false, repeatX: 2, repeatY: 1 }),
    bumpMap: finalizeTexture(bumpC, anisotropy, { srgb: false, repeatX: 2, repeatY: 1 }),
  };
}

/**
 * Tileable 2D value noise helper mirrored cleanly from prng for streak sampling.
 */
function tileableNoise2D(x: number, y: number, px: number, py: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const h = (ix: number, iy: number) => {
    const a = ((ix % px) + px) % px;
    const b = ((iy % py) + py) % py;
    let n = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(seed, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const x0 = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u;
  const x1 = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u;
  return x0 + (x1 - x0) * v;
}

/**
 * Weathered galvanized sheet metal with riveted panel seams and rust streaks.
 */
function buildGalvanizedMaps(size: number, anisotropy: number, tint = 158, panelize = true) {
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rng = createRng(8812 + tint);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const spangle = tileableFbm(u, v, 14, 3, 401);
      const streak = tileableNoise2D(u * 40, v * 5, 40, 5, 409);
      const patina = tileableFbm(u, v, 5, 3, 419);
      const brush = (rng() - 0.5) * 6;

      let val = tint + (spangle - 0.5) * 24 + (streak - 0.5) * 14 + (patina - 0.5) * 22 + brush;
      const rustMask = clamp((patina - 0.69) * 4.5, 0, 0.55);

      const r = val * (1 - rustMask) + 118 * rustMask;
      const g = (val + 2) * (1 - rustMask) + 74 * rustMask;
      const b = (val + 6) * (1 - rustMask) + 48 * rustMask;

      aImg.data[idx] = clamp(r, 25, 235);
      aImg.data[idx + 1] = clamp(g, 25, 235);
      aImg.data[idx + 2] = clamp(b, 28, 240);
      aImg.data[idx + 3] = 255;

      const rv = clamp(102 + (spangle - 0.5) * 48 + rustMask * 125 + (patina - 0.5) * 35, 52, 238);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const hv = clamp(128 + (spangle - 0.5) * 20 + rustMask * 32, 60, 210);
      bImg.data[idx] = hv;
      bImg.data[idx + 1] = hv;
      bImg.data[idx + 2] = hv;
      bImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  if (panelize) {
    const step = size / 2;
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        const px = i * step;
        const py = j * step;
        aCtx.strokeStyle = 'rgba(26, 30, 36, 0.55)';
        aCtx.lineWidth = 2;
        aCtx.strokeRect(px + 2, py + 2, step - 4, step - 4);
        aCtx.strokeStyle = 'rgba(225, 232, 240, 0.2)';
        aCtx.lineWidth = 1;
        aCtx.strokeRect(px + 4, py + 4, step - 8, step - 8);

        bCtx.strokeStyle = 'rgba(35, 35, 35, 0.85)';
        bCtx.lineWidth = 3;
        bCtx.strokeRect(px + 2, py + 2, step - 4, step - 4);

        // Rivets along edges
        for (let k = 1; k <= 3; k++) {
          const t = (k / 4) * step;
          const rivets = [
            [px + t, py + 10],
            [px + t, py + step - 10],
            [px + 10, py + t],
            [px + step - 10, py + t],
          ];
          for (const [rx, ry] of rivets) {
            aCtx.fillStyle = 'rgba(42, 46, 52, 0.65)';
            aCtx.beginPath();
            aCtx.arc(rx, ry, 2.3, 0, Math.PI * 2);
            aCtx.fill();
            bCtx.fillStyle = 'rgba(230, 230, 230, 0.9)';
            bCtx.beginPath();
            bCtx.arc(rx, ry, 2.4, 0, Math.PI * 2);
            bCtx.fill();

            if (rng() > 0.65) {
              const g = aCtx.createLinearGradient(rx, ry, rx, ry + 18);
              g.addColorStop(0, 'rgba(92, 58, 36, 0.35)');
              g.addColorStop(1, 'rgba(92, 58, 36, 0)');
              aCtx.fillStyle = g;
              aCtx.fillRect(rx - 1.5, ry, 3, 18);
            }
          }
        }
      }
    }
  }

  return {
    map: finalizeTexture(albedoC, anisotropy, { srgb: true, repeatX: 1, repeatY: 1 }),
    roughnessMap: finalizeTexture(roughC, anisotropy, { srgb: false, repeatX: 1, repeatY: 1 }),
    bumpMap: finalizeTexture(bumpC, anisotropy, { srgb: false, repeatX: 1, repeatY: 1 }),
  };
}

/**
 * Horizontal HVAC intake louvers.
 */
function buildLouverMaps(size: number, anisotropy: number) {
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  const slats = 16;
  const sh = size / slats;
  for (let i = 0; i < slats; i++) {
    const y = i * sh;
    const g = aCtx.createLinearGradient(0, y, 0, y + sh);
    g.addColorStop(0.0, '#101419');
    g.addColorStop(0.28, '#14191f');
    g.addColorStop(0.38, '#535c66');
    g.addColorStop(0.72, '#3a424b');
    g.addColorStop(1.0, '#181c22');
    aCtx.fillStyle = g;
    aCtx.fillRect(0, y, size, sh);

    const bg = bCtx.createLinearGradient(0, y, 0, y + sh);
    bg.addColorStop(0.0, '#111111');
    bg.addColorStop(0.32, '#181818');
    bg.addColorStop(0.42, '#f0f0f0');
    bg.addColorStop(0.95, '#666666');
    bg.addColorStop(1.0, '#151515');
    bCtx.fillStyle = bg;
    bCtx.fillRect(0, y, size, sh);
  }
  // Vertical louver mullions
  aCtx.fillStyle = 'rgba(65, 72, 80, 0.9)';
  bCtx.fillStyle = '#dcdcdc';
  aCtx.fillRect(size * 0.33 - 2, 0, 4, size);
  aCtx.fillRect(size * 0.67 - 2, 0, 4, size);
  bCtx.fillRect(size * 0.33 - 2, 0, 4, size);
  bCtx.fillRect(size * 0.67 - 2, 0, 4, size);

  return {
    map: finalizeTexture(albedoC, anisotropy, { srgb: true }),
    bumpMap: finalizeTexture(bumpC, anisotropy, { srgb: false }),
  };
}

/**
 * Industrial diamond-plate metal tread for walkable catwalk.
 */
function buildDiamondPlateMaps(size: number, anisotropy: number) {
  const [albedoC, aCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);

  aCtx.fillStyle = '#5f6770';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#a8a8a8';
  rCtx.fillRect(0, 0, size, size);

  const step = 32;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const alt = ((x / step + y / step) & 1) === 0;
      const cx = x + step / 2;
      const cy = y + step / 2;
      const drawLug = (ctx: CanvasRenderingContext2D, color: string, rx: number, ry: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(alt ? Math.PI / 4 : -Math.PI / 4);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawLug(aCtx, '#8b95a0', 9, 2.8);
      drawLug(bCtx, '#f5f5f5', 9, 2.8);
      drawLug(rCtx, '#565656', 9, 2.8);
    }
  }

  return {
    map: finalizeTexture(albedoC, anisotropy, { srgb: true, repeatX: 2.5, repeatY: 2.5 }),
    bumpMap: finalizeTexture(bumpC, anisotropy, { srgb: false, repeatX: 2.5, repeatY: 2.5 }),
    roughnessMap: finalizeTexture(roughC, anisotropy, { srgb: false, repeatX: 2.5, repeatY: 2.5 }),
  };
}

/**
 * Circular condenser wire fan guard grille texture (alpha).
 */
function buildFanGrilleTexture(size: number, anisotropy: number) {
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.48;

  ctx.strokeStyle = '#24292f';
  ctx.lineWidth = 4;
  for (let i = 1; i <= 7; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, (maxR * i) / 7, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 5;
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * maxR, cy + Math.sin(ang) * maxR);
    ctx.stroke();
  }
  ctx.fillStyle = '#1e2328';
  ctx.beginPath();
  ctx.arc(cx, cy, maxR * 0.14, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTexture(c, anisotropy, { srgb: true, clamp: true });
}

/**
 * Weathered diagonal hazard stripe texture.
 */
function buildHazardStripeTexture(size: number, anisotropy: number) {
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#c89624';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#1b1d20';
  const stripeW = size / 8;
  for (let i = -size; i < size * 2; i += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + stripeW, 0);
    ctx.lineTo(i + stripeW - size, size);
    ctx.lineTo(i - size, size);
    ctx.closePath();
    ctx.fill();
  }
  // Scuffs & weathering
  const rng = createRng(993);
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(30,32,35,0.28)' : 'rgba(180,175,165,0.16)';
    ctx.fillRect(rng() * size, rng() * size, 2 + rng() * 14, 1 + rng() * 4);
  }
  return finalizeTexture(c, anisotropy, { srgb: true, repeatX: 3, repeatY: 1 });
}

/**
 * Weathered tactical extraction helipad ("H" / LZ-04) painted decal.
 */
function buildHelipadTexture(size: number, anisotropy: number) {
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;

  // Faint dark circular asphalt/rubberized pad base
  const padGrad = ctx.createRadialGradient(cx, cy, size * 0.1, cx, cy, size * 0.49);
  padGrad.addColorStop(0, 'rgba(20, 23, 28, 0.58)');
  padGrad.addColorStop(0.86, 'rgba(20, 23, 28, 0.48)');
  padGrad.addColorStop(1, 'rgba(20, 23, 28, 0)');
  ctx.fillStyle = padGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
  ctx.fill();

  // Outer dashed safety ring (muted tactical amber-yellow)
  ctx.strokeStyle = 'rgba(214, 166, 62, 0.82)';
  ctx.lineWidth = 14;
  ctx.setLineDash([42, 22]);
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.42, 0, Math.PI * 2);
  ctx.stroke();

  // Inner thin weathered white ring
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(212, 218, 224, 0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.35, 0, Math.PI * 2);
  ctx.stroke();

  // Corner orientation chevrons
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * size * 0.46, cy + Math.sin(a) * size * 0.46);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(214, 166, 62, 0.78)';
    ctx.fillRect(-6, -18, 12, 36);
    ctx.restore();
  }

  // Stencil H
  ctx.fillStyle = 'rgba(224, 228, 232, 0.82)';
  const hw = size * 0.058;
  const hh = size * 0.34;
  const gap = size * 0.095;
  ctx.fillRect(cx - gap - hw, cy - hh / 2, hw, hh);
  ctx.fillRect(cx + gap, cy - hh / 2, hw, hh);
  ctx.fillRect(cx - gap, cy - hw / 2, gap * 2, hw);

  // Small stencil code
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(214, 166, 62, 0.76)';
  ctx.fillText('LZ-04', cx, cy + size * 0.27);
  ctx.font = '600 18px monospace';
  ctx.fillStyle = 'rgba(205, 212, 220, 0.6)';
  ctx.fillText('EXTRACT // MAX 6T', cx, cy - size * 0.24);

  // Weathering scuffs & paint chips (erase speckles via destination-out)
  ctx.globalCompositeOperation = 'destination-out';
  const rng = createRng(7711);
  for (let i = 0; i < 460; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.12 + rng() * 0.42})`;
    ctx.beginPath();
    ctx.ellipse(
      rng() * size,
      rng() * size,
      1.5 + rng() * 14,
      1 + rng() * 5,
      rng() * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  return finalizeTexture(c, anisotropy, { srgb: true, clamp: true });
}

/**
 * Industrial signage canvas helper.
 */
function buildSignTexture(
  headerBg: string,
  headerText: string,
  bodyLine1: string,
  bodyLine2: string,
  anisotropy: number,
) {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#d4d6d8';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#22262a';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 120);

  ctx.fillStyle = headerBg;
  ctx.fillRect(10, 10, 236, 44);

  ctx.fillStyle = headerBg === '#d4a024' ? '#16181a' : '#f1f5f9';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(headerText, 128, 33);

  ctx.fillStyle = '#181c20';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(bodyLine1, 128, 78);
  ctx.font = '600 15px monospace';
  ctx.fillText(bodyLine2, 128, 102);

  // Subtle grime
  const rng = createRng(headerText.length * 131);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(45, 38, 30, ${0.06 + rng() * 0.14})`;
    ctx.fillRect(rng() * 256, rng() * 128, 2 + rng() * 16, 1 + rng() * 4);
  }
  return finalizeTexture(c, anisotropy, { srgb: true, clamp: true });
}

/**
 * Radial puddle feather alpha map for organic reflective puddles.
 */
function buildPuddleAlphaTexture(size: number, anisotropy: number) {
  const [c, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 2 - 1;
      const dist = Math.sqrt(nx * nx + ny * ny);
      const warp = tileableFbm(x / size, y / size, 4, 3, 613) - 0.5;
      const alpha = clamp((0.76 - (dist + warp * 0.36)) * 3.8, 0, 1);
      const idx = (y * size + x) * 4;
      img.data[idx] = 24;
      img.data[idx + 1] = 28;
      img.data[idx + 2] = 34;
      img.data[idx + 3] = Math.round(alpha * 210);
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(c, anisotropy, { srgb: true, clamp: true });
}

/**
 * Soft radial additive glow & wispy smoke puff textures for particles & beacons.
 */
function buildSoftGlowTexture(size: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.14)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSmokePuffTexture(size: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 2 - 1;
      const d = Math.sqrt(nx * nx + ny * ny);
      const n = tileableFbm(x / size, y / size, 5, 3, 919);
      const a = clamp((1 - d - (n - 0.5) * 0.42), 0, 1);
      const soft = a * a * (0.65 + n * 0.35);
      const idx = (y * size + x) * 4;
      img.data[idx] = 225;
      img.data[idx + 1] = 232;
      img.data[idx + 2] = 240;
      img.data[idx + 3] = Math.round(clamp(soft, 0, 1) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Skyscraper facade PBR + emissive dusk office window maps.
 */
function buildSkyscraperFacade(
  anisotropy: number,
  seed: number,
  variant: {
    frameColor: string;
    spandrelColor: string;
    glassColor: string;
    cols: number;
    rows: number;
    litChance: number;
    warmBias: number;
    metalness: number;
  },
): THREE.MeshStandardMaterial {
  const w = 512;
  const h = 512;
  const [aC, aCtx] = makeCanvas(w, h);
  const [eC, eCtx] = makeCanvas(w, h);
  const [rC, rCtx] = makeCanvas(w, h);
  const rng = createRng(seed);

  aCtx.fillStyle = variant.frameColor;
  aCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#c8c8c8'; // matte mullions/spandrels
  rCtx.fillRect(0, 0, w, h);

  const cw = w / variant.cols;
  const ch = h / variant.rows;

  for (let row = 0; row < variant.rows; row++) {
    // Spandrel horizontal band between floors
    aCtx.fillStyle = variant.spandrelColor;
    aCtx.fillRect(0, row * ch + ch * 0.72, w, ch * 0.28);

    const floorActivity = rng() > 0.32 ? 1 : 0.2;
    let streakLit = false;

    for (let col = 0; col < variant.cols; col++) {
      const wx = col * cw + 2.5;
      const wy = row * ch + 2.5;
      const ww = cw - 5;
      const wh = ch * 0.68;

      // Reflective dark exterior glass
      const tintShift = Math.floor((rng() - 0.5) * 14);
      aCtx.fillStyle = variant.glassColor;
      aCtx.fillRect(wx, wy, ww, wh);
      if (tintShift !== 0) {
        aCtx.fillStyle = tintShift > 0 ? `rgba(180,200,225,${tintShift / 180})` : `rgba(8,12,20,${-tintShift / 140})`;
        aCtx.fillRect(wx, wy, ww, wh);
      }

      // Glossy glass roughness
      rCtx.fillStyle = `rgb(${38 + Math.floor(rng() * 35)}, ${38 + Math.floor(rng() * 35)}, ${38 + Math.floor(rng() * 35)})`;
      rCtx.fillRect(wx, wy, ww, wh);

      // Cluster office lights realistically across neighboring bays
      const baseChance: number = streakLit ? 0.55 : variant.litChance;
      const chance: number = baseChance * floorActivity;
      const isLit: boolean = rng() < chance;
      streakLit = isLit;

      if (isLit) {
        const isWarm = rng() < variant.warmBias;
        const brightness = 0.42 + rng() * 0.58;
        let er: number;
        let eg: number;
        let eb: number;
        if (isWarm) {
          // Warm tungsten / soft amber office glow
          er = Math.round(255 * brightness);
          eg = Math.round((196 + rng() * 32) * brightness);
          eb = Math.round((125 + rng() * 35) * brightness);
        } else {
          // Cool neutral / daylight fluorescent office
          er = Math.round((178 + rng() * 30) * brightness);
          eg = Math.round((210 + rng() * 28) * brightness);
          eb = Math.round(240 * brightness);
        }
        eCtx.fillStyle = `rgb(${er},${eg},${eb})`;
        // Partial blinds on some windows
        const blindFrac = rng() > 0.62 ? 0.25 + rng() * 0.35 : 0;
        eCtx.fillRect(wx, wy + wh * blindFrac, ww, wh * (1 - blindFrac));
        // Subtle gradient toward ceiling light fixture
        const fg = eCtx.createLinearGradient(0, wy, 0, wy + wh);
        fg.addColorStop(0, 'rgba(255,255,255,0.22)');
        fg.addColorStop(1, 'rgba(0,0,0,0.35)');
        eCtx.fillStyle = fg;
        eCtx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  return new THREE.MeshStandardMaterial({
    name: `MAT_CityFacade_${seed}`,
    map: finalizeTexture(aC, anisotropy, { srgb: true, repeatX: 1.5, repeatY: 2.8 }),
    emissiveMap: finalizeTexture(eC, anisotropy, { srgb: true, repeatX: 1.5, repeatY: 2.8 }),
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.96,
    roughnessMap: finalizeTexture(rC, anisotropy, { srgb: false, repeatX: 1.5, repeatY: 2.8 }),
    roughness: 1.0,
    metalness: variant.metalness,
  });
}

/**
 * Redraws the live Signal Terminal ruggedized LCD screen.
 */
export function updateTerminalScreenCanvas(
  canvas: HTMLCanvasElement,
  texture: THREE.CanvasTexture,
  stage: MissionStage,
  progress: number,
  time: number,
  intelFound: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#071318';
  ctx.fillRect(0, 0, w, h);

  // Subtle scanlines & grid
  ctx.strokeStyle = 'rgba(56, 212, 200, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const accent =
    stage === 'terminal'
      ? progress > 0
        ? '#f5b041'
        : '#38d4c8'
      : stage === 'acquire'
        ? '#f59e0b'
        : '#34d399';

  // Header bar
  ctx.fillStyle = accent;
  ctx.fillRect(10, 10, w - 20, 26);
  ctx.fillStyle = '#061015';
  ctx.font = 'bold 14px monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText('SATCOM RELAY // NODE-07', 18, 23);

  // Status badge
  ctx.fillStyle = accent;
  ctx.font = 'bold 18px monospace';
  const statusText =
    stage === 'terminal'
      ? progress > 0
        ? `DECRYPTING ${Math.round(progress * 100)}%`
        : 'AWAITING HANDSHAKE'
      : stage === 'acquire'
        ? 'TARGET COORDS LOCKED'
        : 'LZ-04 EXTRACTION OPEN';
  ctx.fillText(statusText, 16, 62);

  // Animated waveform box
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.strokeRect(16, 82, w - 32, 68);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x < w - 36; x += 3) {
    const t = x * 0.06 + time * (progress > 0 ? 9 : 3.2);
    const amp = stage === 'terminal' && progress === 0 ? 12 : 22;
    const env = Math.sin((x / (w - 36)) * Math.PI);
    const y = 116 + (Math.sin(t) * 0.65 + Math.sin(t * 2.7) * 0.35) * amp * env;
    if (x === 0) ctx.moveTo(18 + x, y);
    else ctx.lineTo(18 + x, y);
  }
  ctx.stroke();

  // Decryption progress bar
  if (stage === 'terminal' && progress > 0) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(16, 164, w - 32, 18);
    ctx.fillStyle = accent;
    ctx.fillRect(18, 166, (w - 36) * clamp(progress, 0, 1), 14);
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px monospace';
    ctx.fillText(`FREQ: 14.285 GHz   SIG: -48 dBm`, 16, 174);
  }

  // Telemetry footer
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '12px monospace';
  if (stage === 'terminal') {
    ctx.fillText('KEY: [PRESS E TO SYNC]', 16, 204);
    ctx.fillText(`INTEL CACHE: ${intelFound}/3`, 16, 224);
  } else {
    ctx.fillText('TGT: 016° NNE // 80.2m +11m', 16, 204);
    ctx.fillText(stage === 'acquire' ? 'OPTIC: DESIGNATE DISH' : 'STATUS: EVAC INBOUND', 16, 224);
  }

  // Blinking indicator dot
  if (Math.sin(time * 5) > -0.2) {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(w - 24, 214, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  texture.needsUpdate = true;
}

/**
 * Builds the complete shared PBR material library.
 */
export function createMaterialLibrary(maxAnisotropy: number): MaterialLibrary {
  const aniso = Math.min(maxAnisotropy || 4, 8);
  const trackedTextures: THREE.Texture[] = [];
  const trackedMaterials: THREE.Material[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMaterials.push(m);
    const std = m as unknown as Record<string, unknown>;
    for (const k of ['map', 'roughnessMap', 'bumpMap', 'emissiveMap', 'alphaMap']) {
      if (std[k] instanceof THREE.Texture) trackedTextures.push(std[k] as THREE.Texture);
    }
    return m;
  };

  const roofMaps = buildRoofDeckMaps(512, aniso);
  const concreteMaps = buildConcreteMaps(512, aniso, 114, 2021);
  const concreteDarkMaps = buildConcreteMaps(256, aniso, 76, 3037);
  const galvMaps = buildGalvanizedMaps(512, aniso, 152, true);
  const galvDuctMaps = buildGalvanizedMaps(256, aniso, 166, false);
  const louverMaps = buildLouverMaps(256, aniso);
  const diamondMaps = buildDiamondPlateMaps(256, aniso);
  const fanGrilleTex = buildFanGrilleTexture(256, aniso);
  const hazardTex = buildHazardStripeTexture(256, aniso);
  const helipadTex = buildHelipadTexture(512, aniso);
  const puddleTex = buildPuddleAlphaTexture(256, aniso);
  const softGlowTexture = buildSoftGlowTexture(128);
  const smokePuffTexture = buildSmokePuffTexture(128);
  trackedTextures.push(softGlowTexture, smokePuffTexture);

  // Windsock alternating orange/white stripe canvas
  const [wsC, wsCtx] = makeCanvas(256, 64);
  for (let i = 0; i < 5; i++) {
    wsCtx.fillStyle = i % 2 === 0 ? '#d8572a' : '#d7dce0';
    wsCtx.fillRect((i * 256) / 5, 0, 256 / 5 + 1, 64);
  }
  const windsockTex = finalizeTexture(wsC, aniso, { srgb: true, clamp: true });

  // Dynamic signal terminal screen
  const [termC] = makeCanvas(320, 240);
  const termTex = new THREE.CanvasTexture(termC);
  termTex.colorSpace = THREE.SRGBColorSpace;
  termTex.anisotropy = aniso;
  updateTerminalScreenCanvas(termC, termTex, 'terminal', 0, 0, 0);

  // Skylight frosted wired glass texture
  const [skC, skCtx] = makeCanvas(256, 256);
  skCtx.fillStyle = '#334857';
  skCtx.fillRect(0, 0, 256, 256);
  skCtx.strokeStyle = 'rgba(20, 28, 36, 0.35)';
  skCtx.lineWidth = 1;
  for (let i = 0; i < 256; i += 16) {
    skCtx.beginPath();
    skCtx.moveTo(i, 0);
    skCtx.lineTo(i, 256);
    skCtx.stroke();
    skCtx.beginPath();
    skCtx.moveTo(0, i);
    skCtx.lineTo(256, i);
    skCtx.stroke();
  }
  // Dust vignette along skylight edges
  const skG = skCtx.createRadialGradient(128, 128, 36, 128, 128, 165);
  skG.addColorStop(0, 'rgba(215, 200, 175, 0.16)');
  skG.addColorStop(1, 'rgba(28, 26, 24, 0.58)');
  skCtx.fillStyle = skG;
  skCtx.fillRect(0, 0, 256, 256);
  const skylightTex = finalizeTexture(skC, aniso, { srgb: true });

  const cityFacades = [
    trackMat(
      buildSkyscraperFacade(aniso, 501, {
        frameColor: '#252e3a',
        spandrelColor: '#1e2733',
        glassColor: '#2c3d50',
        cols: 12,
        rows: 16,
        litChance: 0.24,
        warmBias: 0.58,
        metalness: 0.55,
      }),
    ),
    trackMat(
      buildSkyscraperFacade(aniso, 502, {
        frameColor: '#1c2026',
        spandrelColor: '#181c22',
        glassColor: '#26313d',
        cols: 10,
        rows: 14,
        litChance: 0.2,
        warmBias: 0.72,
        metalness: 0.65,
      }),
    ),
    trackMat(
      buildSkyscraperFacade(aniso, 503, {
        frameColor: '#56524e',
        spandrelColor: '#484440',
        glassColor: '#28333f',
        cols: 8,
        rows: 12,
        litChance: 0.28,
        warmBias: 0.78,
        metalness: 0.18,
      }),
    ),
    trackMat(
      buildSkyscraperFacade(aniso, 504, {
        frameColor: '#2c3746',
        spandrelColor: '#222c39',
        glassColor: '#364d63',
        cols: 16,
        rows: 18,
        litChance: 0.22,
        warmBias: 0.45,
        metalness: 0.68,
      }),
    ),
  ];

  const lib: MaterialLibrary = {
    roofDeck: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_RoofDeck_Weathered',
        map: roofMaps.map,
        roughnessMap: roofMaps.roughnessMap,
        bumpMap: roofMaps.bumpMap,
        bumpScale: 0.025,
        roughness: 1.0,
        metalness: 0.06,
      }),
    ),
    roofDeckDark: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_RoofDeck_SubSlab',
        color: '#23272e',
        roughness: 0.9,
        metalness: 0.05,
      }),
    ),
    puddle: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_RainPuddle',
        map: puddleTex,
        transparent: true,
        opacity: 0.86,
        roughness: 0.05,
        metalness: 0.28,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    ),
    concrete: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Concrete_Architectural',
        map: concreteMaps.map,
        roughnessMap: concreteMaps.roughnessMap,
        bumpMap: concreteMaps.bumpMap,
        bumpScale: 0.028,
        roughness: 1.0,
        metalness: 0.02,
      }),
    ),
    concreteDark: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Concrete_Dark',
        map: concreteDarkMaps.map,
        roughnessMap: concreteDarkMaps.roughnessMap,
        bumpMap: concreteDarkMaps.bumpMap,
        bumpScale: 0.03,
        roughness: 1.0,
        metalness: 0.03,
      }),
    ),
    concreteCurb: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Concrete_Curb',
        color: '#66696e',
        roughness: 0.88,
        metalness: 0.04,
      }),
    ),
    galvanized: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Galvanized_Panel',
        map: galvMaps.map,
        roughnessMap: galvMaps.roughnessMap,
        bumpMap: galvMaps.bumpMap,
        bumpScale: 0.016,
        roughness: 1.0,
        metalness: 0.72,
      }),
    ),
    galvanizedDark: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Galvanized_Dark',
        color: '#5a626b',
        roughness: 0.52,
        metalness: 0.76,
      }),
    ),
    galvanizedDuct: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Galvanized_Duct',
        map: galvDuctMaps.map,
        roughnessMap: galvDuctMaps.roughnessMap,
        bumpMap: galvDuctMaps.bumpMap,
        bumpScale: 0.01,
        roughness: 1.0,
        metalness: 0.78,
      }),
    ),
    steelDark: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Steel_Dark',
        color: '#2b3036',
        roughness: 0.46,
        metalness: 0.82,
      }),
    ),
    steelPaintedOlive: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Steel_Olive',
        color: '#424a3e',
        roughness: 0.62,
        metalness: 0.25,
      }),
    ),
    steelPaintedSlate: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Steel_Slate',
        color: '#3f4954',
        roughness: 0.56,
        metalness: 0.42,
      }),
    ),
    steelDoor: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_FireDoor_Steel',
        color: '#3a424a',
        roughness: 0.54,
        metalness: 0.58,
      }),
    ),
    hazardYellow: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Safety_Yellow',
        color: '#c99726',
        roughness: 0.48,
        metalness: 0.22,
      }),
    ),
    hazardStripe: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Hazard_Stripe',
        map: hazardTex,
        roughness: 0.62,
        metalness: 0.15,
      }),
    ),
    pipeAluminum: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Pipe_InsulatedAluminum',
        color: '#a3acb5',
        roughness: 0.36,
        metalness: 0.82,
      }),
    ),
    pipeYellow: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Pipe_GasYellow',
        color: '#c69324',
        roughness: 0.44,
        metalness: 0.32,
      }),
    ),
    pipeRed: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Pipe_ValveRed',
        color: '#9b2e28',
        roughness: 0.45,
        metalness: 0.38,
      }),
    ),
    pipeBlue: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Pipe_ChilledBlue',
        color: '#335978',
        roughness: 0.46,
        metalness: 0.38,
      }),
    ),
    rubberBlack: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Rubber_Matte',
        color: '#1b1d20',
        roughness: 0.88,
        metalness: 0.05,
      }),
    ),
    louver: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_HVAC_Louver',
        map: louverMaps.map,
        bumpMap: louverMaps.bumpMap,
        bumpScale: 0.06,
        roughness: 0.58,
        metalness: 0.65,
      }),
    ),
    grate: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Steel_Grate',
        color: '#464d54',
        roughness: 0.52,
        metalness: 0.78,
      }),
    ),
    diamondPlate: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_DiamondPlate',
        map: diamondMaps.map,
        bumpMap: diamondMaps.bumpMap,
        roughnessMap: diamondMaps.roughnessMap,
        bumpScale: 0.025,
        roughness: 1.0,
        metalness: 0.74,
      }),
    ),
    skylightGlass: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Skylight_WiredGlass',
        map: skylightTex,
        color: '#6b8599',
        emissive: new THREE.Color('#d9a366'),
        emissiveIntensity: 0.22,
        roughness: 0.22,
        metalness: 0.45,
      }),
    ),
    doorVisionGlass: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Door_VisionGlass',
        color: '#ffcf96',
        emissive: new THREE.Color('#f5a652'),
        emissiveIntensity: 1.15,
        roughness: 0.2,
        metalness: 0.1,
      }),
    ),
    copingMetal: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Parapet_Coping',
        color: '#737c86',
        roughness: 0.44,
        metalness: 0.72,
      }),
    ),
    woodSpool: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Wood_Weathered',
        color: '#6e5740',
        roughness: 0.88,
        metalness: 0.02,
      }),
    ),
    coneOrange: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Safety_Cone',
        color: '#c84f22',
        roughness: 0.62,
        metalness: 0.05,
      }),
    ),
    tarpMatte: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Tactical_Tarp',
        color: '#343b36',
        roughness: 0.9,
        metalness: 0.02,
      }),
    ),
    helipadDecal: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Helipad_LZ04',
        map: helipadTex,
        transparent: true,
        roughness: 0.72,
        metalness: 0.05,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    ),
    walkwayLine: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Walkway_Stripe',
        color: '#b89444',
        transparent: true,
        opacity: 0.48,
        roughness: 0.78,
        metalness: 0.02,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    ),
    signRoofAccess: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Sign_RoofAccess',
        map: buildSignTexture('#1e3a5f', 'NOTICE', 'ROOF ACCESS A', 'AUTHORIZED ONLY', aniso),
        roughness: 0.48,
        metalness: 0.25,
      }),
    ),
    signHighVoltage: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Sign_HighVoltage',
        map: buildSignTexture('#d4a024', 'CAUTION', 'HIGH VOLTAGE', '480V 3-PHASE', aniso),
        roughness: 0.48,
        metalness: 0.25,
      }),
    ),
    signCaution: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Sign_Caution',
        map: buildSignTexture('#991b1b', 'DANGER', 'FALL HAZARD', 'KEEP CLEAR OF EDGE', aniso),
        roughness: 0.48,
        metalness: 0.25,
      }),
    ),
    fanBlade: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Fan_Blade',
        color: '#22262b',
        roughness: 0.48,
        metalness: 0.6,
      }),
    ),
    fanGrille: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Fan_Grille',
        map: fanGrilleTex,
        transparent: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.45,
        metalness: 0.75,
      }),
    ),
    copper: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Copper_Ground',
        color: '#9c6644',
        roughness: 0.42,
        metalness: 0.85,
      }),
    ),
    emissiveWarmBulb: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Emissive_WarmBulkhead',
        color: '#ffe0b2',
        emissive: new THREE.Color('#ffaa4c'),
        emissiveIntensity: 3.2,
        roughness: 0.2,
      }),
    ),
    emissiveCoolBulb: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Emissive_CoolWorklight',
        color: '#eef6ff',
        emissive: new THREE.Color('#c8e2ff'),
        emissiveIntensity: 3.6,
        roughness: 0.15,
      }),
    ),
    emissiveRedBeacon: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Emissive_RedBeacon',
        color: '#ff6b6b',
        emissive: new THREE.Color('#ff2222'),
        emissiveIntensity: 3.5,
        roughness: 0.2,
      }),
    ),
    emissiveGreenLed: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Emissive_GreenLED',
        color: '#6ee7b7',
        emissive: new THREE.Color('#10b981'),
        emissiveIntensity: 2.8,
        roughness: 0.2,
      }),
    ),
    emissiveAmberLed: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Emissive_AmberLED',
        color: '#fcd34d',
        emissive: new THREE.Color('#f59e0b'),
        emissiveIntensity: 2.5,
        roughness: 0.2,
      }),
    ),
    emissiveCyanLed: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Emissive_CyanLED',
        color: '#67e8f9',
        emissive: new THREE.Color('#22d3ee'),
        emissiveIntensity: 2.8,
        roughness: 0.2,
      }),
    ),
    windsock: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Windsock_Fabric',
        map: windsockTex,
        roughness: 0.85,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    ),
    softGlowTexture,
    smokePuffTexture,
    terminalScreen: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_SignalTerminal_Screen',
        map: termTex,
        emissiveMap: termTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 1.45,
        roughness: 0.18,
        metalness: 0.1,
      }),
    ),
    terminalScreenCanvas: termC,
    terminalScreenTexture: termTex,
    cityFacades,
    cityGlassDark: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_City_DarkGlass',
        color: '#1b2430',
        roughness: 0.22,
        metalness: 0.72,
      }),
    ),
    cityConcrete: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_City_Concrete',
        color: '#32363d',
        roughness: 0.88,
        metalness: 0.05,
      }),
    ),
    targetDishWhite: trackMat(
      new THREE.MeshStandardMaterial({
        name: 'MAT_Target_RelayDish',
        color: '#c8cfd6',
        roughness: 0.44,
        metalness: 0.24,
        side: THREE.DoubleSide,
      }),
    ),
    dispose() {
      const uniqTex = new Set(trackedTextures);
      uniqTex.forEach((t) => t.dispose());
      trackedMaterials.forEach((m) => m.dispose());
    },
  };

  return lib;
}
