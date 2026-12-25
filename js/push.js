// Avisos de episódios novos (Web Push). No iPhone só funcionam com a app no ecrã principal.
export const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const ios = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const bytes = (b64) => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
export async function current() {
  if (!can()) return null;
  const r = await navigator.serviceWorker.getRegistration();
  return r ? r.pushManager.getSubscription() : null;
}
export async function enable(publicKey) {
  if ((await Notification.requestPermission()) !== 'granted') throw Object.assign(new Error('Sem permissão'), { code: 'denied' });
  const r = await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  return (await r.pushManager.getSubscription()) || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
}
export async function disable() { const s = await current(); if (s) await s.unsubscribe(); }
