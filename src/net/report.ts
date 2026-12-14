/* ABADDON — client error reports. Uncaught errors and promise rejections are sent to /report on the game's own
 * Worker (cloudflare/worker.ts), which only logs them (Workers Logs). No account, name or position is sent: the
 * message, the file and line, a stack trace and the build. At most 5 reports a session, each message once. */
const seen = new Set<string>();
let sent = 0;

function send(msg: string, src: string, stack: string) {
  if (sent >= 5 || !msg || seen.has(msg)) return;
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;
  seen.add(msg);
  sent++;
  const body = JSON.stringify({ msg: msg.slice(0, 300), src: src.slice(0, 200), stack: stack.slice(0, 1500), v: (import.meta as any).env?.MODE || '' });
  try {
    if (!navigator.sendBeacon?.('/report', new Blob([body], { type: 'application/json' })))
      fetch('/report', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => {});
  } catch {}
}

export function initReports() {
  addEventListener('error', (e) => {
    if (!(e as ErrorEvent).message) return; // a failed image or script load, not a script error
    const ev = e as ErrorEvent;
    send(ev.message, (ev.filename || '').replace(location.origin, '') + ':' + ev.lineno + ':' + ev.colno, ev.error?.stack || '');
  });
  addEventListener('unhandledrejection', (e) => {
    const r: any = e.reason;
    send('rejection: ' + (r?.message || String(r)), '', r?.stack || '');
  });
}
