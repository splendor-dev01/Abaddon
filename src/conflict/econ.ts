// The personal economy, jobs and errands of the living city, as the authority keeps them (rules.ts calls in here).
// Money is ABADDON credits: in-game only, never bought, never cashed out.
//
//   cash   what the character carries: paid by people on the street, spent on bribes, a quarter of it dropped on going down
//   bank   kept safe: job-board pay goes straight in; deposit and withdraw at an ATM (small fee) or a bank (free)
//   ledger the last transactions, each with an id; every credit and debit goes through pay()/charge() here
//
// Jobs come from two places. The job board (the phone) offers legitimate work near the player, paid into the bank.
// Errand givers are people who stop the player in the street with a request, paid in cash. Each job is a list of
// steps the authority checks against the player's validated position (go, pick up, drop, find, talk, escort), with
// twists decided when the job is made (a recipient who moved, a fragile parcel, a job that is not what it seemed).
// The client never reports a step as done and never names an amount: it sends accept / take / choose / abandon.
// No DOM, no three.js: runs in the page (solo), in Node and in the Cloudflare Durable Object.
import { PLACES, type Place } from './places.ts';

export type Tx = { id: number; t: number; a: number; w: 'c' | 'b'; k: string; d: string };
export type Rep = { work: number; kind: number; crime: number };
export type Step = {
  k: 'go' | 'pick' | 'drop' | 'find' | 'talk' | 'escort';
  x: number;
  z: number;
  r: number;
  label: string;
  /** find: the hidden spot (never sent to the client) */
  hx?: number;
  hz?: number;
};
export type Job = {
  id: string;
  tpl: string;
  title: string;
  from: string; // who asked
  giver?: string; // giver id (errands)
  pay: number;
  payTo: 'c' | 'b';
  steps: Step[];
  i: number;
  t0: number;
  until: number;
  st: 'open' | 'active' | 'done' | 'failed';
  note: string; // the latest line from the job (shown in the phone and on screen)
  fragile?: boolean;
  hp0?: number;
  damaged?: boolean;
  twist?: string;
  twistDone?: boolean;
  choice?: { q: string; opts: { k: string; label: string }[] };
  found?: number;
  bonusBy?: number;
};
export type Giver = {
  id: string;
  for: string; // the player it approached
  name: string;
  per: Personality;
  seed: number;
  x: number;
  z: number;
  st: 'waiting' | 'busy' | 'leaving';
  line: string;
  job: Job;
  until: number;
};
export type Econ = {
  bank: number;
  led: Tx[];
  rep: Rep;
  earned: number;
  done: number;
  job: Job | null;
  offers: Job[];
  offersAt: number;
  giverAt: number;
  /** errand givers this player kept the property of: they remember (crime, later phases) */
  grudges: string[];
  /** N18: the last banking requests by their request id, with the answer given (a retry gets the same answer) */
  rids?: { r: string; res: any }[];
  /** N18: money sent to other players today (UTC day) */
  sent?: { d: number; n: number };
};

export const ECON = {
  atmFee: 3,
  atmRange: 3.5,
  bankRange: 6,
  ledger: 40,
  maxMove: 100000, // largest single deposit / withdrawal
  downDrop: 0.25, // share of carried cash dropped on going down
  downDropMin: 20,
  giverFirst: 45, // s after entering the city before the first stranger asks for something
  giverGap: [110, 200], // s between strangers
  giverWait: 200, // s a stranger waits for an answer
  offersEvery: 150, // s between job-board refreshes
  talkRange: 4,
  // N18 banking app: bank-to-bank transfers between players
  sendMin: 1,
  sendMax: 10000, // largest single transfer
  sendDay: 25000, // most a player can send in a day (a cap on funnelling money between accounts)
  rids: 30, // banking requests remembered for retries
};

/* ---------------------------------------------------------------- places */
const P = (id: string) => PLACES.find((p) => p.id === id);
/** Banks: full-service branches (free deposits and withdrawals). Fictional names at real corners. */
export const BANKS = [
  { id: 'bank_mm', kind: 'bank' as const, name: 'Midtown Mercantile Bank', where: '7th Ave & W 42nd St', x: -822.8, z: 2808.4 },
  ...(['10th_50'].map(P).filter(Boolean) as Place[]).map((p) => ({ id: 'bank_hs', kind: 'bank' as const, name: 'Hudson Savings & Trust', where: p.name, x: p.x, z: p.z })),
];
/** Street ATMs (a small fee). */
export const ATMS = (['9th_44', '8th_47', '6th_45', '10th_42', '11th_48', '7th_51', '5th_43', '8th_55', '12th_45', '9th_39', '6th_52', '8th_38'].map(P).filter(Boolean) as Place[]).map(
  (p) => ({ id: 'atm_' + p.id, kind: 'atm' as const, name: 'ATM', where: p.name, x: p.x, z: p.z }),
);
export const MONEY_POINTS = [...BANKS, ...ATMS];

/* ---------------------------------------------------------------- people */
export type Personality = 'friendly' | 'nervous' | 'grumpy' | 'dramatic' | 'sarcastic' | 'shy' | 'confident' | 'odd';
export const PERSONALITIES: Personality[] = ['friendly', 'nervous', 'grumpy', 'dramatic', 'sarcastic', 'shy', 'confident', 'odd'];
const FIRST = ['Maria', 'Dev', 'Tasha', 'Luis', 'Grace', 'Omar', 'Rosa', 'Kenji', 'Brenda', 'Sal', 'Priya', 'Marcus', 'Ines', 'Walt', 'Nadia', 'Theo', 'Joy', 'Ray', 'Mei', 'Abdul', 'Carla', 'Vinnie', 'Shonda', 'Pete'];
const LAST = ['R.', 'K.', 'T.', 'M.', 'D.', 'O.', 'B.', 'S.', 'L.', 'W.'];

/** Opening lines by personality ({x} = what they want, said plainly). */
const OPEN: Record<Personality, string[]> = {
  friendly: ['Hey! You look like you know your way around. Could you help me out? {x}', 'Hi there, sorry to bother you. {x} I can pay.'],
  nervous: ['Oh thank God, someone who doesn\'t look busy. {x} Please?', 'Um, excuse me, sorry, hi. {x} I would do it myself but, you know. Traffic.'],
  grumpy: ['You. Yeah, you. {x} Don\'t make that face, it pays.', 'Forty minutes I\'ve been standing here. {x} Interested or not?'],
  dramatic: ['This is the worst day of my entire life. {x} You\'re my only hope.', 'Stop! Wait! Please! {x} My whole future depends on it. Probably.'],
  sarcastic: ['Great, a hero. Just what Midtown needed. {x} Think you can manage that?', 'Oh good, a volunteer. {x} I\'ll even pay you, imagine that.'],
  shy: ['Sorry... could I ask you something? {x}', 'I hate asking strangers. But... {x}'],
  confident: ['I\'ve got a job for someone reliable. You look reliable. {x}', 'Quick money, honest work. {x} Deal?'],
  odd: ['Psst. The pigeons said you\'d come. {x}', 'Don\'t look directly at the hot dog cart. Act natural. {x}'],
};
const DECLINE: Record<Personality, string[]> = {
  friendly: ['No worries! Have a good one.', 'All good, I\'ll find someone.'],
  nervous: ['Oh. Okay. Okay okay okay. I\'ll figure it out.', 'Right. Sure. Fine. Totally fine.'],
  grumpy: ['Typical.', 'Yeah, walk away. Everybody does.'],
  dramatic: ['Then I am doomed. DOOMED.', 'Remember this moment when you read about me in the paper.'],
  sarcastic: ['Wow. Inspiring stuff.', 'Shocking. Truly.'],
  shy: ['Oh... sorry for asking.', 'That\'s okay. Sorry.'],
  confident: ['Your loss.', 'Plenty of people want the work.'],
  odd: ['The pigeons will hear about this.', 'Interesting. Very interesting.'],
};
const THANKS: Record<Personality, string[]> = {
  friendly: ['You\'re a lifesaver, seriously. Here, take this.', 'Thank you so much! Here you go.'],
  nervous: ['You did it? You actually did it? Okay. Okay! Here!', 'Oh my God, thank you. Take it, take it.'],
  grumpy: ['Took you long enough. Here.', 'Fine. Good. Here\'s your money. Don\'t spend it on something stupid.'],
  dramatic: ['You SAVED me. I will name my firstborn after you. Here!', 'A hero walks among us. Take this, it\'s all I have. Not all I have. But a lot.'],
  sarcastic: ['Look at that, competence. Here.', 'Wow, you actually came back. Here\'s your reward.'],
  shy: ['Thank you... really. Here.', 'That means a lot. Here, please take it.'],
  confident: ['Knew I picked right. As promised.', 'Good work. Here\'s your cut.'],
  odd: ['The pigeons were right about you. Here.', 'Excellent. Your payment, in the traditional currency.'],
};

/* ---------------------------------------------------------------- helpers */
type Rng = () => number;
const pick = <T,>(r: Rng, a: T[]): T => a[Math.floor(r() * a.length) % a.length];
const d2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
/** A corner between lo and hi metres from (x, z), preferring the middle of the band. */
function placeNear(r: Rng, x: number, z: number, lo: number, hi: number, not: string[] = []): Place | null {
  const c = PLACES.filter((p) => {
    const d = d2(p.x, p.z, x, z);
    return d >= lo && d <= hi && !not.includes(p.id);
  });
  return c.length ? pick(r, c) : null;
}
const nearest = (x: number, z: number) => PLACES.reduce((a, p) => (d2(p.x, p.z, x, z) < d2(a.x, a.z, x, z) ? p : a), PLACES[0]);
const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

export function newEcon(now: number): Econ {
  return { bank: 0, led: [], rep: { work: 0, kind: 0, crime: 0 }, earned: 0, done: 0, job: null, offers: [], offersAt: 0, giverAt: now + ECON.giverFirst, grudges: [] };
}

/* ---------------------------------------------------------------- job templates */
type Make = (r: Rng, x: number, z: number, now: number, id: string, from: string) => Job | null;
const job = (o: Partial<Job> & Pick<Job, 'id' | 'tpl' | 'title' | 'from' | 'pay' | 'payTo' | 'steps' | 'until' | 'note'>): Job => ({ i: 0, t0: 0, st: 'open', ...o });

/** Job board: a parcel from a pickup corner to a customer. Twists: the customer moved; the parcel is fragile. */
const parcel: Make = (r, x, z, now, id, from) => {
  const a = placeNear(r, x, z, 60, 260);
  if (!a) return null;
  const b = placeNear(r, a.x, a.z, 280, 750, [a.id]);
  if (!b) return null;
  const d = d2(x, z, a.x, a.z) + d2(a.x, a.z, b.x, b.z);
  const fragile = r() < 0.3;
  return job({
    id,
    tpl: 'parcel',
    title: fragile ? 'Fragile parcel' : 'Parcel delivery',
    from,
    pay: round5(30 + d * 0.11 + (fragile ? 25 : 0)),
    payTo: 'b',
    steps: [
      { k: 'pick', x: a.x, z: a.z, r: 4, label: `Collect the parcel at ${a.name}` },
      { k: 'drop', x: b.x, z: b.z, r: 4, label: `Deliver it to ${b.name}` },
    ],
    until: 0, // set when taken: d / 3.2 m/s + 90 s
    bonusBy: Math.round(d / 4.5 + 40),
    fragile,
    twist: r() < 0.3 ? 'moved' : '',
    note: fragile ? 'Glassware. Do not get hit while carrying it.' : 'Standard delivery. A tip if you are quick.',
  });
};
/** Job board: a security round, four checkpoints in order. */
const patrol: Make = (r, x, z, now, id, from) => {
  const pts: Place[] = [];
  let cx = x,
    cz = z;
  for (let i = 0; i < 4; i++) {
    const p = placeNear(r, cx, cz, 90, 220, pts.map((q) => q.id));
    if (!p) return null;
    pts.push(p);
    cx = p.x;
    cz = p.z;
  }
  let d = d2(x, z, pts[0].x, pts[0].z);
  for (let i = 1; i < 4; i++) d += d2(pts[i - 1].x, pts[i - 1].z, pts[i].x, pts[i].z);
  return job({
    id,
    tpl: 'patrol',
    title: 'Security round',
    from,
    pay: round5(45 + d * 0.09),
    payTo: 'b',
    steps: pts.map((p, i) => ({ k: 'go' as const, x: p.x, z: p.z, r: 6, label: `Checkpoint ${i + 1} of 4: ${p.name}` })),
    until: 0,
    bonusBy: Math.round(d / 5 + 30),
    note: 'Check in at every corner in order. The client is paying for punctuality.',
  });
};
/** Errand: carry boxes between their van and a door down the block, three times. */
const moving: Make = (r, x, z, now, id, from) => {
  const van = nearest(x, z);
  const door = placeNear(r, van.x, van.z, 60, 130, [van.id]);
  if (!door) return null;
  const steps: Step[] = [];
  for (let i = 0; i < 3; i++) {
    steps.push({ k: 'pick', x: van.x, z: van.z, r: 4.5, label: `Grab box ${i + 1} of 3 from the van (${van.name})` });
    steps.push({ k: 'drop', x: door.x, z: door.z, r: 4.5, label: `Carry it to the door at ${door.name}` });
  }
  const d = d2(van.x, van.z, door.x, door.z) * 6;
  return job({ id, tpl: 'moving', title: 'Moving day', from, pay: round5(40 + d * 0.1), payTo: 'c', steps, until: 0, note: 'Three boxes. One of them rattles. Don\'t ask.' });
};
/** Errand: a lost wallet somewhere in an area; return it, or keep it. */
const wallet: Make = (r, x, z, now, id, from) => {
  const spot = placeNear(r, x, z, 120, 330);
  if (!spot) return null;
  const ang = r() * Math.PI * 2,
    off = 12 + r() * 22;
  return job({
    id,
    tpl: 'wallet',
    title: 'Lost wallet',
    from,
    pay: round5(50 + r() * 30),
    payTo: 'c',
    steps: [
      { k: 'find', x: spot.x + Math.cos(ang) * off, z: spot.z + Math.sin(ang) * off, r: 45, hx: spot.x, hz: spot.z, label: 'Search the area for the wallet' },
      { k: 'talk', x, z, r: ECON.talkRange, label: `Bring it back to ${from}` },
    ],
    until: 0,
    found: round5(60 + r() * 90),
    note: 'Brown leather, a photo of a dog inside. The dog is very important.',
  });
};
/** Errand: a relative who wandered off; find them and walk them back. */
const missing: Make = (r, x, z, now, id, from) => {
  const spot = placeNear(r, x, z, 150, 380);
  if (!spot) return null;
  const ang = r() * Math.PI * 2,
    off = 10 + r() * 25;
  const who = pick(r, ['my uncle Frank', 'my grandmother', 'my little brother', 'my roommate', 'my aunt Lou']);
  return job({
    id,
    tpl: 'missing',
    title: 'Missing person',
    from,
    pay: round5(70 + r() * 40),
    payTo: 'c',
    steps: [
      { k: 'find', x: spot.x + Math.cos(ang) * off, z: spot.z + Math.sin(ang) * off, r: 50, hx: spot.x, hz: spot.z, label: `Find ${who} around here` },
      { k: 'escort', x, z, r: ECON.talkRange + 1, label: `Walk them back to ${from}` },
    ],
    until: 0,
    note: `${who[0].toUpperCase() + who.slice(1)} went for a walk two hours ago. They do this.`,
  });
};
/** Errand: a shopkeeper's restock run to a supplier and back. */
const restock: Make = (r, x, z, now, id, from) => {
  const s = placeNear(r, x, z, 200, 480);
  if (!s) return null;
  const d = d2(x, z, s.x, s.z) * 2;
  return job({
    id,
    tpl: 'restock',
    title: 'Restock run',
    from,
    pay: round5(35 + d * 0.1),
    payTo: 'c',
    steps: [
      { k: 'pick', x: s.x, z: s.z, r: 4, label: `Pick up the order at the supplier, ${s.name}` },
      { k: 'talk', x, z, r: ECON.talkRange, label: `Bring it back to ${from}'s shop` },
    ],
    until: 0,
    bonusBy: Math.round(d / 4.5 + 30),
    note: 'Two crates of soda and a mystery box. The mystery box is also soda.',
  });
};
/** Errand: a strange courier job that pays too well. Twist: nobody is there, bring it back for double. */
const sketchy: Make = (r, x, z, now, id, from) => {
  const b = placeNear(r, x, z, 300, 650);
  if (!b) return null;
  return job({
    id,
    tpl: 'sketchy',
    title: 'Do not open the bag',
    from,
    pay: round5(90 + r() * 40),
    payTo: 'c',
    steps: [{ k: 'drop', x: b.x, z: b.z, r: 4, label: `Leave the bag at ${b.name}. Don't open it.` }],
    until: 0,
    bonusBy: 0,
    twist: r() < 0.4 ? 'nobody' : '',
    note: 'Three minutes. Don\'t open it. Don\'t shake it. Don\'t ask.',
  });
};
export const BOARD: Record<string, Make> = { parcel, patrol };
export const ERRANDS: Record<string, Make> = { moving, wallet, missing, restock, sketchy };
/** What a stranger asks, in plain words (goes in the opening line). */
const ASK: Record<string, string[]> = {
  moving: ['I\'m moving and my so-called friends bailed. Can you carry some boxes?', 'My van\'s double-parked and these boxes won\'t carry themselves.'],
  wallet: ['I lost my wallet somewhere near here. Can you help me look?', 'My wallet fell out of my bag, I think a few blocks that way.'],
  missing: ['Someone in my family wandered off and isn\'t answering the phone. Can you help me find them?', 'I can\'t find my relative. They were just here!'],
  restock: ['My delivery guy quit this morning. Can you pick up an order for my shop?', 'I need stock picked up from my supplier before the evening rush.'],
  sketchy: ['I need a bag taken across town. Quickly. Quietly. It pays well.', 'Small job. One bag. You don\'t look inside. Easy money.'],
};

/* ---------------------------------------------------------------- money (every credit and debit goes through here) */
function tx(A: any, p: any, a: number, w: 'c' | 'b', k: string, d: string) {
  const e: Econ = econ(A, p);
  A.s.txSeq = (A.s.txSeq || 0) + 1;
  e.led.unshift({ id: A.s.txSeq, t: A.s.now, a, w, k, d });
  if (e.led.length > ECON.ledger) e.led.length = ECON.ledger;
}
export function econ(A: any, p: any): Econ {
  if (!p.econ) p.econ = newEcon(A.s.now);
  return p.econ;
}
/** Pay a player (amount > 0) into cash or the bank. */
export function pay(A: any, p: any, amt: number, w: 'c' | 'b', k: string, d: string) {
  amt = Math.max(0, Math.round(amt));
  if (!amt) return;
  const e = econ(A, p);
  if (w === 'c') p.cash += amt;
  else e.bank += amt;
  e.earned += amt;
  tx(A, p, amt, w, k, d);
}
/** Take money from cash (the caller checked the balance). */
export function charge(A: any, p: any, amt: number, k: string, d: string) {
  amt = Math.max(0, Math.round(amt));
  if (!amt) return;
  p.cash = Math.max(0, p.cash - amt);
  tx(A, p, -amt, 'c', k, d);
}
export const nearMoney = (x: number, z: number) =>
  MONEY_POINTS.find((m) => d2(x, z, m.x, m.z) <= (m.kind === 'bank' ? ECON.bankRange : ECON.atmRange) + 0.5) || null;

export function bankCmd(A: any, p: any, kind: 'deposit' | 'withdraw', amount: any) {
  if (p.st !== 'ACTIVE') return { ok: false, why: 'Not now.' };
  const at = nearMoney(p.x, p.z);
  if (!at) return { ok: false, why: 'You need to be at an ATM or a bank.' };
  const amt = Math.floor(Number(amount));
  if (!Number.isFinite(amt) || amt <= 0 || amt > ECON.maxMove) return { ok: false, why: 'Enter an amount.' };
  const e = econ(A, p);
  const fee = at.kind === 'atm' ? ECON.atmFee : 0;
  if (kind === 'deposit') {
    if (amt > p.cash) return { ok: false, why: `You only carry $${p.cash}.` };
    p.cash -= amt;
    e.bank += amt;
    tx(A, p, -amt, 'c', 'deposit', `Deposit at ${at.name}, ${at.where}`);
    tx(A, p, amt, 'b', 'deposit', `Deposit at ${at.name}, ${at.where}`);
    if (fee && e.bank >= fee) {
      e.bank -= fee;
      tx(A, p, -fee, 'b', 'fee', 'ATM fee');
    }
  } else {
    if (amt + fee > e.bank) return { ok: false, why: `Your balance is $${e.bank}${fee ? ` (the ATM charges ${fee})` : ''}.` };
    e.bank -= amt + fee;
    p.cash += amt;
    tx(A, p, -amt, 'b', 'withdraw', `Withdrawal at ${at.name}, ${at.where}`);
    if (fee) tx(A, p, -fee, 'b', 'fee', 'ATM fee');
    tx(A, p, amt, 'c', 'withdraw', `Withdrawal at ${at.name}, ${at.where}`);
  }
  return { ok: true, a: { cash: p.cash, bank: e.bank, at: at.id } };
}
/** N18: the banking app. Every request carries a request id (rid): the same rid again gets the first answer back and
 * changes nothing, so a retried tap or a resent message can never move money twice. One authority, one thread: the
 * checks and the moves happen together, and no balance can go below zero. */
export function bankAct(A: any, p: any, c: { k?: string; n?: any; to?: string; rid?: string }) {
  if (p.bot) return { ok: false, why: 'bots do not bank' };
  const rid = typeof c.rid === 'string' ? c.rid.slice(0, 40) : '';
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(rid)) return { ok: false, why: 'Try that again.' };
  const e = econ(A, p);
  e.rids = e.rids || [];
  const seen = e.rids.find((q) => q.r === rid);
  if (seen) return { ...seen.res, again: true };
  const res = bankRun(A, p, c);
  e.rids.unshift({ r: rid, res });
  if (e.rids.length > ECON.rids) e.rids.length = ECON.rids;
  return res;
}
function bankRun(A: any, p: any, c: { k?: string; n?: any; to?: string }): any {
  if (c.k === 'deposit' || c.k === 'withdraw') return bankCmd(A, p, c.k, c.n);
  if (c.k !== 'send') return { ok: false, why: 'bad command' };
  const s = A.s;
  const q = typeof c.to === 'string' ? s.players[c.to] : null;
  if (!q || q.bot) return { ok: false, why: 'Nobody by that name in the city.' };
  if (q.id === p.id) return { ok: false, why: 'That is your own account.' };
  const amt = Math.floor(Number(c.n));
  if (!Number.isFinite(amt) || amt < ECON.sendMin) return { ok: false, why: 'Enter an amount.' };
  if (amt > ECON.sendMax) return { ok: false, why: `At most $${ECON.sendMax.toLocaleString('en-US')} in one transfer.` };
  const e = econ(A, p);
  const day = Math.floor(s.now / 86400);
  if (!e.sent || e.sent.d !== day) e.sent = { d: day, n: 0 };
  if (e.sent.n + amt > ECON.sendDay) return { ok: false, why: `You can send $${(ECON.sendDay - e.sent.n).toLocaleString('en-US')} more today.` };
  if (amt > e.bank) return { ok: false, why: `Your bank balance is $${e.bank.toLocaleString('en-US')}.` };
  const f = econ(A, q);
  e.bank -= amt;
  f.bank += amt;
  e.sent.n += amt;
  tx(A, p, -amt, 'b', 'send', `Sent to ${q.name}`);
  tx(A, q, amt, 'b', 'recv', `From ${p.name}`);
  A.ev('bank', `${p.name} sent you $${amt.toLocaleString('en-US')}.`, { to: q.id });
  return { ok: true, a: { bank: e.bank, to: q.id, n: amt, left: ECON.sendDay - e.sent.n } };
}
/** server/hub.ts: a saved bank balance and history, cleaned (only finite numbers and short strings). */
export function cleanBank(bank: any, led: any): { bank: number; led: Tx[] } {
  const b = Number(bank);
  const out = { bank: Number.isFinite(b) && b > 0 ? Math.min(1e9, Math.floor(b)) : 0, led: [] as Tx[] };
  if (Array.isArray(led))
    for (const t of led.slice(0, ECON.ledger)) {
      if (!t || typeof t !== 'object') continue;
      const a = Number(t.a), id = Number(t.id), tt = Number(t.t);
      if (!Number.isFinite(a) || !Number.isFinite(id) || !Number.isFinite(tt)) continue;
      out.led.push({ id, t: tt, a: Math.round(a), w: t.w === 'b' ? 'b' : 'c', k: String(t.k || '').slice(0, 16), d: String(t.d || '').slice(0, 80) });
    }
  return out;
}
/** What the banking app shows its owner: balances, today's sending room, the nearest money point, the ledger. */
export function bankView(A: any, p: any) {
  const e = econ(A, p);
  const day = Math.floor(A.s.now / 86400);
  const at = nearMoney(p.x, p.z);
  return {
    bank: e.bank,
    led: e.led.slice(0, 25),
    left: ECON.sendDay - (e.sent && e.sent.d === day ? e.sent.n : 0),
    at: at ? { id: at.id, kind: at.kind, name: at.name, where: at.where } : null,
  };
}

/** On going down: a share of the cash carried falls in the street (anyone can pick it up). */
export function dropCash(A: any, p: any) {
  if (p.bot || p.cash < ECON.downDropMin) return;
  const amt = Math.floor(p.cash * ECON.downDrop);
  if (amt <= 0) return;
  charge(A, p, amt, 'lost', 'Dropped when you went down');
  const s = A.s;
  s.items = s.items || {};
  const id = 'i' + s.nextId++;
  s.items[id] = { id, k: 'cash', amt, x: p.x + (A.rng() - 0.5), z: p.z + (A.rng() - 0.5), t: s.now };
}
export function pickCash(A: any, p: any, it: any) {
  delete A.s.items[it.id];
  pay(A, p, it.amt, 'c', 'found', 'Cash picked up in the street');
  return { ok: true, a: { cash: it.amt } };
}

/* ---------------------------------------------------------------- jobs */
function startJob(A: any, p: any, j: Job) {
  const s = A.s;
  j.st = 'active';
  j.i = 0;
  j.t0 = s.now;
  // the time allowed: walking pace over the whole route, plus slack (searching takes longer)
  let d = 0,
    x = p.x,
    z = p.z;
  for (const st of j.steps) {
    d += d2(x, z, st.x, st.z);
    x = st.x;
    z = st.z;
  }
  const finds = j.steps.filter((q) => q.k === 'find').length;
  j.until = s.now + Math.round(d / 2.6 + 90 + finds * 150);
  if (j.bonusBy) j.bonusBy = s.now + Math.round(d / 4.2 + 30);
  econ(A, p).job = j;
}
export function jobCmd(A: any, p: any, c: { act: string; id?: string; c?: string }) {
  const s = A.s;
  const e = econ(A, p);
  if (p.bot) return { ok: false, why: 'bots do not work' };
  switch (c.act) {
    case 'take': {
      if (p.st !== 'ACTIVE') return { ok: false, why: 'Not now.' };
      if (e.job) return { ok: false, why: 'Finish or drop your current job first.' };
      const j = e.offers.find((o) => o.id === c.id);
      if (!j) return { ok: false, why: 'That job is no longer available.' };
      e.offers = e.offers.filter((o) => o !== j);
      startJob(A, p, j);
      A.ev('job', `Job taken: ${j.title}. ${j.steps[0].label}.`, { to: p.id });
      return { ok: true, a: { job: j.id } };
    }
    case 'accept': {
      if (p.st !== 'ACTIVE') return { ok: false, why: 'Not now.' };
      if (e.job) return { ok: false, why: 'Finish or drop your current job first.' };
      const g: Giver | undefined = s.givers && s.givers[c.id!];
      if (!g || g.for !== p.id || g.st !== 'waiting') return { ok: false, why: 'They are not asking any more.' };
      if (d2(p.x, p.z, g.x, g.z) > ECON.talkRange + 1.5) return { ok: false, why: 'Get closer.' };
      g.st = 'busy';
      g.until = s.now + 1800;
      startJob(A, p, g.job);
      A.ev('job', `${g.name}: "Thank you!" ${g.job.steps[0].label}.`, { to: p.id });
      return { ok: true, a: { job: g.job.id } };
    }
    case 'decline': {
      const g: Giver | undefined = s.givers && s.givers[c.id!];
      if (!g || g.for !== p.id || g.st !== 'waiting') return { ok: false, why: 'They are not asking any more.' };
      g.st = 'leaving';
      g.until = s.now + 6;
      g.line = pick(A.rng, DECLINE[g.per]);
      e.giverAt = s.now + ECON.giverGap[0];
      return { ok: true, a: { line: g.line } };
    }
    case 'abandon': {
      if (!e.job) return { ok: false, why: 'No job.' };
      failJob(A, p, 'You dropped the job.');
      return { ok: true };
    }
    case 'choose': {
      const j = e.job;
      if (!j || !j.choice) return { ok: false, why: 'Nothing to decide.' };
      if (!j.choice.opts.some((o) => o.k === c.c)) return { ok: false, why: 'bad choice' };
      return choose(A, p, j, c.c!);
    }
    case 'board': {
      refreshOffers(A, p, true);
      return { ok: true, a: { n: e.offers.length } };
    }
  }
  return { ok: false, why: 'unknown job action' };
}
function giverOf(A: any, j: Job): Giver | null {
  return (j.giver && A.s.givers && A.s.givers[j.giver]) || null;
}
function finishJob(A: any, p: any, extra = 0, line = '') {
  const e = econ(A, p);
  const j = e.job!;
  const s = A.s;
  let amt = j.pay + extra;
  const bits: string[] = [];
  if (j.damaged) {
    amt = Math.round(amt / 2);
    bits.push('half pay: the parcel got damaged');
  } else if (j.bonusBy && s.now <= j.bonusBy) {
    const tip = round5(j.pay * 0.25);
    amt += tip;
    bits.push(`a $${tip} tip for speed`);
  }
  j.st = 'done';
  e.job = null;
  e.done++;
  e.rep.work += 1;
  if (j.giver) e.rep.kind += 1;
  pay(A, p, amt, j.payTo, 'job', `${j.title} (${j.from})`);
  const g = giverOf(A, j);
  if (g) {
    g.line = line || pick(A.rng, THANKS[g.per]);
    g.st = 'leaving';
    g.until = s.now + 8;
  }
  A.ev('jobdone', `${j.title} done: +$${amt} ${j.payTo === 'b' ? 'paid into your bank' : 'in cash'}${bits.length ? ' (' + bits.join(', ') + ')' : ''}.`, { to: p.id, a: { amt, w: j.payTo, line: g ? g.line : '' } });
  A.ev('feed', feedLine(j, p), { a: { tpl: j.tpl } });
  econ(A, p).giverAt = Math.max(e.giverAt, s.now + ECON.giverGap[0] * 0.6);
}
function failJob(A: any, p: any, why: string) {
  const e = econ(A, p);
  const j = e.job;
  if (!j) return;
  j.st = 'failed';
  e.job = null;
  e.rep.work = Math.max(0, e.rep.work - 0.5);
  const g = giverOf(A, j);
  if (g) {
    g.st = 'leaving';
    g.until = A.s.now + 4;
  }
  A.ev('jobfail', `${j.title} failed: ${why}`, { to: p.id });
}
function choose(A: any, p: any, j: Job, k: string) {
  const e = econ(A, p);
  j.choice = undefined;
  if (k === 'keep') {
    // the wallet's cash is yours; the owner gets nothing and remembers your face
    const g = giverOf(A, j);
    j.st = 'done';
    e.job = null;
    e.rep.crime += 1;
    if (g) {
      e.grudges.push(g.name);
      if (e.grudges.length > 20) e.grudges.shift();
      g.st = 'leaving';
      g.until = A.s.now + 2;
    }
    pay(A, p, j.found || 0, 'c', 'kept', `Kept ${j.from}'s wallet`);
    A.ev('job', `You keep the wallet: +$${j.found}. ${j.from} will remember your face.`, { to: p.id });
    return { ok: true, a: { kept: j.found } };
  }
  j.i = j.steps.findIndex((q) => q.k === 'talk');
  j.note = `Bring the wallet back to ${j.from}.`;
  return { ok: true };
}
/** Advance active jobs on the player's validated position; make offers and strangers. Called by the authority's tick. */
export function tickEcon(A: any, p: any) {
  const s = A.s;
  if (p.bot) return;
  const e = econ(A, p);
  const j = e.job;
  if (j && j.st === 'active') {
    if (p.st !== 'ACTIVE') {
      if (p.st === 'ARRESTED' || p.st === 'IMPRISONED') failJob(A, p, 'you were arrested.');
      else if (j.fragile && j.i > 0) failJob(A, p, 'the parcel broke when you went down.');
      return;
    }
    if (s.now > j.until) return failJob(A, p, 'out of time.');
    const st = j.steps[j.i];
    if (st && !j.choice) {
      if (j.fragile && j.hp0 !== undefined && p.hp < j.hp0 - 20 && !j.damaged) {
        j.damaged = true;
        j.note = 'Something crunched inside the parcel. Deliver it anyway.';
        A.ev('job', 'You took a hit: something crunched inside the parcel.', { to: p.id });
      }
      const tx2 = st.k === 'find' ? st.hx! : st.x,
        tz2 = st.k === 'find' ? st.hz! : st.z;
      const r = st.k === 'find' ? 4 : st.r;
      if (d2(p.x, p.z, tx2, tz2) <= r) stepDone(A, p, j, st);
    }
  }
  if (p.st !== 'ACTIVE' || p.inPrison) return;
  refreshOffers(A, p, false);
  // a stranger with a request, now and then, when the player is free
  if (!e.job && s.now >= e.giverAt && !Object.values(s.givers || {}).some((g: any) => g.for === p.id)) spawnGiver(A, p);
}
function stepDone(A: any, p: any, j: Job, st: Step) {
  const s = A.s;
  if (st.k === 'pick' && j.fragile) j.hp0 = p.hp;
  // twists, decided when the job was made
  if (st.k === 'drop' && j.twist === 'moved' && !j.twistDone) {
    const c = placeNear(A.rng, st.x, st.z, 100, 260);
    if (c) {
      j.twistDone = true;
      j.steps.splice(j.i + 1, 0, { k: 'drop', x: c.x, z: c.z, r: 4, label: `The customer moved: deliver to ${c.name}` });
      j.pay = round5(j.pay * 1.2);
      j.until += Math.round(d2(st.x, st.z, c.x, c.z) / 2.6 + 30);
      j.i++;
      j.note = pick(A.rng, ['The doorman: "She moved out last week. Left a forwarding address, though."', 'A neighbour in a bathrobe: "Wrong building, pal. They\'re over on the next block now."']);
      A.ev('job', `${j.note} ${j.steps[j.i].label}.`, { to: p.id });
      return;
    }
  }
  if (st.k === 'drop' && j.twist === 'nobody' && !j.twistDone) {
    const g = giverOf(A, j);
    if (g) {
      j.twistDone = true;
      j.steps.push({ k: 'talk', x: g.x, z: g.z, r: ECON.talkRange, label: `Bring the bag back to ${j.from}` });
      j.pay = round5(j.pay * 1.8);
      j.until = s.now + Math.round(d2(st.x, st.z, g.x, g.z) / 2.6 + 90);
      j.i++;
      j.note = 'Nobody here. Your phone buzzes: "Change of plans. Bring it back. I\'ll pay double. Don\'t ask."';
      A.ev('job', j.note, { to: p.id });
      return;
    }
  }
  if (st.k === 'find' && j.tpl === 'wallet') {
    j.i++;
    j.note = `Found it. $${j.found} inside. You could just keep it...`;
    j.choice = { q: `The wallet has $${j.found} in it.`, opts: [{ k: 'return', label: `Return it to ${j.from}` }, { k: 'keep', label: `Keep the cash (+${j.found})` }] };
    A.ev('job', `You found the wallet. $${j.found} inside.`, { to: p.id });
    return;
  }
  if (st.k === 'find' && j.tpl === 'missing') {
    j.note = pick(A.rng, ['"Oh, hi! Is it dinner time already?"', '"I was just looking at the pigeons. Very interesting pigeons."', '"Am I in trouble? I feel like I\'m in trouble."']);
    A.ev('job', `Found them. ${j.note}`, { to: p.id, a: { follow: true } });
  }
  j.i++;
  if (j.i >= j.steps.length) return finishJob(A, p);
  A.ev('jobstep', j.steps[j.i].label + '.', { to: p.id });
}
function refreshOffers(A: any, p: any, force: boolean) {
  const s = A.s;
  const e = econ(A, p);
  if (!force && s.now - e.offersAt < ECON.offersEvery && e.offers.length) return;
  e.offersAt = s.now;
  const out: Job[] = [];
  const kinds = Object.keys(BOARD);
  for (let n = 0; n < 6 && out.length < 3; n++) {
    const k = kinds[n % kinds.length];
    const from = pick(A.rng, k === 'parcel' ? ['FastLane Couriers', 'Bodega Express', 'Midtown Parcel Co.', 'Hudson Freight'] : ['Gotham Guard Services', 'Eighth Ave Merchants', 'Hell\'s Kitchen Block Assoc.']);
    const j = BOARD[k](A.rng, p.x, p.z, s.now, 'j' + s.nextId++, from);
    if (j) out.push(j);
  }
  e.offers = out;
}
function spawnGiver(A: any, p: any) {
  const s = A.s;
  const e = econ(A, p);
  e.giverAt = s.now + ECON.giverGap[0] + A.rng() * (ECON.giverGap[1] - ECON.giverGap[0]);
  // a corner a short walk away, in the street (never inside a building on the server)
  const at = placeNear(A.rng, p.x, p.z, 25, 110);
  if (!at) return;
  if (A.walls && A.walls.depth(at.x, at.z) > 0) return;
  const per = pick(A.rng, PERSONALITIES);
  const name = `${pick(A.rng, FIRST)} ${pick(A.rng, LAST)}`;
  const kinds = Object.keys(ERRANDS);
  const k = pick(A.rng, kinds);
  const id = 'g' + s.nextId++;
  const j = ERRANDS[k](A.rng, at.x, at.z, s.now, 'j' + s.nextId++, name);
  if (!j) return;
  j.giver = id;
  s.givers = s.givers || {};
  s.givers[id] = { id, for: p.id, name, per, seed: Math.floor(A.rng() * 1e6), x: at.x, z: at.z, st: 'waiting', line: pick(A.rng, OPEN[per]).replace('{x}', pick(A.rng, ASK[k])), job: j, until: s.now + ECON.giverWait };
}
/** Strangers leave when they are done, refused, or tired of waiting. */
export function tickGivers(A: any) {
  const s = A.s;
  if (!s.givers) return;
  for (const g of Object.values(s.givers) as Giver[]) {
    const p = s.players[g.for];
    if (!p) {
      delete s.givers[g.id];
      continue;
    }
    if (g.st === 'busy') {
      const live = p.econ && p.econ.job && p.econ.job.id === g.job.id;
      if (!live) {
        g.st = 'leaving';
        g.until = s.now + 4;
      }
      continue;
    }
    if (s.now > g.until) delete s.givers[g.id];
  }
}
function feedLine(j: Job, p: any) {
  const n = p.name;
  switch (j.tpl) {
    case 'parcel':
      return j.damaged ? `Courier delivers parcel to Midtown customer, who describes the contents as "now in several pieces".` : `${n} completes another Midtown delivery.`;
    case 'patrol':
      return `Security round completed in Midtown. Nothing to report, says ${n}, which is how they like it.`;
    case 'moving':
      return `Local resident finishes moving with help from ${n}. One box still rattles.`;
    case 'wallet':
      return `Lost wallet returned to its owner. "The dog photo is the important part," owner insists.`;
    case 'missing':
      return `Missing relative found safe in Midtown, reportedly "just looking at pigeons".`;
    case 'restock':
      return `Midtown shop restocked in time for the evening rush thanks to ${n}.`;
    case 'sketchy':
      return `Mysterious bag changes hands in Midtown. Nobody knows what was inside. Nobody asks.`;
  }
  return `${n} finishes a job in Midtown.`;
}
/** What the player's own view carries about money and work (the find spot stays hidden). */
export function econView(A: any, p: any) {
  const e = econ(A, p);
  const hideFind = (j: Job | null) =>
    j && {
      ...j,
      steps: j.steps.map((q) => ({ k: q.k, x: q.x, z: q.z, r: q.r, label: q.label })),
      // how close the search is: 0 cold .. 3 very warm (only during a find step)
      warm: j.steps[j.i] && j.steps[j.i].k === 'find' ? warmth(p, j.steps[j.i]) : undefined,
    };
  return { bank: e.bank, led: e.led.slice(0, 25), rep: e.rep, earned: e.earned, done: e.done, job: hideFind(e.job), offers: e.offers.map((o) => ({ id: o.id, title: o.title, from: o.from, pay: o.pay, payTo: o.payTo, note: o.note, first: o.steps[0].label, n: o.steps.length })) };
}
function warmth(p: any, st: Step) {
  const d = d2(p.x, p.z, st.hx!, st.hz!);
  return d < 12 ? 3 : d < 25 ? 2 : d < 45 ? 1 : 0;
}
/** Strangers as everyone sees them (their request only to the one they approached). */
export function giversView(A: any, me?: string) {
  const out: any = {};
  for (const g of Object.values(A.s.givers || {}) as Giver[])
    out[g.id] = { id: g.id, for: g.for, name: g.name, per: g.per, seed: g.seed, x: g.x, z: g.z, st: g.st, line: g.for === me || g.st === 'leaving' ? g.line : '', title: g.for === me ? g.job.title : '', pay: g.for === me ? g.job.pay : 0, tpl: g.job.tpl };
  return out;
}
