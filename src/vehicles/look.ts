// How a car looks beyond its colour: paint finish, rims, brake calipers and window tint (rules.ts Look, chosen in
// the showroom, kept by the authority with the car). Every option is a change to the model's own materials (the
// vehicle GLBs carry separate 'paint', 'rim', 'caliper' and 'glass' materials, scripts/vehicles/), so the car in the
// showroom and the car in the street are the same model with the same settings.
import * as T from 'three';
import { cleanLook, type Look } from '../conflict/rules';

/** Paint: metalness, roughness, clearcoat, pearl (iridescence). Gloss is the model's own paint. */
const FIN = [
  { m: 0.45, r: 0.3, cc: 1, ir: 0 }, // gloss
  { m: 0.82, r: 0.26, cc: 1, ir: 0 }, // metallic
  { m: 0.15, r: 0.72, cc: 0, ir: 0 }, // matte
  { m: 0.35, r: 0.24, cc: 1, ir: 0.85 }, // pearl
];
/** Rims: colour (linear), metalness, roughness. Silver is the model's own. */
const RIM = [
  { c: [0.62, 0.63, 0.65], m: 0.9, r: 0.28 },
  { c: [0.16, 0.17, 0.18], m: 0.9, r: 0.32 },
  { c: [0.025, 0.025, 0.028], m: 0.35, r: 0.55 },
  { c: [0.42, 0.27, 0.11], m: 0.95, r: 0.3 },
];
/** Calipers (sRGB hex). Grey is the model's own. */
const CAL = [null, 0xb3121a, 0xe3b400, 0x1d4fd6];
/** Window tint: opacity and tint colour (linear). Clear is the model's own. */
const TINT = [
  { o: 0.62, c: [0.02, 0.025, 0.03] },
  { o: 0.78, c: [0.012, 0.014, 0.016] },
  { o: 0.9, c: [0.004, 0.005, 0.006] },
];
const CAL0 = new T.Color().setRGB(0.06, 0.06, 0.065);

/** Apply a look to one car's own (cloned) materials. Police cars keep their livery paint and stock wheels. */
export function applyLook(mats: Record<string, T.MeshStandardMaterial>, look: Look | undefined, color: number | null, police = false) {
  const l = cleanLook(look);
  const paint = mats.paint as T.MeshPhysicalMaterial | undefined;
  if (paint && !police) {
    if (color !== null && color >= 0) paint.color.setHex(color);
    const f = FIN[l.fin!];
    paint.metalness = f.m;
    paint.roughness = f.r;
    if ((paint as any).isMeshPhysicalMaterial) {
      paint.clearcoat = f.cc;
      paint.clearcoatRoughness = 0.04;
      // iridescence adds a shader variant: only switched on for pearl
      paint.iridescence = f.ir;
      paint.iridescenceIOR = 1.6;
      paint.iridescenceThicknessRange = [220, 620];
    }
  }
  if (police) return;
  const rim = mats.rim;
  if (rim) {
    const r = RIM[l.rim!];
    rim.color.setRGB(r.c[0], r.c[1], r.c[2]);
    rim.metalness = r.m;
    rim.roughness = r.r;
  }
  const cal = mats.caliper;
  if (cal) {
    const c = CAL[l.cal!];
    if (c === null) cal.color.copy(CAL0);
    else cal.color.setHex(c);
  }
  const g = mats.glass;
  if (g) {
    const t = TINT[l.tint!];
    g.opacity = t.o;
    g.color.setRGB(t.c[0], t.c[1], t.c[2]);
  }
}
/** Swatch colours for the showroom's option chips (sRGB hex). */
export const RIM_SWATCH = [0xb4b7bc, 0x4a4d52, 0x141416, 0x8a5a2b];
export const CAL_SWATCH = [0x3a3a3e, 0xb3121a, 0xe3b400, 0x1d4fd6];
export const TINT_SWATCH = [0x7d8a96, 0x3c444c, 0x121518];
