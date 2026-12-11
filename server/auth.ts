// Supabase sign-in check for the City War server: verifies an access token (JWT) with the project's public signing
// keys (JWKS at <project>/auth/v1/.well-known/jwks.json), so no Supabase call is needed per player and no secret is
// needed at all. Uses WebCrypto only: runs in Node 20+ and in Cloudflare Workers.
//
// Accepted: alg ES256 or RS256 with a known key id, iss = <project>/auth/v1, aud contains "authenticated",
// role "authenticated", not expired (30 s clock slack), a UUID "sub". Anything else is refused.
import type { Account } from './hub.ts';

// loose types: this file is checked both with Node's and with Cloudflare's type definitions
type Jwk = { kid?: string; kty?: string; crv?: string; [k: string]: any };
type Key = any;
const b64u = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
};
const json = (s: string) => JSON.parse(new TextDecoder().decode(b64u(s)));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function makeVerifier(projectUrl: string, fetchImpl: typeof fetch = fetch) {
  const base = projectUrl.replace(/\/+$/, '');
  const iss = base + '/auth/v1';
  let keys: Map<string, Key> = new Map();
  let fetched = 0;
  async function load(force: boolean) {
    // keys are cached for 10 minutes; an unknown key id refreshes them at most once a minute (key rotation)
    const age = Date.now() - fetched;
    if (!force && age < 600_000 && keys.size) return;
    if (force && age < 60_000) return;
    fetched = Date.now();
    const r = await fetchImpl(iss + '/.well-known/jwks.json');
    if (!r.ok) throw new Error('JWKS ' + r.status);
    const set = (await r.json()) as { keys?: Jwk[] };
    const m = new Map<string, Key>();
    for (const k of set.keys || []) {
      if (!k.kid) continue;
      if (k.kty === 'EC' && k.crv === 'P-256')
        m.set(
          k.kid,
          await crypto.subtle.importKey('jwk', k as any, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']),
        );
      else if (k.kty === 'RSA')
        m.set(
          k.kid,
          await crypto.subtle.importKey('jwk', k as any, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
            'verify',
          ]),
        );
    }
    keys = m;
  }
  return async function verify(jwt: string): Promise<Account | null> {
    const parts = jwt.split('.');
    if (parts.length !== 3 || jwt.length > 4096) return null;
    let head: any, body: any;
    try {
      head = json(parts[0]);
      body = json(parts[1]);
    } catch (e) {
      return null;
    }
    if (head.alg !== 'ES256' && head.alg !== 'RS256') return null;
    await load(false);
    if (!keys.has(head.kid)) await load(true);
    const key = keys.get(head.kid);
    if (!key) return null;
    const algo = head.alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5' };
    const ok = await crypto.subtle.verify(
      algo,
      key,
      b64u(parts[2]),
      new TextEncoder().encode(parts[0] + '.' + parts[1]),
    );
    if (!ok) return null;
    const now = Date.now() / 1000;
    const aud = Array.isArray(body.aud) ? body.aud : [body.aud];
    if (body.iss !== iss || !aud.includes('authenticated') || body.role !== 'authenticated') return null;
    if (!(body.exp > now - 30) || (body.nbf && body.nbf > now + 30)) return null;
    if (typeof body.sub !== 'string' || !UUID.test(body.sub)) return null;
    return { sub: body.sub.toLowerCase(), email: typeof body.email === 'string' ? body.email : undefined };
  };
}
