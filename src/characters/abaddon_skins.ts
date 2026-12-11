// ABADDON — Modular Character Skin System (Real Human / Texture-Based)
// Replaces pure-color presets with category-based, gender-variant, faction-identified skins.
// Each entry defines the visual identity, clothing type, armor silhouette, and reference texture.
// 3D mesh integration: load texture from public/assets/abaddon/{id}_diffuse.jpg etc.

export type Faction = 'save' | 'destroy';
export type Gender = 'male' | 'female';

export interface SkinDef {
  id: string;
  name: string;
  faction: Faction;
  gender: Gender;
  category: string; // Vanguard / Shadow / Rogue / Dread / Celestial / Legendary
  silhouette: string; // brief visual hook
  armorType: string;
  colors: { primary: string; secondary: string; accent: string; glow: string };
  textureRefs: string[]; // paths to generated textures / portraits
  headgear: string[]; // available helmets / bare / mask / horns / hood / halo (from original)
  build: 'Slim' | 'Standard' | 'Heavy';
  emblem: string;
}

// ============================================
// HERO FACTION — TEAM SAVE THE WORLD
// Visual identity: Blue / Silver / White / Defensive / Protection-inspired
// ============================================

export const HERO_SKINS: SkinDef[] = [
  {
    id: 'vanguard_m', name: 'Vanguard', faction: 'save', gender: 'male',
    category: 'Standard Vanguard', silhouette: 'Heavy armored defender with blue plating',
    armorType: 'Full tactical plate with shoulder guards',
    colors: { primary: '#2f7fe0', secondary: '#c4cfe0', accent: '#ffd25e', glow: '#7fe3ff' },
    textureRefs: ['assets/abaddon/vanguard_male_portrait.jpg'],
    headgear: ['Helmet', 'Mask', 'Bare'], build: 'Standard', emblem: 'Shield',
  },
  {
    id: 'vanguard_f', name: 'Aegis', faction: 'save', gender: 'female',
    category: 'Standard Vanguard', silhouette: 'Slim tactical defender with silver trim',
    armorType: 'Light plate with high mobility',
    colors: { primary: '#e7e9f2', secondary: '#5db5ff', accent: '#ffd25e', glow: '#9dff7a' },
    textureRefs: [], // no portrait for this skin yet (the file was never added)
    headgear: ['Helmet', 'Hood', 'Mask'], build: 'Slim', emblem: 'Star',
  },
  {
    id: 'solar_m', name: 'Solar', faction: 'save', gender: 'male',
    category: 'Shadow Operative', silhouette: 'Agile operative with golden highlights',
    armorType: 'Stealth plate with concealed weapons',
    colors: { primary: '#e8e4d6', secondary: '#e7a622', accent: '#ffd25e', glow: '#ffd25e' },
    textureRefs: [], headgear: ['Mask', 'Helmet', 'Bare'], build: 'Slim', emblem: 'Bolt',
  },
  {
    id: 'aurora_f', name: 'Aurora', faction: 'save', gender: 'female',
    category: 'Shadow Operative', silhouette: 'Fast-moving light armor with purple-blue glow',
    armorType: 'Light kinetic plating',
    colors: { primary: '#6b4bd6', secondary: '#f4eefc', accent: '#ff8fe4', glow: '#7fe3ff' },
    textureRefs: [], headgear: ['Mask', 'Helmet'], build: 'Slim', emblem: 'Eye',
  },
  {
    id: 'celestial_m', name: 'Celestial', faction: 'save', gender: 'male',
    category: 'Celestial', silhouette: 'Radiant armored figure with glowing white armor',
    armorType: 'Advanced light armor with energy shielding',
    colors: { primary: '#f1f5fb', secondary: '#5db5ff', accent: '#ffd25e', glow: '#ffffff' },
    textureRefs: [], headgear: ['Halo', 'Mask'], build: 'Standard', emblem: 'Shield',
  },
  {
    id: 'legendary_h', name: 'Sentinel Prime', faction: 'save', gender: 'male',
    category: 'Legendary faction-exclusive', silhouette: 'Elder hero commander, ornate blue-gold armor',
    armorType: 'Ceremonial command plate with golden filigree',
    colors: { primary: '#1c2f54', secondary: '#c4cfe0', accent: '#ffd25e', glow: '#5db5ff' },
    textureRefs: [], headgear: ['Helmet', 'Halo'], build: 'Heavy', emblem: 'Star',
  },
];

// ============================================
// DESTROY FACTION — TEAM DESTROY THE WORLD
// Visual identity: Black / Crimson / Corrupted metal / Aggressive / Intimidating
// ============================================

export const DESTROY_SKINS: SkinDef[] = [
  {
    id: 'shadow_m', name: 'Shadow', faction: 'destroy', gender: 'male',
    category: 'Standard Vanguard', silhouette: 'Dark tactical with crimson glow',
    armorType: 'Heavy black plate with red piping',
    colors: { primary: '#15171d', secondary: '#9aa3b5', accent: '#ff4b5c', glow: '#ff7a2b' },
    textureRefs: ['assets/abaddon/shadow_female_portrait.jpg'], // using as base reference; male variant to be authored
    headgear: ['Mask', 'Helmet', 'Horns'], build: 'Standard', emblem: 'Skull',
  },
  {
    id: 'shadow_f', name: 'Wraith', faction: 'destroy', gender: 'female',
    category: 'Shadow Operative', silhouette: 'Black tactical with purple-crimson trim',
    armorType: 'Light stealth plate with hidden weapons',
    colors: { primary: '#2a1646', secondary: '#9aa3b5', accent: '#ff4b5c', glow: '#ff7a2b' },
    textureRefs: ['assets/abaddon/shadow_female_portrait.jpg'],
    headgear: ['Mask', 'Hood', 'Helmet'], build: 'Slim', emblem: 'Flame',
  },
  {
    id: 'dread_m', name: 'Dread Knight', faction: 'destroy', gender: 'male',
    category: 'Dread Knight', silhouette: 'Black crimson armor with corrupted metal texture',
    armorType: 'Heavy intimidating plate with spikes',
    colors: { primary: '#0f1014', secondary: '#c79a2b', accent: '#ff4b5c', glow: '#ff4b5c' },
    textureRefs: [], headgear: ['Helmet', 'Mask', 'Horns'], build: 'Heavy', emblem: 'Skull',
  },
  {
    id: 'dread_f', name: 'Crimson', faction: 'destroy', gender: 'female',
    category: 'Dread Knight', silhouette: 'Red-black tactical with aggressive silhouette',
    armorType: 'Medium plate with crimson trim',
    colors: { primary: '#5c0f1a', secondary: '#7c8696', accent: '#ff4b5c', glow: '#ff4b5c' },
    textureRefs: [], headgear: ['Mask', 'Helmet', 'Hood'], build: 'Standard', emblem: 'Flame',
  },
  {
    id: 'rogue_m', name: 'Rogue Commander', faction: 'destroy', gender: 'male',
    category: 'Rogue Commander', silhouette: 'Command officer with dark armor and gold trim',
    armorType: 'Command plate with tactical gender customization',
    colors: { primary: '#16181f', secondary: '#ff4b5c', accent: '#ffd25e', glow: '#ff7a2b' },
    textureRefs: [], headgear: ['Helmet', 'Mask'], build: 'Standard', emblem: 'Eye',
  },
  {
    id: 'legendary_d', name: 'Toxic Lord', faction: 'destroy', gender: 'male',
    category: 'Legendary faction-exclusive', silhouette: 'Corrupted dark armor with toxic green glow',
    armorType: 'Advanced corrupted plate with toxic energy',
    colors: { primary: '#1b3b2b', secondary: '#d6e24a', accent: '#c8ff3c', glow: '#79ff5c' },
    textureRefs: [], headgear: ['Mask', 'Helmet', 'Horns'], build: 'Heavy', emblem: 'Flame',
  },
];

// ============================================
// ORDINARY CIVILIAN NPCS — SEPARATE FROM PLAYER SKINS
// Must NOT wear armor; ordinary clothes; different ages / builds / climates
// ============================================

export const CIVILIAN_SKINS: SkinDef[] = [
  {
    id: 'civilian_m_1', name: 'Office Worker', faction: 'save', gender: 'male',
    category: 'Civilian', silhouette: 'Average male in business casual',
    armorType: 'None — ordinary shirt and trousers',
    colors: { primary: '#3a3f4a', secondary: '#8a8f99', accent: '#d6d8dd', glow: '#ffffff' },
    textureRefs: ['assets/abaddon/civilian_male_portrait.jpg'],
    headgear: ['Bare'], build: 'Standard', emblem: 'None',
  },
  {
    id: 'civilian_f_1', name: 'Coffee Goer', faction: 'save', gender: 'female',
    category: 'Civilian', silhouette: 'Young woman in dress and jacket',
    armorType: 'None — casual dress and jacket',
    colors: { primary: '#8b2b3e', secondary: '#e8d5c4', accent: '#e8d5c4', glow: '#ffffff' },
    textureRefs: ['assets/abaddon/civilian_female_portrait.jpg'],
    headgear: ['Bare'], build: 'Slim', emblem: 'None',
  },
];

export function getSkin(id: string): SkinDef | undefined {
  return [...HERO_SKINS, ...DESTROY_SKINS, ...CIVILIAN_SKINS].find(s => s.id === id);
}

export function getFactionSkins(faction: Faction, gender?: Gender, category?: string): SkinDef[] {
  let arr = faction === 'save' ? HERO_SKINS : DESTROY_SKINS;
  if (gender) arr = arr.filter(s => s.gender === gender);
  if (category) arr = arr.filter(s => s.category === category);
  return arr;
}

export function defaultSkin(forFaction: Faction, gender: Gender = 'male'): SkinDef {
  const list = forFaction === 'save' ? HERO_SKINS : DESTROY_SKINS;
  return list.find(s => s.gender === gender && s.category === 'Standard Vanguard') || list[0];
}
