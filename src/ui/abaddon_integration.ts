// ABADDON Integration Hook
import { HERO_SKINS, DESTROY_SKINS, defaultSkin } from '../characters/abaddon_skins';
export function openABADDONWardrobe() {
  document.getElementById('abaddon-panel-host')?.removeAttribute('hidden');
  // Populate grid with first 6 skins if not yet done
  const grid = document.getElementById('skinGrid');
  if (grid && grid.children.length === 0) {
    [...HERO_SKINS, ...DESTROY_SKINS].slice(0, 6).forEach(s => {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `<img src="${s.textureRefs[0] || 'assets/abaddon/vanguard_male_portrait.jpg'}" alt="${s.name}"/><b>${s.name}</b><br/><small>${s.faction} · ${s.gender}</small>`;
      card.onclick = () => {
        const img = document.getElementById('previewImg') as HTMLImageElement;
        const info = document.getElementById('skinInfo');
        if (img) img.src = s.textureRefs[0] || 'assets/abaddon/vanguard_male_portrait.jpg';
        if (info) info.innerHTML = `<strong>${s.name}</strong> — ${s.category} · ${s.faction} · ${s.gender}`;
      };
      grid.appendChild(card);
    });
  }
}
