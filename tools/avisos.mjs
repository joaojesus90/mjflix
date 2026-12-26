// Corre de hora a hora no GitHub Actions: vê que séries "A ver" têm episódio novo e avisa os telemóveis inscritos.
// Precisa de um único segredo, FIREBASE_SA (a chave da conta de serviço do Firebase, em JSON).
import admin from 'firebase-admin';
import webpush from 'web-push';
import crypto from 'node:crypto';

// Enquanto o segredo não existir, sai sem erro, para o GitHub não mandar emails de falha.
if (!process.env.FIREBASE_SA) { console.log('Falta o segredo FIREBASE_SA: avisos desligados.'); process.exit(0); }
const sa = JSON.parse(process.env.FIREBASE_SA);
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

// As chaves VAPID saem da chave da conta de serviço: o mesmo segredo dá sempre as mesmas chaves, e nada fica escrito.
const priv = crypto.createHash('sha256').update(sa.private_key + ':mjflix-avisos').digest();
const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(priv);
const publicKey = ecdh.getPublicKey().toString('base64url');
webpush.setVapidDetails('mailto:' + sa.client_email, publicKey, priv.toString('base64url'));
await db.doc('config/push').set({ publicKey }, { merge: true });

const keys = (await db.doc('config/chaves').get()).data() || (await db.doc('meta/app').get()).data() || {};
const slug = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const get = async (u, o) => { const r = await fetch(u, o); if (!r.ok) throw new Error(r.status + ' ' + u.split('?')[0]); return r.json(); };
const tmdb = (p) => (keys.tmdb.length > 40 ? get('https://api.themoviedb.org/3' + p, { headers: { Authorization: 'Bearer ' + keys.tmdb } }) : get(`https://api.themoviedb.org/3${p}?api_key=${keys.tmdb}`));

// O último episódio que já saiu, pelo TVmaze. Guardado por série, para não perguntar duas vezes.
const prevOf = new Map();
async function prev(id) {
  if (prevOf.has(id)) return prevOf.get(id);
  let p = null;
  try {
    const imdb = (await tmdb(`/tv/${id}/external_ids`)).imdb_id;
    if (imdb) {
      const s = await get('https://api.tvmaze.com/lookup/shows?imdb=' + imdb);
      const e = (await get(`https://api.tvmaze.com/shows/${s.id}?embed=previousepisode`))._embedded?.previousepisode;
      if (e) p = { code: `T${e.season} E${e.number}`, name: e.name && !/^TBA$/i.test(e.name) ? e.name : '', at: Date.parse(e.airstamp) };
    }
  } catch (x) { console.log('sem dados para', id, x.message); }
  prevOf.set(id, p);
  return p;
}

const FRESH = 36 * 3600e3;
let sent = 0;
for (const doc of (await db.collection('avisos').get()).docs) {
  const a = doc.data(), done = { ...(a.sent || {}) }, news = [];
  const base = a.casa ? `casas/${a.casa}/shows` : 'shows';
  // As que estão a ver, e as que acabaram a temporada e esperam a seguinte.
  const shows = [...(await db.collection(base).where('status', '==', 'watching').get()).docs, ...(await db.collection(base).where('wait', '==', true).get()).docs].map((d) => d.data())
    .filter((s) => s.id < 1e8 && (!s.who || !a.nome || s.who === a.nome));
  for (const s of shows) {
    const p = await prev(s.id);
    if (!p || done[s.id] === p.code) continue;
    const fresh = Date.now() - p.at < FRESH, first = done[s.id] === undefined;
    done[s.id] = p.code;
    if (fresh && !(first && Date.now() - p.at > 3 * 3600e3)) news.push({ s, p });
  }
  const msgs = news.length > 3
    ? [{ title: 'Episódios novos', body: news.map(({ s }) => s.title).join(', '), url: './', tag: 'eps' }]
    : news.map(({ s, p }) => ({ title: s.title, body: `Saiu o ${p.code}${p.name ? ': ' + p.name : ''}`, url: './#ver=' + slug(s.title), tag: 'ep-' + s.id }));
  let gone = false;
  for (const m of msgs) {
    try { await webpush.sendNotification(a.sub, JSON.stringify(m)); sent++; } catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { gone = true; break; } console.log('falhou', e.statusCode); }
  }
  if (gone) await doc.ref.delete(); else await doc.ref.update({ sent: done });
}
console.log('avisos enviados:', sent);
