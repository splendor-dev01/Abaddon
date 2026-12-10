// The claude.ai artifact runtime exposes window.claude.use('room' | 'ui') for live presence.
// Outside claude.ai it is undefined and multiplayer stays off (same as the prototype).
interface Window {
  claude?: { use?: (capability: string) => Promise<any> };
  __fl?: any;
}
interface Performance {
  memory?: { usedJSHeapSize: number };
}
