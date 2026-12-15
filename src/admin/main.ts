// ABADDON Admin — the private player-statistics dashboard (admin.html).
//
// Seven numbers, polled from GET /admin/api/statistics every 20 seconds. The page holds no secrets: it signs in
// through Supabase Auth with the project's publishable key (public by design, handed out at /config) and sends
// the session's access token with every request. The server verifies the token and checks the admin_users table
// itself — the page never claims any permission of its own. The session uses the same localStorage key as the
// game (abaddon.session), so signing in once works in both.
//
// Failure behaviour is deliberate: a failed request keeps the last real numbers on screen, shows a discreet
// stale-data warning, and never replaces anything with zeroes. Polling pauses while the tab is hidden.
import './admin.css';

type Session = { access_token: string; refresh_token: string; expires_at: number; email: string };
type Stats = {
  active_players: number;
  all_time_players: number;
  all_time_villains: number;
  active_villains: number;
  all_time_heroes: number;
  active_heroes: number;
  active_accounts: number;
  all_time_traffic: number;
  updated_at: string;
};

const KEY = 'abaddon.session';
/** Poll interval: within the 15–30 s the dashboard asks for, and gentle on the server. */
const POLL_MS = 20_000;
const KEYS: (keyof Stats)[] = [
  'active_players',
  'all_time_players',
  'all_time_villains',
  'active_villains',
  'all_time_heroes',
  'active_heroes',
  'active_accounts',
  'all_time_traffic',
];

const $ = (id: string) => document.getElementById(id)!;
let session: Session | null = null;
let cfg: { supabaseUrl: string; publishableKey: string } | null = null;
let authorized = false;
let inFlight = false;
let timer: ReturnType<typeof setInterval> | null = null;
/** The last answer that actually arrived, kept through failures so the numbers never go blank or fake. */
let lastOk: Stats | null = null;

try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s && s.access_token) session = s;
} catch (e) {}

function store(s: Session | null) {
  session = s;
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch (e) {}
}

async function getConfig() {
  if (cfg) return cfg;
  const r = await fetch('/config', { cache: 'no-store' });
  const d = await r.json().catch(() => ({}));
  cfg = { supabaseUrl: String(d.supabaseUrl || ''), publishableKey: String(d.publishableKey || '') };
  return cfg;
}

async function authPost(path: string, body: any, bearer?: string): Promise<any> {
  const c = await getConfig();
  if (!c.supabaseUrl || !c.publishableKey) throw new Error('This server is not connected to Supabase.');
  const h: Record<string, string> = { apikey: c.publishableKey, 'content-type': 'application/json' };
  if (bearer) h.authorization = 'Bearer ' + bearer;
  const r = await fetch(c.supabaseUrl.replace(/\/+$/, '') + '/auth/v1/' + path, {
    method: 'POST',
    headers: h,
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error(d.msg || d.error_description || d.message || d.error || 'Sign-in failed (' + r.status + ')');
  return d;
}
function fromAuth(d: any, email?: string): Session | null {
  if (!d || !d.access_token || !d.refresh_token) return null;
  return {
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
    email: (d.user && d.user.email) || email || '',
  };
}
async function refresh(): Promise<boolean> {
  if (!session) return false;
  try {
    const s = fromAuth(await authPost('token?grant_type=refresh_token', { refresh_token: session.refresh_token }), session.email);
    store(s);
    return !!s;
  } catch (e) {
    store(null);
    return false;
  }
}

function authError(message: string, code: number): Error {
  const e = new Error(message) as Error & { code: number };
  e.code = code;
  return e;
}

/** One statistics request; refreshes the session once on 401; throws with .code for 401/403. */
async function fetchStats(): Promise<Stats> {
  if (!session) throw authError('Sign in required.', 401);
  const send = () =>
    fetch('/admin/api/statistics', {
      headers: { authorization: 'Bearer ' + session!.access_token },
      cache: 'no-store',
      signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(10_000) : undefined,
    });
  let r = await send();
  if (r.status === 401 && (await refresh())) r = await send();
  if (r.status === 401) {
    store(null);
    throw authError('Your session expired. Sign in again.', 401);
  }
  const d = await r.json().catch(() => ({}));
  if (r.status === 403) throw authError(d.error || 'This account is not an administrator.', 403);
  if (!r.ok) throw authError(d.error || 'The server could not answer right now (' + r.status + ').', r.status);
  for (const k of KEYS) if (!Number.isFinite(Number(d[k]))) throw authError('The server sent an incomplete answer.', 500);
  return d as Stats;
}

/* ---------------------------------------------------------------- views */
function setMsg(text: string, bad = false) {
  const el = $('signin-msg');
  el.textContent = text;
  el.classList.toggle('bad', bad);
}
function showSignin(msg = '', bad = false) {
  authorized = false;
  stopPolling();
  $('signin').hidden = false;
  $('cards').hidden = true;
  $('updated').hidden = true;
  $('refresh').hidden = true;
  $('signout').hidden = true;
  $('stale').hidden = true;
  setMsg(msg, bad);
}
function showDashboard() {
  authorized = true;
  $('signin').hidden = true;
  $('cards').hidden = false;
  $('updated').hidden = false;
  $('refresh').hidden = false;
  $('signout').hidden = false;
  if (!lastOk) $('updated').textContent = 'Loading…';
}
function render(d: Stats) {
  for (const k of KEYS) {
    const el = document.querySelector<HTMLElement>('[data-key="' + k + '"]');
    if (el) el.textContent = Number(d[k]).toLocaleString('en-US');
  }
  const t = new Date(d.updated_at);
  $('updated').textContent = 'Last updated ' + (isNaN(t.getTime()) ? '' : t.toLocaleTimeString());
  $('stale').hidden = true;
}
function stale(message: string) {
  const el = $('stale');
  el.textContent = message;
  el.hidden = false;
}

/* ---------------------------------------------------------------- polling */
function startPolling() {
  if (!timer) timer = setInterval(() => void tick(), POLL_MS);
}
function stopPolling() {
  if (timer) clearInterval(timer);
  timer = null;
}

async function tick(manual = false) {
  if (inFlight || !session) return;
  if (document.hidden && !manual) return;
  inFlight = true;
  const btn = $('refresh') as HTMLButtonElement;
  if (manual) btn.disabled = true;
  try {
    const d = await fetchStats();
    lastOk = d;
    showDashboard();
    render(d);
    startPolling();
  } catch (e: any) {
    const code = e && e.code;
    if (code === 403 || code === 401) {
      showSignin((e && e.message) || 'Sign in again.', true);
    } else {
      // a failure keeps the real numbers exactly as they are: no zeroes, no blanks, a discreet warning instead
      if (!authorized) showDashboard();
      const when = lastOk ? new Date(lastOk.updated_at).toLocaleTimeString() : '';
      stale(
        lastOk
          ? `Connection problem — showing data from ${when}. Retrying automatically.`
          : `Could not load statistics yet (${(e && e.message) || 'network error'}). Retrying automatically.`,
      );
    }
  } finally {
    inFlight = false;
    if (manual) btn.disabled = false;
  }
}

/* ---------------------------------------------------------------- wiring */
async function submit(email: string, password: string) {
  const btn = $('signin-submit') as HTMLButtonElement;
  btn.disabled = true;
  setMsg('Signing in…');
  try {
    const d = await authPost('token?grant_type=password', { email, password });
    const s = fromAuth(d, email);
    if (!s) throw new Error('Sign-in failed.');
    store(s);
    ($('password') as HTMLInputElement).value = '';
    await tick(true); // 403 from here means: this account is not an administrator
  } catch (e: any) {
    store(null);
    setMsg((e && e.message) || 'Sign-in failed.', true);
  } finally {
    btn.disabled = false;
  }
}

function init() {
  $('signin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = ($('email') as HTMLInputElement).value.trim();
    const password = ($('password') as HTMLInputElement).value;
    if (!email || !password) return setMsg('Enter your email and password.', true);
    void submit(email, password);
  });
  $('refresh').addEventListener('click', () => void tick(true));
  $('signout').addEventListener('click', () => {
    const s = session;
    store(null);
    if (s) authPost('logout', {}, s.access_token).catch(() => {});
    showSignin('Signed out.');
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && authorized) void tick();
  });

  getConfig()
    .catch(() => null)
    .then(async (c) => {
      if (!session) {
        showSignin(c && c.supabaseUrl ? '' : 'This server is not connected to Supabase.', !!(c && !c.supabaseUrl));
        return;
      }
      await tick(true);
      if (authorized) startPolling();
    });
}
void init();
