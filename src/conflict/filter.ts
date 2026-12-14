// Chat and name safety for a public launch: hateful slurs and the harshest profanity are masked by the server before a
// message or a name reaches anyone (server/hub.ts chat, rules.ts join). Words are matched whole and also with common
// letter swaps (0 for o, 1 for i, $ for s...) and repeated letters. Players can also mute anyone (src/conflict/cwui.ts).
// The list is deliberately short; it is a floor, not full moderation.
const WORDS = [
  'fag', 'retard', 'tranny', 'chink', 'spic', 'kike', 'wetback', 'coon', 'gook',
  'dyke', 'paki', 'raghead', 'beaner', 'cunt', 'whore', 'slut', 'rape', 'rapist', 'pedo', 'paedo', 'nazi', 'hitler',
  'kys', 'killyourself',
];
const SWAP: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '$': 's', '5': 's', '7': 't', '8': 'b', '|': 'i' };
const norm = (w: string) =>
  w
    .toLowerCase()
    .split('')
    .map((c) => SWAP[c] || c)
    .join('')
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1');
const BAD = new Set(WORDS.map(norm));
/** Matched inside longer words too, on the letters as written (so "Niger" and "Nigeria" stay untouched). */
const light = (w: string) =>
  w
    .toLowerCase()
    .split('')
    .map((c) => SWAP[c] || c)
    .join('')
    .replace(/[^a-z]/g, '');
const INSIDE_RE = /n+i+gg+(e+r|a+|u+h)|f+a+gg+o+t|k+i+l+l+y+o+u+r+s+e+l+f/;
const inside = (w: string) => INSIDE_RE.test(light(w));
/** The text with every listed word replaced by asterisks of the same length. */
export function cleanText(t: string): string {
  let out = t.replace(/[^\s]+/g, (w) => (BAD.has(norm(w)) || inside(w) ? '*'.repeat(w.length) : w));
  // "k y s" and similar spaced-out phrases
  if (inside(out.replace(/\s+/g, '')) || /^k\W*y\W*s\W*$/i.test(out.trim())) out = '*'.repeat(Math.min(out.length, 12));
  return out;
}
/** True when a name contains a listed word (the join falls back to "Player"). */
export function badName(n: string): boolean {
  const s = norm(n);
  return BAD.has(s) || inside(n) || n.split(/[\s._\-']+/).some((w) => BAD.has(norm(w)));
}
