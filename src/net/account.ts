// Player accounts (Supabase Auth, email + password) for online City War.
// The game talks to Supabase Auth directly with the project's publishable key (public by design; the server hands
// it out at /config). The session's access token goes to the City War server in the hello, and the server checks it
// with the project's public keys (server/auth.ts). Signed in, you are the same player on every device and your
// credits and stats are kept by the server (Supabase table player_progress). Without an account you play as a
// guest, as before: a random token kept in this browser.
// The panel only appears when the game is connected to a server that offers sign-in (/config).
import { $ } from '../core/util';

type Session = { access_token: string; refresh_token: string; expires_at: number; email: string };
const KEY = 'abaddon.session';
let cfg: { supabaseUrl: string; publishableKey: string } | null = null;
let session: Session | null = null;
try {
  session = JSON.parse(localStorage.getItem(KEY) || 'null');
} catch (e) {}

/** The City War server this page plays on ('' = solo): ?server=, VITE_CITYWAR_SERVER, or the page's own host. */
export function cwServerUrl() {
  const params = new URLSearchParams(location.search);
  let url = params.get('server') || (import.meta.env.VITE_CITYWAR_SERVER as string) || '';
  // served by the City War server itself (it marks the page): connect back to the same host
  // (VITE_CITYWAR_SERVER=same-origin does the same for a build served next to its server, as on Cloudflare)
  const mark = document.querySelector('meta[name="citywar-server"]');
  if ((!url && mark && mark.getAttribute('content') === 'same-origin') || url === 'same-origin')
    url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  return url === 'off' ? '' : url;
}

function store(s: Session | null, changed = true) {
  session = s;
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch (e) {}
  render();
  // signed in or out: the City War link reconnects with the new identity (src/conflict/citywar.ts)
  if (changed) dispatchEvent(new Event('abaddon-account'));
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
async function auth(path: string, body: any, bearer?: string) {
  const h: Record<string, string> = { apikey: cfg!.publishableKey, 'content-type': 'application/json' };
  if (bearer) h.authorization = 'Bearer ' + bearer;
  const r = await fetch(cfg!.supabaseUrl.replace(/\/+$/, '') + '/auth/v1/' + path, {
    method: 'POST',
    headers: h,
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error(d.msg || d.error_description || d.message || d.error || 'Sign-in failed (' + r.status + ')');
  return d;
}
/** Exchange the refresh token for a new session. False when the session is gone (then you play as a guest). */
export async function refresh(): Promise<boolean> {
  if (!session || !cfg) return false;
  try {
    const s = fromAuth(
      await auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token }),
      session.email,
    );
    store(s, !s);
    return !!s;
  } catch (e) {
    store(null);
    return false;
  }
}
/** A current access token for the server, refreshed when it is about to expire; '' when playing as a guest. */
export async function accessToken(): Promise<string> {
  if (!session || !cfg) return '';
  if (session.expires_at - Date.now() / 1000 < 120 && !(await refresh())) return '';
  return session ? session.access_token : '';
}
export const signedIn = () => !!session;

/* ---------------------------------------------------------------- the menu panel */
function say(t: string, bad = false) {
  const el = $('acctMsg');
  el.textContent = t;
  el.style.color = bad ? '#ff8a8a' : '';
}
function render() {
  const box = document.getElementById('acct');
  if (!box) return;
  box.hidden = !cfg;
  $('acctIn').hidden = !!session;
  $('acctOut').hidden = !session;
  if (session) $('acctWho').textContent = session.email || 'your account';
}
async function submit(kind: 'in' | 'up') {
  const email = ($('acctEmail') as HTMLInputElement).value.trim(),
    pw = ($('acctPass') as HTMLInputElement).value;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say('Enter your email address.', true);
  if (pw.length < 8) return say('Use a password of at least 8 characters.', true);
  say(kind === 'in' ? 'Signing in…' : 'Creating your account…');
  try {
    if (kind === 'in') {
      const s = fromAuth(await auth('token?grant_type=password', { email, password: pw }), email);
      if (!s) throw new Error('Sign-in failed.');
      store(s);
      say('Signed in. Your progress is saved to your account.');
    } else {
      const d = await auth('signup?redirect_to=' + encodeURIComponent(location.origin + location.pathname), {
        email,
        password: pw,
      });
      const s = fromAuth(d, email);
      if (s) {
        store(s);
        say('Account created. You are signed in.');
      } else say('Check your email and open the confirmation link, then sign in here.');
    }
    ($('acctPass') as HTMLInputElement).value = '';
  } catch (e) {
    say(String((e as Error).message || e), true);
  }
}
/** Show the panel when this page plays on a server that offers sign-in. Call once at start. */
export async function initAccount() {
  const ws = cwServerUrl();
  if (!ws) return;
  try {
    const u = new URL(ws.replace(/^ws/, 'http'));
    const r = await fetch(u.origin + '/config');
    const c = await r.json();
    if (!c.supabaseUrl || !c.publishableKey) return;
    cfg = c;
  } catch (e) {
    return; // this server has no sign-in: guests only
  }
  // back from the confirmation email: Supabase puts the new session in the address fragment
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('access_token') && h.get('refresh_token')) {
    store(
      fromAuth({
        access_token: h.get('access_token'),
        refresh_token: h.get('refresh_token'),
        expires_in: Number(h.get('expires_in')) || 3600,
      }),
    );
    history.replaceState(null, '', location.pathname + location.search);
    await refresh(); // fills in the email
    say('Email confirmed. You are signed in.');
  } else if (h.get('error_description')) {
    say(h.get('error_description')!, true);
    history.replaceState(null, '', location.pathname + location.search);
  }
  $('acctSignIn').addEventListener('click', () => submit('in'));
  $('acctSignUp').addEventListener('click', () => submit('up'));
  $('acctSignOut').addEventListener('click', async () => {
    const s = session;
    store(null);
    say('Signed out. You play as a guest on this device.');
    if (s) auth('logout', {}, s.access_token).catch(() => {});
  });
  render();
}
