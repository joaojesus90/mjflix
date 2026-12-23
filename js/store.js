// Guarda a lista: no Firestore (partilhada) ou, sem configuração, só neste telemóvel.
const LS = 'oqv:';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(LS + k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };

export function localStore(prefix = '') {
  let shows = read(prefix + 'shows', {}), meta = read(prefix + 'meta', {}), cb = () => {};
  const emit = () => { write(prefix + 'shows', shows); cb({ ...shows }); };
  return {
    kind: 'local',
    watch(fn) { cb = fn; fn({ ...shows }); },
    async put(s) { shows = { ...shows, [s.id]: s }; emit(); },
    async del(id) { const { [id]: _, ...rest } = shows; shows = rest; emit(); },
    async getMeta() { return meta; },
    async setMeta(m) { meta = { ...meta, ...m, ...(m.sig ? { sig: { ...meta.sig, ...m.sig } } : {}) }; write(prefix + 'meta', meta); },
  };
}

export async function cloudSession(config, onUser) {
  const fb = await import('../vendor/firebase.js');
  const app = fb.initializeApp(config);
  const auth = fb.getAuth(app);
  auth.languageCode = 'pt';
  const db = fb.initializeFirestore(app, {
    localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }),
  });
  fb.onAuthStateChanged(auth, onUser);
  let stop = () => {};
  return {
    login() {
      const p = new fb.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      return fb.signInWithPopup(auth, p);
    },
    logout() { stop(); return fb.signOut(auth); },
    store: {
      kind: 'cloud',
      watch(fn, onErr) {
        stop();
        stop = fb.onSnapshot(fb.collection(db, 'shows'), (q) => {
          const o = {};
          q.forEach((d) => { o[d.id] = d.data(); });
          fn(o);
        }, onErr);
      },
      put: (s) => fb.setDoc(fb.doc(db, 'shows', String(s.id)), s),
      del: (id) => fb.deleteDoc(fb.doc(db, 'shows', String(id))),
      async getMeta() { const d = await fb.getDoc(fb.doc(db, 'meta', 'app')); return d.exists() ? d.data() : {}; },
      setMeta: (m) => fb.setDoc(fb.doc(db, 'meta', 'app'), m, { merge: true }),
    },
  };
}
