import { CAMPAIGN_SLOTS, missionSlot } from './catalog';
import { missionAvailability, type MissionDefinition } from './mission-framework';
import './campaign.css';

/** Only use state read from an authenticated authority; this component never saves or awards progression. */
export type CampaignProgress = { highestUnlocked: number; completed: readonly number[] };
export type CampaignUIOptions = { progress: CampaignProgress | null; onBack: () => void; onSoloCity?: () => void; onStart: (mission: MissionDefinition) => void; onPractice?: () => void };
const esc = (s: string) => s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const n2 = (n: number) => String(n).padStart(2,'0');

/** Mount once into an existing application shell. Parent owns progression, navigation and mission start. */
export function mountCampaignUI(parent: HTMLElement, options: CampaignUIOptions) {
  const root = document.createElement('section'); root.className='ops'; root.setAttribute('aria-label','Solo Operations campaign');
  let progress: CampaignProgress | null = options.progress, selected=1, screen: 'select'|'briefing'='select';
  let status = '';
  function validate(p: CampaignProgress | null) {
    if (p === null) return;
    if (!Number.isInteger(p.highestUnlocked) || p.highestUnlocked < 1 || p.highestUnlocked > CAMPAIGN_SLOTS || !Array.isArray(p.completed) || new Set(p.completed).size !== p.completed.length || p.completed.some(n=>!Number.isInteger(n)||n<1||n>p.highestUnlocked||(n===p.highestUnlocked && n!==CAMPAIGN_SLOTS))) throw new Error('Invalid campaign progress.');
  }
  function render() {
    validate(progress);
    const m=missionSlot(selected), title=m?.title || 'CLASSIFIED OPERATION';
    const highest=progress?.highestUnlocked ?? 1;
    const unlocked=selected<=highest;
    const available=m && progress ? missionAvailability(selected,highest,m.playable) : 'locked';
    const cards=Array.from({length:CAMPAIGN_SLOTS},(_,i)=>{
      const number=i+1, accessible=number<=highest, def=accessible ? missionSlot(number):null;
      const complete=!!progress?.completed.includes(number);
      return `<button type="button" class="ops-slot${number===selected?' is-selected':''}" data-slot="${number}" ${accessible?'':'disabled'} aria-label="Mission ${number}, ${complete?'completed':accessible?(progress?'unlocked':'preview only'):'locked'}"><span>${n2(number)}</span><b>${accessible?esc(def?.title || 'CLASSIFIED'):'LOCKED'}</b><i>${complete?'COMPLETED':accessible?'VIEW BRIEFING':'RESTRICTED'}</i></button>`;
    }).join('');
    const objectives=m?.objectives.filter(o=>!o.optional).map(o=>`<li>${esc(o.text)}</li>`).join('') || '';
    root.innerHTML=`<div class="ops-art" aria-hidden="true"></div><div class="ops-shade" aria-hidden="true"></div>
      <header class="ops-header"><button type="button" data-action="back" class="ops-back">← <span>${screen==='briefing'?'OPERATIONS':'BACK'}</span></button>${options.onSoloCity ? '<button type="button" data-action="solo-city" class="ops-city">SOLO CITY</button>' : ''}<div class="ops-brand"><b>ABADDON</b><span>SOLO OPERATIONS</span></div><div class="ops-count">CAMPAIGN PROGRESS <b>${progress ? `${progress.completed.length} <small>/ ${CAMPAIGN_SLOTS}</small>` : 'UNAVAILABLE'}</b></div></header>
      <main class="ops-main"><div class="ops-meta"><span>CHAPTER 01</span><span class="ops-line"></span><span>${screen==='briefing'?'MISSION BRIEFING':'OPERATION SELECT'}</span></div>
      <div class="ops-copy"><p class="ops-overline">OPERATION ${n2(selected)} <span> / </span> ${esc(m?.location || 'LOCATION CLASSIFIED')}</p><h1>${esc(title)}</h1><p class="ops-description">${esc(m?.description || 'Further intelligence is not yet available.')}</p>
      ${screen==='select' ? `<div class="ops-facts"><span>THE QUIET SIGNAL</span><span>INTELLIGENCE FILE ${n2(selected)}</span><span>${progress ? (progress.completed.includes(selected)?'COMPLETED':'UNRESOLVED') : 'PROGRESS UNAVAILABLE'}</span></div><button class="ops-primary" type="button" data-action="briefing" ${unlocked&&m?'':'disabled'}>VIEW BRIEFING <span>↗</span></button>` : `<div class="ops-brief-facts"><div><small>LOCATION</small><b>${esc(m?.location || '—')}</b></div><div><small>OPERATION</small><b>${esc(m?.category.replaceAll('-',' / ') || '—')}</b></div><div><small>DIFFICULTY</small><b>${esc(m?.difficulty || '—')}</b></div></div><div class="ops-objectives"><small>PRIMARY OBJECTIVES</small><ol>${objectives}</ol></div><button class="ops-primary" type="button" data-action="start" ${available==='available'?'':'disabled'}>${available==='available'?'START MISSION':'MISSION NOT AVAILABLE'} <span>↗</span></button>${selected===1 && options.onPractice ? '<button class="ops-city" type="button" data-action="practice">OFFLINE PRACTICE</button>' : ''}${available!=='available'?`<p class="ops-note">${progress ? 'This operation is not yet released.' : 'Campaign progress is unavailable. Mission play and rewards are disabled.'}</p>`:''}`}</div></main>
      ${status ? `<p class="ops-connection" role="status">${esc(status)}</p>` : ''}
      ${screen==='select'?`<footer class="ops-footer"><div class="ops-rail-head"><span>MISSION INDEX</span><span>SCROLL TO EXPLORE →</span></div><nav class="ops-rail" aria-label="Campaign missions">${cards}</nav></footer>`:''}`;
  }
  root.addEventListener('click', e=>{
    const target=(e.target as HTMLElement).closest<HTMLButtonElement>('button'); if (!target || target.disabled) return;
    if (target.dataset.slot) {const n=Number(target.dataset.slot);if(n<=(progress?.highestUnlocked ?? 1)){selected=n;render();}return;}
    if(target.dataset.action==='back') {if(screen==='briefing'){screen='select';render();}else options.onBack();}
    if(target.dataset.action==='solo-city') options.onSoloCity?.();
    if(target.dataset.action==='practice' && selected===1) options.onPractice?.();
    if(target.dataset.action==='briefing' && selected<=(progress?.highestUnlocked ?? 1) && missionSlot(selected)){screen='briefing';render();}
    if(target.dataset.action==='start') {const m=missionSlot(selected);if(m && progress && missionAvailability(selected,progress.highestUnlocked,m.playable)==='available') options.onStart(m);}
  });
  root.addEventListener('keydown', e=>{ if(e.key==='Escape'){e.preventDefault(); const back=root.querySelector<HTMLButtonElement>('[data-action=back]'); back?.click(); if(root.isConnected) root.querySelector<HTMLButtonElement>('[data-action=back]')?.focus();} });
  validate(progress); parent.append(root); render();
  return { update(p: CampaignProgress | null) {validate(p);progress=p;if(selected>(p?.highestUnlocked ?? 1))selected=1;render();}, setStatus(message: string) {status=message;render();}, dispose() {root.remove();} };
}
