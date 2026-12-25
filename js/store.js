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

// Cada casal ou grupo é uma "casa", com a sua lista. Quem entra é membro dessa casa.
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

export async function cloudSession(config, onUser) {
  const fb = await import('../vendor/firebase.js');
  const app = fb.initializeApp(config);
  const auth = fb.getAuth(app);
  auth.languageCode = 'pt';
  const db = fb.initializeFirestore(app, {
    localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }),
  });
  fb.onAuthStateChanged(auth, onUser);
  let stop = () => {}, base = '';
  const at = (...p) => fb.doc(db, ...(base ? [base, ...p] : p));
  const get = async (...p) => { const d = await fb.getDoc(fb.doc(db, ...p)); return d.exists() ? d.data() : null; };
  const uid = () => auth.currentUser?.uid;
  const session = {
    login() {
      const p = new fb.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      return fb.signInWithPopup(auth, p);
    },
    logout() { stop(); base = ''; return fb.signOut(auth); },
    uid,
    // Com as regras antigas, ler a conta dá "permission-denied": a app fica como estava.
    conta: () => get('contas', uid()),
    casa: (id) => get('casas', id),
    async createCasa(pessoas, extra = {}) {
      const id = code().slice(0, 12), c = { pessoas, membros: [uid()], dono: uid(), codigo: code(), at: Date.now(), ...extra };
      await fb.setDoc(fb.doc(db, 'casas', id), c);
      await fb.setDoc(fb.doc(db, 'contas', uid()), { casa: id });
      return { id, codigo: c.codigo };
    },
    // Quem gere a app cria a lista de um casal amigo. Sai dela quando o casal entra.
    async inviteCasa(pessoas, extra = {}) {
      const id = code().slice(0, 12), codigo = code();
      await fb.setDoc(fb.doc(db, 'casas', id), { pessoas, membros: [uid()], dono: uid(), codigo, at: Date.now(), ...extra });
      await fb.setDoc(fb.doc(db, 'casas', id, 'meta', 'app'), { seeded: true });
      return { casa: id, codigo };
    },
    async joinCasa(id, codigo) {
      await fb.setDoc(fb.doc(db, 'casas', id), { membros: fb.arrayUnion(uid()), entrou: codigo }, { merge: true });
      await fb.setDoc(fb.doc(db, 'contas', uid()), { casa: id });
    },
    // Avisos de episódios: a chave pública vem do servidor, a inscrição de cada aparelho fica com a conta.
    pushKey: () => get('config', 'push').then((d) => d?.publicKey || null).catch(() => null),
    saveAviso: (a) => fb.setDoc(fb.doc(db, 'avisos', uid()), a),
    dropAviso: () => fb.deleteDoc(fb.doc(db, 'avisos', uid())),
    // Só quem criou o convite pode apagar a casa: o casal perde o acesso à lista.
    dropCasa: (id) => fb.deleteDoc(fb.doc(db, 'casas', id)),
    saveCasa: (id, patch) => fb.setDoc(fb.doc(db, 'casas', id), patch, { merge: true }),
    chaves: () => get('config', 'chaves').catch(() => null),
    setChaves: (k) => fb.setDoc(fb.doc(db, 'config', 'chaves'), k, { merge: true }),
    // Só quem gere a app consegue ler a lista de amigos com acesso.
    acesso: () => fb.getDoc(fb.doc(db, 'config', 'acesso')).then((d) => d.data() || {}).catch(() => null),
    setAcesso: (a) => fb.setDoc(fb.doc(db, 'config', 'acesso'), a, { merge: true }),
    legacyMeta: () => get('meta', 'app'),
    setLegacyMeta: (m) => fb.setDoc(fb.doc(db, 'meta', 'app'), m, { merge: true }),
    // Copia a lista antiga para a casa nova. A antiga fica onde está, como cópia de segurança.
    async copyLegacy(id, meta) {
      const q = await fb.getDocs(fb.collection(db, 'shows')), all = [];
      q.forEach((d) => all.push([d.id, d.data()]));
      for (let i = 0; i < all.length; i += 400) {
        const b = fb.writeBatch(db);
        all.slice(i, i + 400).forEach(([k, v]) => b.set(fb.doc(db, 'casas', id, 'shows', k), v));
        await b.commit();
      }
      const { movedTo, code: _, ...m } = meta;
      await fb.setDoc(fb.doc(db, 'casas', id, 'meta', 'app'), m, { merge: true });
      return all.length;
    },
    use(id) { stop(); base = id ? `casas/${id}` : ''; },
    store: {
      kind: 'cloud',
      watch(fn, onErr) {
        stop();
        stop = fb.onSnapshot(base ? fb.collection(db, base, 'shows') : fb.collection(db, 'shows'), (q) => {
          const o = {};
          q.forEach((d) => { o[d.id] = d.data(); });
          fn(o);
        }, onErr);
      },
      put: (s) => fb.setDoc(at('shows', String(s.id)), s),
      del: (id) => fb.deleteDoc(at('shows', String(id))),
      async getMeta() { const d = await fb.getDoc(at('meta', 'app')); return d.exists() ? d.data() : {}; },
      setMeta: (m) => fb.setDoc(at('meta', 'app'), m, { merge: true }),
    },
  };
  return session;
}
