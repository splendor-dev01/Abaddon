// Storefront signs for the slice: one canvas atlas of original, generic business names in the style of Harlem
// commercial signage (box signs with a main line and a sub-line). No real business names, brands or logos.
import * as T from 'three';
import { canvasTex } from './materials';

export type Sign = { main: string; sub: string; bg: string; fg: string; accent: string; kind: string };
export const SIGNS: Sign[] = [
  { main: 'DELI & GROCERY', sub: 'SANDWICHES • COLD BEER • ATM', bg: '#b3121b', fg: '#ffffff', accent: '#ffd23a', kind: 'deli' },
  { main: 'BEAUTY SUPPLY', sub: 'HAIR • NAILS • WIGS • BRAIDS', bg: '#5a1a6e', fg: '#ffffff', accent: '#ff9ad5', kind: 'beauty' },
  { main: 'WIRELESS', sub: 'PHONE REPAIR • ACCESSORIES • PREPAID', bg: '#0d3d8c', fg: '#ffffff', accent: '#ffd23a', kind: 'phone' },
  { main: 'FRIED CHICKEN', sub: 'PIZZA • BURGERS • WINGS', bg: '#f1c21b', fg: '#b3121b', accent: '#1d1d1d', kind: 'food' },
  { main: 'BARBERSHOP', sub: 'CUTS • SHAPE-UPS • BEARDS', bg: '#111111', fg: '#f2f2f2', accent: '#d93a3a', kind: 'barber' },
  { main: 'PHARMACY', sub: 'PRESCRIPTIONS • VITAMINS', bg: '#ffffff', fg: '#0b6b3a', accent: '#0b6b3a', kind: 'pharmacy' },
  { main: '99¢ & UP', sub: 'HOUSEHOLD • PARTY • SCHOOL', bg: '#ffd400', fg: '#c8102e', accent: '#004b9b', kind: 'discount' },
  { main: 'SNEAKERS', sub: 'APPAREL • HATS • KIDS', bg: '#1b1b1b', fg: '#ffffff', accent: '#9b4dff', kind: 'shoes' },
  { main: 'CHECK CASHING', sub: 'MONEY ORDERS • BILL PAY', bg: '#0f5a2e', fg: '#ffffff', accent: '#ffd23a', kind: 'money' },
  { main: 'JEWELRY & GOLD', sub: 'WE BUY GOLD • WATCH REPAIR', bg: '#2a2a2a', fg: '#e9c46a', accent: '#e9c46a', kind: 'jewelry' },
  { main: 'LAUNDROMAT', sub: 'WASH • DRY • FOLD', bg: '#1f78c8', fg: '#ffffff', accent: '#ffffff', kind: 'laundry' },
  { main: 'JUICE BAR', sub: 'SMOOTHIES • ACAI • VEGAN', bg: '#2e8b57', fg: '#ffffff', accent: '#ffb000', kind: 'juice' },
  { main: 'TAX & INSURANCE', sub: 'NOTARY • TRAVEL • FAX', bg: '#f4f1e8', fg: '#1d3557', accent: '#b3121b', kind: 'office' },
  { main: 'GOURMET DELI', sub: 'HOT FOOD • COFFEE • LOTTO', bg: '#0e4d92', fg: '#ffffff', accent: '#ffd23a', kind: 'deli' },
  { main: 'BODEGA', sub: 'GROCERIES • DRINKS • SNACKS • ATM', bg: '#9e1b1b', fg: '#ffffff', accent: '#ffffff', kind: 'deli' },
  { main: 'SOUL FOOD', sub: 'CATERING • TAKE OUT', bg: '#5b2c06', fg: '#ffd89a', accent: '#ffd89a', kind: 'food' },
];
export const SLOT_W = 2048,
  SLOT_H = 128;
let atlas: T.Texture = null;

/** UV rectangle [u0, v0, u1, v1] of sign i in the atlas. */
export function signUV(i: number): [number, number, number, number] {
  const n = SIGNS.length;
  const v1 = 1 - i / n,
    v0 = 1 - (i + 1) / n;
  return [0, v0, 1, v1];
}

export function signAtlas() {
  if (atlas) return atlas;
  atlas = canvasTex(SLOT_W, SLOT_H * SIGNS.length, (g) => {
    SIGNS.forEach((s, i) => {
      const y = i * SLOT_H;
      g.fillStyle = s.bg;
      g.fillRect(0, y, SLOT_W, SLOT_H);
      // edge trim of the sign box
      g.fillStyle = s.accent;
      g.fillRect(0, y, SLOT_W, 5);
      g.fillRect(0, y + SLOT_H - 5, SLOT_W, 5);
      g.fillStyle = s.fg;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.font = '900 76px "Arial Black", "Helvetica Neue", Arial, sans-serif';
      // squeeze wide names so they fit like hand-set sign letters
      const mw = g.measureText(s.main).width;
      const sx = Math.min(1, (SLOT_W * 0.86) / mw);
      g.save();
      g.translate(SLOT_W / 2, y + 80);
      g.scale(sx, 1);
      g.fillText(s.main, 0, 0);
      g.restore();
      g.fillStyle = s.accent === s.bg ? s.fg : s.accent;
      g.font = '700 30px Arial, "Helvetica Neue", sans-serif';
      g.fillText(s.sub, SLOT_W / 2, y + 116);
      // grime: darker toward the bottom, a little noise
      const gr = g.createLinearGradient(0, y, 0, y + SLOT_H);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(0,0,0,0.18)');
      g.fillStyle = gr;
      g.fillRect(0, y, SLOT_W, SLOT_H);
      for (let k = 0; k < 260; k++) {
        g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`;
        g.fillRect(Math.random() * SLOT_W, y + Math.random() * SLOT_H, 2 + Math.random() * 6, 1 + Math.random() * 3);
      }
    });
  });
  return atlas;
}

/** Small neon "OPEN" sign for shop windows. */
let openTex: T.Texture = null;
export function openSign() {
  if (openTex) return openTex;
  openTex = canvasTex(256, 128, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = '#2f6bff';
    g.lineWidth = 7;
    g.beginPath();
    (g as any).roundRect ? (g as any).roundRect(10, 14, 236, 100, 26) : g.rect(10, 14, 236, 100);
    g.stroke();
    g.shadowColor = '#ff3040';
    g.shadowBlur = 14;
    g.fillStyle = '#ff4050';
    g.font = '900 66px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('OPEN', 128, 66);
  });
  return openTex;
}
