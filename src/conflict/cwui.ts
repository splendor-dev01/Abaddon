import { feedLine } from '../ui/hud';
import { HX, addClose, dollars, hxFeed } from '../ui/hud2';
import { MISSION } from '../ui/minimap';
// City War interface: emergency alerts, the operation card (what happened, where, stage, objective, police,
// time), Manhattan's status, credits, the action prompt, the down/arrest overlay and the prison panel.
// Everything shown comes from the authority's state; every control here does something.
import { CFG, EXTRACTS, INCIDENT_TYPES, SITES, View, isOver } from './rules';
import type { Link } from './link';

const STAGE_TEXT = {
  crime: 'Crime in progress',
  police: 'Police on the way',
  standoff: 'Police standoff',
  heroes: 'Heroes responding',
  escape: 'Getaway',
  resolved: 'Resolved',
};
const CITY_TEXT = {
  HERO_CONTROLLED: 'Protected by the Heroes',
  DESTROYER_CONTROLLED: 'Controlled by the Destroyers',
  CONTESTED: 'Contested',
  UNDER_ATTACK: 'Under attack',
  RECOVERING: 'Recovering',
};
let root: HTMLElement;
const el = (id: string) => document.getElementById(id);
export function buildCwUi() {
  if (root) return;
  root = document.createElement('div');
  root.id = 'cw';
  root.className = 'cw';
  root.innerHTML = `
  <div class="cw-city" id="cwCity"><b>MANHATTAN</b><span id="cwCityS"></span><em id="cwCash"></em><small id="cwMode"></small></div>
  <div class="cw-people"><button type="button" class="cw-online" id="cwOnline" hidden></button><ol class="cw-roster" id="cwRoster" hidden></ol></div>
  <div class="cw-op" id="cwOp" hidden>
    <div class="cw-op-h"><span class="cw-dot"></span><b id="cwOpT"></b></div>
    <p id="cwOpW"></p>
    <p class="cw-stage" id="cwOpS"></p>
    <p class="cw-obj" id="cwOpO"></p>
    <div class="cw-bar"><i id="cwOpP"></i></div>
    <p class="cw-meta" id="cwOpM"></p>
  </div>
  <div class="cw-alert" id="cwAlert" hidden><small id="cwAlertK"></small><h3 id="cwAlertT"></h3><p id="cwAlertM"></p></div>
  <div class="cw-toast" id="cwToast" hidden></div>
  <div class="cw-act" id="cwPrompt" hidden><button type="button" id="cwAct">F</button><span id="cwActL"></span><i id="cwActP"></i></div>
  <div class="cw-down" id="cwDown" hidden><h3 id="cwDownT"></h3><p id="cwDownM"></p></div>
  <div class="cw-prison" id="cwPrison" hidden>
    <small>Midtown Detention Center · Block C</small>
    <h3>Sentence <b id="cwSent"></b></h3>
    <ul>
      <li id="cwP1"><b>Serve it</b><span>Released when the clock runs out.</span></li>
      <li id="cwP2"><b>Bribe the guard</b><span id="cwP2s"></span></li>
      <li id="cwP3"><b>Break out</b><span id="cwP3s"></span></li>
    </ul>
    <p class="cw-war" id="cwWar"></p>
  </div>`;
  document.body.appendChild(root);
}
/* ---- the ABADDON HUD panel: badge, objective, feed and chat (all real) */
export const CHAT = {
  lines: [] as { ch: string; who: string; text: string; side: string }[],
  tab: 'system',
  send: null as null | ((ch: string, text: string) => void),
};
/** Names this player muted (tap a name in the chat). Kept on this device. */
const MUTED = new Set<string>(JSON.parse(localStorage.getItem('abaddon.muted') || '[]'));
function toggleMute(who: string) {
  if (MUTED.has(who)) MUTED.delete(who);
  else MUTED.add(who);
  localStorage.setItem('abaddon.muted', JSON.stringify([...MUTED]));
  cwToast(MUTED.has(who) ? `${who} is muted. Tap their name again to unmute.` : `${who} is unmuted.`);
  drawChat();
}
export function chatPush(ch: string, who: string, text: string, side = '') {
  if (who && ch !== 'system' && MUTED.has(who)) return;
  CHAT.lines.push({ ch, who, text, side });
  // players' messages also show for a moment in the short feed (system lines already come through feedLine)
  if (ch !== 'system' && who) hxFeed(`${who}: ${text}`, side);
  if (CHAT.lines.length > 120) CHAT.lines.splice(0, CHAT.lines.length - 120);
  drawChat();
}
function drawChat() {
  const box = el('ahLines');
  if (!box) return;
  box.textContent = '';
  for (const l of CHAT.lines.filter((q) => q.ch === CHAT.tab).slice(-4)) {
    const d = document.createElement('div');
    d.className = 'chat-line';
    const b = document.createElement('b');
    b.textContent = (l.who ? l.who : CHAT.tab === 'system' ? 'City' : '') + ': ';
    if (l.who && l.ch !== 'system') {
      b.style.cursor = 'pointer';
      b.title = 'Tap to mute or unmute ' + l.who;
      b.addEventListener('click', () => toggleMute(l.who));
    }
    if (l.side) b.style.color = l.side === 'v' ? '#ff8a96' : '#8fc3ff';
    d.append(b, document.createTextNode(l.text));
    box.appendChild(d);
  }
}
function wireHud() {
  document.querySelectorAll('.abaddon-hud .chat-tabs .tab').forEach((t: HTMLElement) =>
    t.addEventListener('click', () => {
      CHAT.tab = t.dataset.ch;
      document.querySelectorAll('.abaddon-hud .chat-tabs .tab').forEach((q) => q.classList.toggle('on', q === t));
      drawChat();
    }),
  );
  const inp = el('ahChatIn') as HTMLInputElement,
    send = el('ahChatSend') as HTMLButtonElement;
  const go = () => {
    const t = inp.value.trim();
    if (!t || !CHAT.send) return;
    CHAT.send(CHAT.tab === 'crew' ? 'crew' : 'world', t);
    inp.value = '';
  };
  send?.addEventListener('click', go);
  inp?.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing must not move the character
    if (e.key === 'Enter') go();
  });
  inp?.addEventListener('keyup', (e) => e.stopPropagation());
  el('ahMap')?.addEventListener('click', () => el('mini').classList.toggle('big'));
  // a tap on the big map closes it again (on a phone it covers the screen)
  el('mini')?.addEventListener('click', () => el('mini').classList.toggle('big'));
  el('cwOnline')?.addEventListener('click', () => (el('cwRoster').hidden = !el('cwRoster').hidden));
}
let hudWired = false;
function updAbaddonHud(v: View, me, objective: string, title: string, kind: string, L: Link) {
  if (!hudWired) {
    hudWired = true;
    wireHud();
  }
  const name = el('ahName');
  if (!name) return;
  name.textContent = me.name;
  el('ahSide').textContent = me.side === 'h' ? 'Hero' : 'Destroyer';
  (el('ahHp') as HTMLElement).style.width = Math.round((100 * Math.max(0, me.hp)) / me.max) + '%';
  el('ahQk').textContent = kind;
  el('ahQt').textContent = title;
  el('ahQs').textContent = objective;
  const can = L.kind === 'server' && L.connected && CHAT.tab !== 'system';
  const inp = el('ahChatIn') as HTMLInputElement;
  inp.disabled = !can;
  (el('ahChatSend') as HTMLButtonElement).disabled = !can;
  inp.placeholder = CHAT.tab === 'system' ? 'City War feed' : L.kind === 'server' ? 'Message (Enter to send)' : 'Chat needs the City War server';
}

/** Skirmish (?mode=skirmish): the same HUD shows the player and the round objective; the City War feed and chat
 *  have nothing to show there, so that panel is hidden rather than left looking usable. */
let skT = 0;
export function updSkirmishHud(p, dt: number) {
  if (!p || (skT -= dt) > 0) return;
  skT = 0.25;
  if (!hudWired) {
    hudWired = true;
    wireHud();
  }
  const name = el('ahName');
  if (!name) return;
  document.body.classList.add('skirm');
  name.textContent = p.name || 'Player';
  el('ahSide').textContent = p.side === 'h' ? 'Hero' : 'Destroyer';
  (el('ahHp') as HTMLElement).style.width = Math.round((100 * Math.max(0, p.hp)) / p.max) + '%';
  el('ahQk').textContent = 'Skirmish';
  el('ahQt').textContent = 'Times Square';
  el('ahQs').textContent = (document.getElementById('objective')?.textContent || '').trim();
  HX.kind = 'Skirmish · Times Square';
  HX.objective = el('ahQs').textContent;
}

let alertT = 0,
  toastT = 0;
export function cwBanner(title: string, msg: string, side: string) {
  if (!root) return;
  const a = el('cwAlert');
  addClose(a); // once (the HUD is set up before this panel exists)
  a.hidden = false;
  a.className = 'cw-alert ' + (side === 'v' ? 'v' : 'h');
  el('cwAlertK').textContent = 'ABADDON · City alert';
  el('cwAlertT').textContent = dollars(title);
  el('cwAlertM').textContent = dollars(msg);
  // the compact HUD shows the headline only (the message is in the feed); it goes after 4 s or a tap on ×
  alertT = HX.on ? 4 : 7;
}
export function cwToast(msg: string) {
  if (!root) return;
  const t = el('cwToast');
  t.hidden = false;
  let sp = t.querySelector('span');
  if (!sp) {
    t.textContent = '';
    sp = document.createElement('span');
    t.appendChild(sp);
    addClose(t);
  }
  sp.textContent = dollars(msg);
  toastT = 3.5;
}
const fmt = (s: number) => {
  s = Math.max(0, Math.ceil(s));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
let lastT = performance.now();
/* who is in the city right now: the count, the roster, and a line in the feed when someone joins or leaves */
const seenOnline = new Map<string, { name: string; side: string }>();
let onlineKey = '';
const TEAM = (side: string) => (side === 'h' ? 'Heroes' : 'Villains');
function updOnline(v: View, me, L: Link) {
  const btn = el('cwOnline'),
    list = el('cwRoster');
  if (L.kind === 'local' || !L.connected) {
    btn.hidden = true;
    list.hidden = true;
    seenOnline.clear();
    return;
  }
  const real = Object.values(v.players).filter((p: any) => !p.bot);
  // the first view after connecting sets who was already here; after that, arrivals and departures are announced
  const first = seenOnline.size === 0;
  const now = new Set<string>();
  for (const p of real as any[]) {
    if (!p.online) continue;
    now.add(p.id);
    if (!first && p.id !== me.id && !seenOnline.has(p.id)) {
      feedLine(`${p.name} joined the ${TEAM(p.side)}`, p.side === 'h' ? 'h' : 'v');
      cwToast(`${p.name} joined the ${TEAM(p.side)}`);
    }
    seenOnline.set(p.id, { name: p.name, side: p.side });
  }
  for (const [id, p] of seenOnline)
    if (!now.has(id)) {
      seenOnline.delete(id);
      if (id !== me.id) feedLine(`${p.name} left the city`, p.side === 'h' ? 'h' : 'v');
    }
  const on = (real as any[]).filter((p) => p.online);
  const h = on.filter((p) => p.side === 'h'),
    vl = on.filter((p) => p.side !== 'h');
  btn.hidden = false;
  btn.innerHTML = `<i class="dot h"></i>${h.length} Heroes <i class="dot v"></i>${vl.length} Villains online ▾`;
  const key = on.map((p) => p.id + p.name + p.side + p.st).join('|');
  if (key === onlineKey) return;
  onlineKey = key;
  list.replaceChildren(
    ...[...h, ...vl].map((p) => {
      const li = document.createElement('li');
      li.className = p.side === 'h' ? 'h' : 'v';
      li.textContent = p.name + (p.id === me.id ? ' (you)' : '') + (p.st === 'IMPRISONED' ? ' · in prison' : p.st === 'DOWN' ? ' · down' : '');
      return li;
    }),
  );
}
export function updCwUi(v: View, me, action, arrestT: number, L: Link) {
  if (!root) return;
  const now = performance.now(),
    dt = (now - lastT) / 1000;
  lastT = now;
  const play = (document.getElementById('hud') as HTMLElement).hidden === false;
  root.hidden = !play;
  if (!play) return;
  if (alertT > 0 && (alertT -= dt) <= 0) el('cwAlert').hidden = true;
  if (toastT > 0 && (toastT -= dt) <= 0) el('cwToast').hidden = true;
  // city
  const c = v.city;
  const level = Math.max(0, Math.min(4, Number(me.threat?.level) || 0));
  const threat = level ? ` · Threat ${level}/4${me.wanted ? ': wanted' : level >= 2 ? ': investigation, not wanted' : ': no response'}` : '';
  el('cwCityS').textContent = CITY_TEXT[c.status] + (c.threatEmergency ? ' · CITYWIDE EMERGENCY' : '') + threat;
  el('cwCity').className = 'cw-city ' + (c.control >= 30 ? 'h' : c.control <= -30 ? 'v' : '');
  el('cwCash').textContent = typeof me.cash === 'number' ? '$' + me.cash.toLocaleString('en-US') : '';
  HX.cash = typeof me.cash === 'number' ? me.cash : null;
  HX.wanted = !!me.wanted;
  el('cwMode').textContent =
    L.kind === 'local' ? 'Solo city war: the rules run on this device, against bots.' : L.connected ? 'City War server: connected' : 'City War server: reconnecting…';
  updOnline(v, me, L);
  // the old round line under the control bar
  const ri = document.getElementById('roundInfo');
  if (ri) ri.textContent = `Manhattan control · Heroes ${c.totals.heroWins} – ${c.totals.destroyerWins} Destroyers · ${c.totals.arrests} arrests`;
  // operation card: the incident that concerns the player most (their own, else the nearest live one)
  const live = Object.values(v.incidents).filter((i) => !isOver(i) || v.now - i.ended < 8);
  const inc = live.find((i) => i.by.includes(me.id)) || live.find((i) => !isOver(i)) || live[0];
  const op = el('cwOp');
  const obj = document.getElementById('objective');
  // UI4: the operation on the map (blinking blue): where the player is needed right now
  MISSION.op = null;
  if (inc && !isOver(inc) && me.st === 'ACTIVE' && (inc.by.includes(me.id) || inc.heroes.includes(me.id) || (me.side === 'h' && inc.alerted))) {
    const st = SITES.find((s) => s.id === inc.site);
    const L3 = inc.loot;
    const ex = st.extract ? EXTRACTS[st.extract] : null;
    if (L3.state === 'carried' && L3.carrier === me.id && ex) MISSION.op = { x: ex.x, z: ex.z, label: ex.name };
    else if ((L3.state === 'carried' || L3.state === 'dropped') && Number.isFinite(L3.x)) MISSION.op = { x: L3.x, z: L3.z, label: 'The loot' };
    else MISSION.op = { x: st.x, z: st.z, label: st.name };
  }
  if (!inc || me.st === 'IMPRISONED') {
    op.hidden = true;
    if (obj)
      obj.textContent =
        me.st === 'IMPRISONED'
          ? 'You are in prison.'
          : me.side === 'v'
            ? 'Pick a target: walk to a marked storefront and press F to start an operation.'
            : 'Patrol Midtown. When an emergency is reported, respond and stop it.';
  } else {
    const site = SITES.find((s) => s.id === inc.site);
    const T = INCIDENT_TYPES[inc.type];
    const cops = Object.values(v.officers).filter((o) => o.inc === inc.id);
    const up = cops.filter((o) => o.st !== 'down' && o.st !== 'gone' && v.now >= ((o as any).eta || 0)).length;
    op.hidden = false;
    op.className = 'cw-op' + (isOver(inc) ? (inc.winner === 'h' ? ' won-h' : ' won-v') : '');
    el('cwOpT').textContent = T.title.toUpperCase();
    el('cwOpW').textContent = `${site.name} · ${site.where}`;
    el('cwOpS').textContent = isOver(inc) ? (inc.winner === 'h' ? 'Stopped. ' : 'Destroyers won. ') + inc.reason : `${STAGE_TEXT[inc.stage]} · severity ${inc.severity}`;
    let o = '';
    const L2 = inc.loot;
    const x = site.extract ? EXTRACTS[site.extract] : null;
    if (me.side === 'v') {
      if (T.obj === 'hold') o = 'Hold the plaza: stay inside the red ring with no Hero in it.';
      else if (L2.state === 'inside') o = `Stay at the storefront until the job is done (${Math.round(inc.prog * 100)}%).`;
      else if (L2.state === 'carried' && L2.carrier === me.id) o = `You have the loot. Get to the ${x.name}.`;
      else if (L2.state === 'carried' && v.players[L2.carrier] && v.players[L2.carrier].side === 'v') o = `Cover ${v.players[L2.carrier].name}: the loot goes to the ${x.name}.`;
      else if (L2.state === 'carried') o = `A Hero has the loot. Take it back before it reaches the ${site.name}.`;
      else if (L2.state === 'dropped') o = 'The loot is on the street. Grab it!';
    } else {
      if (T.obj === 'hold') o = 'Retake the plaza: get into the red ring and fight them out of it.';
      else if (L2.state === 'inside') o = `Stop the robbery at the ${site.name}. Down the Destroyers, then arrest them (hold F).`;
      else if (L2.state === 'carried' && v.players[L2.carrier] && v.players[L2.carrier].side === 'v') o = `${v.players[L2.carrier].name} is running with the loot to the ${x.name}. Stop them!`;
      else if (L2.state === 'carried') o = `Return the loot to the ${site.name}.`;
      else if (L2.state === 'dropped') o = 'The loot is on the street. Recover it!';
    }
    if (isOver(inc)) o = (inc.winner === 'h' ? 'Stopped: ' : 'Destroyers won: ') + inc.reason;
    else if (!inc.alerted && me.side === 'h') o = 'Emergency calls are coming in. The police are handling it for now, but you can respond.';
    el('cwOpO').textContent = o;
    if (obj) obj.textContent = o;
    (el('cwOpP') as HTMLElement).style.width = Math.round(inc.prog * 100) + '%';
    const left = CFG.incidentLimit - (v.now - inc.started);
    el('cwOpM').textContent =
      (inc.called ? (inc.arrived ? `Police: ${up}/${cops.length} officers standing` : `Police arriving in ${Math.max(0, Math.ceil(inc.eta - v.now))} s`) : 'No police yet') +
      (isOver(inc) ? '' : ` · ${fmt(left)} left`) +
      ` · ${inc.by.length} Destroyer${inc.by.length === 1 ? '' : 's'}, ${inc.heroes.length} Hero${inc.heroes.length === 1 ? '' : 'es'}`;
  }
  {
    let kind = 'Objective',
      title = me.side === 'v' ? 'Choose a target' : 'Patrol Midtown',
      o = obj ? obj.textContent : '';
    if (me.st === 'IMPRISONED') {
      kind = 'In custody';
      title = 'Midtown Detention Center';
      o = 'Serve your time, bribe the guard, or break out.';
    } else if (inc && !op.hidden) {
      kind = isOver(inc) ? 'Operation over' : 'Operation';
      title = INCIDENT_TYPES[inc.type].title + ' · ' + SITES.find((s) => s.id === inc.site).where;
    }
    updAbaddonHud(v, me, o, title, kind, L);
    HX.kind = kind === 'Objective' ? title : kind;
    HX.objective = o;
  }
  // action prompt
  const pr = el('cwPrompt');
  pr.hidden = !action;
  if (action) {
    el('cwActL').textContent = action.label;
    (el('cwAct') as HTMLButtonElement).disabled = action.k === 'none' || action.k === 'work';
    (el('cwActP') as HTMLElement).style.width = action.k === 'arrest' ? Math.min(100, (arrestT / CFG.arrestHold) * 100) + '%' : '0';
  }
  // down / arrested overlay
  const dn = el('cwDown');
  const hideOld = document.getElementById('downMsg');
  if (me.st === 'DOWNED' || me.st === 'ARRESTED') {
    if (hideOld) hideOld.hidden = true;
    dn.hidden = false;
    dn.className = 'cw-down' + (me.st === 'ARRESTED' ? ' black' : '');
    if (me.st === 'ARRESTED') {
      el('cwDownT').textContent = 'Taken into custody';
      el('cwDownM').textContent = 'You are being transported to the Midtown Detention Center…';
    } else if (me.side === 'v') {
      el('cwDownT').textContent = 'Incapacitated';
      const back = CFG.downTime - (v.now - me.downAt);
      el('cwDownM').textContent = me.arrestBy
        ? 'Someone is putting cuffs on you…'
        : `If a Hero or an officer reaches you, you are arrested. You get back up in ${Math.max(0, Math.ceil(back))} s.`;
    } else {
      el('cwDownT').textContent = 'Down';
      el('cwDownM').textContent = `Back at your base in ${Math.max(0, Math.ceil(CFG.heroDown - (v.now - me.downAt)))} s.`;
    }
  } else dn.hidden = true;
  // prison panel
  const P = el('cwPrison');
  P.hidden = me.st !== 'IMPRISONED';
  if (me.st === 'IMPRISONED') {
    el('cwSent').textContent = fmt(me.sentenceEnd - v.now);
    const lock = (me.bribeLock || 0) - v.now;
    el('cwP2s').textContent =
      (me.backdoorUntil || 0) > v.now
        ? `Paid. The back door is open for ${Math.ceil(me.backdoorUntil - v.now)} s: go west through the office!`
        : lock > 0
          ? `Reported. The guard won't talk to you for ${Math.ceil(lock)} s.`
          : `Officer Dyer, by the office door: $${me.bribePrice}. You have $${me.cash}. It might not work.`;
    const tun = v.prison.tunnelOpenUntil > v.now;
    el('cwP3s').textContent = tun
      ? `The tunnel is open for ${Math.ceil(v.prison.tunnelOpenUntil - v.now)} s. Into the drain, yard corner!`
      : (me.escapeLock || 0) > v.now
        ? `The guards are watching you (${Math.ceil(me.escapeLock - v.now)} s).`
        : (me.hasTool ? 'You have a steel bar. ' : 'Find something to dig with. ') +
          `Dig at the loose drain in the yard when no guard is looking (${Math.round(v.prison.tunnel * 100)}% dug). A fight at the weight bench draws them away.`;
    const war = Object.values(v.incidents).filter((i) => !isOver(i));
    el('cwWar').textContent = war.length
      ? 'Outside: ' + war.map((i) => `${INCIDENT_TYPES[i.type].title} at ${SITES.find((s) => s.id === i.site).where} (${STAGE_TEXT[i.stage].toLowerCase()})`).join('; ')
      : `Outside: Manhattan is ${CITY_TEXT[v.city.status].toLowerCase()}.`;
  }
}
