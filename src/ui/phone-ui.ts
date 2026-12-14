// The phone (N18): a handset the player pulls out from the HUD. Its first app is the bank (rules in
// src/conflict/econ.ts bankAct: the authority checks and moves every dollar). Every number on these screens comes from
// the authority's view of this player (players[me].bank, cash); nothing here is made up or counted locally.
//
//   Bank      balances (cash carried, bank), deposit and withdraw at a bank or ATM, send money to another player in the
//             city (bank to bank), and the transaction history from the ledger
//
// Each request carries a request id; a retry of the same request (a double tap, a lost answer) reuses it, so the
// authority answers it once and never moves the money twice.
import { S, player } from '../core/state';
import { isTouch } from '../core/util';
import { ECON, MONEY_POINTS } from '../conflict/econ';
import { CW } from '../conflict/citywar';
import { cwToast } from '../conflict/cwui';
import { MISSION } from './minimap';
import { SOLOV } from './solo-ui';
import { SR } from '../showroom/showroom';

const send = (c: any) => {
  if (CW.on && CW.link) CW.link.send(c);
  else cwToast('Join the city first.');
};
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const fmtD = (d: number) => (d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km');

type Tab = 'home' | 'bank' | 'send' | 'hist';
const PH = { open: false, tab: 'home' as Tab, amt: '', to: '', confirm: '', msg: '', msgOk: true, busy: '' };
/** the request in flight, by what it asks: a repeat of the same ask within a short while reuses its id */
let pend: { key: string; rid: string; t: number } | null = null;
function ridFor(key: string) {
  const now = performance.now();
  if (pend && pend.key === key && now - pend.t < 15000) return pend.rid;
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  pend = { key, rid: Array.from(b, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 20), t: now };
  return pend.rid;
}

let el: HTMLElement | null = null;
let btn: HTMLButtonElement | null = null;
const me = () => SOLOV.me;
const bank = () => (me() && me().bank) || null;

function ui() {
  if (el) return;
  el = document.createElement('div');
  el.id = 'phone';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Phone');
  document.body.append(el);
  el.addEventListener('click', onClick);
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'amt') ((PH.amt = t.value.replace(/[^\d]/g, '').slice(0, 7)), (PH.confirm = ''));
  });
  el.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.name === 'to') ((PH.to = t.value), (PH.confirm = ''), render(true));
  });
  // keys typed into the amount box are not game controls
  el.addEventListener('keydown', (e) => e.stopPropagation());
}
function onClick(e: Event) {
  const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
  if (!b || b.disabled) return;
  const a = b.dataset.a || '';
  if (a === 'x') return close();
  if (a === 'tab') ((PH.tab = b.dataset.t as Tab), (PH.msg = ''), (PH.confirm = ''));
  else if (a === 'chip') ((PH.amt = b.dataset.v || ''), (PH.confirm = ''));
  else if (a === 'dep' || a === 'wd') {
    const n = Number(PH.amt);
    if (!(n > 0)) return flash('Enter an amount.', false);
    const k = a === 'dep' ? 'deposit' : 'withdraw';
    PH.busy = k;
    send({ t: 'bank', k, amt: n, rid: ridFor(k + ':' + n) });
  } else if (a === 'send') {
    const n = Number(PH.amt);
    if (!PH.to) return flash('Pick who to send it to.', false);
    if (!(n > 0)) return flash('Enter an amount.', false);
    const key = 'send:' + PH.to + ':' + n;
    // a second tap confirms (money sent to another player does not come back)
    if (PH.confirm !== key) {
      PH.confirm = key;
      return render(true);
    }
    PH.busy = 'send';
    send({ t: 'bank', k: 'send', amt: n, to: PH.to, rid: ridFor(key) });
  } else if (a === 'pin') {
    const m = nearestPoint();
    if (m) {
      MISSION.place = { x: m.x, z: m.z, label: m.kind === 'bank' ? m.name : 'ATM' };
      cwToast(`${m.kind === 'bank' ? m.name : 'ATM'}, ${m.where}, is marked on your map.`);
      close();
      return;
    }
  }
  render(true);
}
function flash(m: string, ok: boolean) {
  PH.msg = m;
  PH.msgOk = ok;
  render(true);
}
function nearestPoint() {
  if (!player) return null;
  let best: (typeof MONEY_POINTS)[number] | null = null,
    bd = 1e9;
  for (const m of MONEY_POINTS) {
    const d = Math.hypot(m.x - player.x, m.z - player.z);
    if (d < bd) ((bd = d), (best = m));
  }
  return best ? { ...best, d: bd } : null;
}
/** Other people in the city who can receive money: humans only (the authority refuses bots and yourself). */
function people() {
  const v = CW.v,
    id = CW.link && CW.link.me;
  if (!v || !id) return [] as { id: string; name: string; side: string }[];
  return Object.values(v.players as Record<string, any>)
    .filter((q) => q.id !== id && !q.bot && q.name)
    .map((q) => ({ id: q.id, name: q.name, side: q.side }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
const ago = (t: number) => {
  const s = Math.max(0, SOLOV.now - t);
  return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : Math.floor(s / 86400) + ' d ago';
};
const KIND: Record<string, string> = { deposit: 'Deposit', withdraw: 'Withdrawal', fee: 'Fee', send: 'Sent', recv: 'Received', play: 'Stars', cam: 'Speed camera', mark: 'Landmark', rank: 'Rank', shop: 'Shop', home: 'Home', biz: 'Business', tag: 'Signal box', found: 'Found', lost: 'Lost', job: 'Job' };

let last = '';
function render(force = false) {
  if (!el || !PH.open) return;
  const m = me(),
    b = bank();
  const head = (t: string, back = true) =>
    `<div class="ph-top">${back ? '<button data-a="tab" data-t="home" aria-label="Back">‹</button>' : '<span></span>'}<b>${t}</b><button data-a="x" aria-label="Close phone">×</button></div>`;
  const bal = `<div class="ph-bal"><div><small>Cash on you</small><b>$${fmt(m ? m.cash : 0)}</b></div><div><small>Bank</small><b>$${b ? fmt(b.bank) : '–'}</b></div></div>`;
  const msg = PH.msg ? `<p class="ph-msg ${PH.msgOk ? 'ok' : 'no'}">${esc(PH.msg)}</p>` : '';
  let h = '';
  if (!m || !b) h = head('Phone', false) + '<p class="ph-note">Connecting to the city…</p>';
  else if (PH.tab === 'home') {
    h =
      head('Phone', false) +
      bal +
      `<div class="ph-apps"><button data-a="tab" data-t="bank" class="ph-app"><i class="bank"></i><span>Bank</span></button><button data-a="tab" data-t="send" class="ph-app"><i class="send"></i><span>Send money</span></button><button data-a="tab" data-t="hist" class="ph-app"><i class="hist"></i><span>History</span></button></div>` +
      '<p class="ph-note">More apps arrive as you build your life in Midtown.</p>';
  } else if (PH.tab === 'bank') {
    const at = b.at;
    const np = !at ? nearestPoint() : null;
    const chips = [50, 100, 500, 1000].map((v) => `<button data-a="chip" data-v="${v}">$${fmt(v)}</button>`).join('');
    h =
      head('Bank') +
      bal +
      (at
        ? `<p class="ph-at"><b>${esc(at.kind === 'bank' ? at.name : 'ATM')}</b> · ${esc(at.where)}<br><small>${at.kind === 'bank' ? 'Deposits and withdrawals are free here.' : `This ATM charges $${ECON.atmFee} a transaction.`}</small></p>`
        : `<p class="ph-at off">Deposit and withdraw at a bank or an ATM.${np ? `<br><small>Nearest: ${np.kind === 'bank' ? esc(np.name) : 'ATM'}, ${esc(np.where)} · ${fmtD(np.d)}</small>` : ''}</p>` +
          (np ? '<button class="ph-go alt" data-a="pin">Show it on the map</button>' : '')) +
      `<label class="ph-l">Amount<input name="amt" inputmode="numeric" autocomplete="off" placeholder="0" value="${esc(PH.amt)}"></label>` +
      `<div class="ph-chips">${chips}<button data-a="chip" data-v="${m.cash}">All cash</button></div>` +
      `<div class="ph-two"><button class="ph-go" data-a="dep" ${at ? '' : 'disabled'}>Deposit</button><button class="ph-go" data-a="wd" ${at ? '' : 'disabled'}>Withdraw</button></div>` +
      msg;
  } else if (PH.tab === 'send') {
    const ppl = people();
    if (PH.to && !ppl.some((q) => q.id === PH.to)) PH.to = '';
    const n = Number(PH.amt);
    const key = 'send:' + PH.to + ':' + n;
    const who = ppl.find((q) => q.id === PH.to);
    h =
      head('Send money') +
      bal +
      (ppl.length
        ? `<label class="ph-l">To<select name="to"><option value="">Pick a player in the city</option>${ppl
            .map((q) => `<option value="${esc(q.id)}" ${q.id === PH.to ? 'selected' : ''}>${esc(q.name)} · ${q.side === 'h' ? 'Hero' : 'Destroyer'}</option>`)
            .join('')}</select></label>` +
          `<label class="ph-l">Amount<input name="amt" inputmode="numeric" autocomplete="off" placeholder="0" value="${esc(PH.amt)}"></label>` +
          `<p class="ph-note">From your bank to theirs. Up to $${fmt(ECON.sendMax)} at a time; $${fmt(b.left)} more today.</p>` +
          `<button class="ph-go ${PH.confirm === key ? 'warn' : ''}" data-a="send">${PH.confirm === key && who ? `Tap again to send $${fmt(n)} to ${esc(who.name)}` : 'Send'}</button>`
        : '<p class="ph-note">Nobody else is in the city right now. Players who are online show up here.</p>') +
      msg;
  } else {
    h =
      head('History') +
      bal +
      (b.led.length
        ? `<ul class="ph-led">${b.led
            .map(
              (t: any) =>
                `<li><span><b>${esc(KIND[t.k] || t.k)}</b><small>${esc(t.d)} · ${t.w === 'b' ? 'bank' : 'cash'} · ${ago(t.t)}</small></span><em class="${t.a < 0 ? 'neg' : 'pos'}">${t.a < 0 ? '-' : '+'}$${fmt(Math.abs(t.a))}</em></li>`,
            )
            .join('')}</ul>`
        : '<p class="ph-note">No transactions yet.</p>');
  }
  if (!force && h === last) return;
  // keep the amount box focused while typing (a rebuild would drop the caret)
  const f = document.activeElement as HTMLInputElement | null;
  const typing = f && el.contains(f) && f.name === 'amt';
  last = h;
  el.innerHTML = h;
  if (typing) {
    const i = el.querySelector('input[name="amt"]') as HTMLInputElement | null;
    if (i) (i.focus(), i.setSelectionRange(i.value.length, i.value.length));
  }
}
export function openPhone(tab: Tab = 'home') {
  ui();
  PH.open = true;
  PH.tab = tab;
  PH.msg = '';
  el!.hidden = false;
  document.body.classList.add('phone-open');
  btn?.setAttribute('aria-expanded', 'true');
  render(true);
}
function close() {
  PH.open = false;
  if (el) el.hidden = true;
  document.body.classList.remove('phone-open');
  btn?.setAttribute('aria-expanded', 'false');
}
/** citywar.ts: the authority's answer to a bank command. */
export function bankResult(c: any, r: any) {
  PH.busy = '';
  pend = null;
  if (!r.ok) return flash(r.why || 'That did not go through.', false);
  PH.amt = '';
  PH.confirm = '';
  const n = fmt(c.amt || 0);
  if (c.k === 'deposit') flash(`Deposited $${n}.`, true);
  else if (c.k === 'withdraw') flash(`Withdrew $${n}.`, true);
  else {
    const who = people().find((q) => q.id === c.to);
    flash(`Sent $${n}${who ? ' to ' + who.name : ''}.`, true);
  }
}
let tm = 0;
/** main.ts, every frame. */
export function updPhone(dt: number) {
  if (!btn) {
    const row = document.getElementById('hxQuick');
    if (!row) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'phoneBtn';
    btn.className = 'sbtn act-btn';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.title = 'Phone: your bank' + (isTouch ? '' : ' (P)');
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="18" r="1.2" fill="currentColor"/></svg><span>Phone</span>';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      PH.open ? close() : openPhone();
    });
    row.append(btn);
    addEventListener('keydown', (e) => {
      if (S.mode !== 'play' || e.repeat || SR.open) return;
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.code === 'KeyP') (e.preventDefault(), PH.open ? close() : openPhone());
      else if (e.code === 'Escape' && PH.open) close();
    });
  }
  btn.hidden = S.mode !== 'play';
  if (S.mode !== 'play' && PH.open) close();
  if (!PH.open || (tm -= dt) > 0) return;
  tm = 0.3;
  render();
}
export const PHONE_DEBUG = { PH, openPhone };
