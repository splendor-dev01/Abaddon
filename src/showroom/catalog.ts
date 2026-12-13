// The showroom's catalogue: every car class the game has (src/vehicles/specs.ts), with the figures measured from
// the game's own driving physics (src/vehicles/ratings.json, written by scripts/vehicles/rate.ts) and the dealer's
// prices and reputation requirements (src/conflict/rules.ts). Nothing here is a typed-in performance number.
import { CLASSES, type DriveSpec } from '../vehicles/specs';
import { PRICES, REP_NEED } from '../conflict/rules';
import RATINGS from '../vehicles/ratings.json';

export type Rating = { topKmh: number; t100: number; stop100: number; latG: number };
export type Category = 'Everyday' | 'Utility' | 'Performance' | 'Service' | 'Emergency';
export type Model = {
  id: string; // class id (specs.ts)
  spec: DriveSpec;
  brand: string; // the fictional maker (the first word of the class name)
  model: string; // the rest of the name
  cat: Category;
  price: number | null; // null: not for sale
  rep: number; // driving reputation the dealer asks for
  rating: Rating;
  drive: string;
  kg: number;
  nm: number;
  note?: string;
};
const CAT: Record<string, Category> = { compact: 'Everyday', sedan: 'Everyday', suv: 'Utility', van: 'Utility', sports: 'Performance', muscle: 'Performance', taxi: 'Service', police: 'Emergency' };
const DRIVE: Record<string, string> = { fwd: 'Front-wheel drive', rwd: 'Rear-wheel drive', awd: 'All-wheel drive' };
const R = RATINGS as Record<string, Rating>;

export const MODELS: Model[] = Object.values(CLASSES).map((sp) => {
  const [brand, ...rest] = sp.name.split(' ');
  const forSale = Object.prototype.hasOwnProperty.call(PRICES, sp.id);
  return {
    id: sp.id,
    spec: sp,
    brand,
    model: rest.join(' ').replace(/^./, (c) => c.toUpperCase()),
    cat: CAT[sp.id] || 'Everyday',
    price: forSale ? PRICES[sp.id] : null,
    rep: REP_NEED[sp.id] || 0,
    rating: R[sp.id],
    drive: DRIVE[sp.drive] || sp.drive,
    kg: sp.mass,
    nm: sp.torque,
    note: forSale ? undefined : 'Police service only: not for sale',
  };
});
export const BY_ID: Record<string, Model> = Object.fromEntries(MODELS.map((m) => [m.id, m]));
export const CATEGORIES: Category[] = ['Everyday', 'Utility', 'Performance', 'Service', 'Emergency'];

/** A bar's fill (0.12..1) for a figure, against the whole catalogue's range; lower is better for times and distances. */
const range = (k: keyof Rating) => {
  const v = MODELS.map((m) => m.rating[k]).filter(Number.isFinite);
  return [Math.min(...v), Math.max(...v)];
};
const RANGES = { topKmh: range('topKmh'), t100: range('t100'), stop100: range('stop100'), latG: range('latG') };
export function bar(k: keyof Rating, v: number) {
  const [lo, hi] = RANGES[k];
  if (!Number.isFinite(v) || hi <= lo) return 0;
  const f = (v - lo) / (hi - lo);
  return 0.12 + 0.88 * (k === 't100' || k === 'stop100' ? 1 - f : f);
}
export const STATS: { k: keyof Rating; label: string; unit: string; fmt: (v: number) => string }[] = [
  { k: 'topKmh', label: 'Top speed', unit: 'km/h', fmt: (v) => String(Math.round(v)) },
  { k: 't100', label: '0–100 km/h', unit: 's', fmt: (v) => v.toFixed(1) },
  { k: 'stop100', label: 'Braking 100–0', unit: 'm', fmt: (v) => v.toFixed(1) },
  { k: 'latG', label: 'Cornering grip', unit: 'g', fmt: (v) => v.toFixed(2) },
];
/** The paint colours on offer (sRGB hex) with their names. */
export const PAINT: [number, string][] = [
  [0x111214, 'Obsidian black'],
  [0xe9eaec, 'Glacier white'],
  [0xa9adb3, 'Silver'],
  [0x4b5058, 'Graphite'],
  [0x1d2a4a, 'Midnight blue'],
  [0x2a5bd7, 'Electric blue'],
  [0x9a1218, 'Crimson'],
  [0xd2491b, 'Sunset orange'],
  [0xe8b623, 'Saffron'],
  [0x1d4d2b, 'Racing green'],
  [0x5a3d26, 'Espresso'],
  [0x6b2b6e, 'Amethyst'],
];
export function paintName(c: number) {
  const e = PAINT.find((p) => p[0] === c);
  return e ? e[1] : 'Custom';
}
