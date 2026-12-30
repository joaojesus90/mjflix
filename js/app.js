import { firebaseConfig } from '../config.js';
import { SEEDS, US } from './seeds.js';
import { localStore, cloudSession } from './store.js';
import * as api from './api.js';
import { rank, pick, reason, pitch, MOODS, lengthsOf, hm, G, likedOf, moreLike } from './model.js';
import * as push from './push.js';
import { icon } from './icons.js';
import { THEMES } from './themes.js';
import { feats, examples, train, chance } from './learn.js';
import { MARK, WORD } from './logo.js';
import { install } from './demo.js';

const DEMO = window.OQV_DEMO || new URLSearchParams(location.search).has('demo');
if (DEMO) install();
const LOOKS = { cinema: ['Cinema', '#0e0e12'], bilheteira: ['Bilheteira', '#3a0d18'], noite: ['Noite', '#1a1a4b'] };
function look(k) {
  if (k) { try { localStorage.setItem('oqv:look', k); } catch { /* só nesta visita */ } }
  let v = k; try { v ||= localStorage.getItem('oqv:look'); } catch { /* ignora */ }
  if (!LOOKS[v]) v = 'cinema';
  document.documentElement.dataset.look = v;
  document.querySelector('meta[name=theme-color]').content = LOOKS[v][1];
  return v;
}
look();
const $ = (s) => document.querySelector(s);
const VERSION = document.querySelector('meta[name=version]')?.content || '';
const vText = (v) => { const d = new Date(v); return isNaN(d) ? 'desconhecida' : d.toLocaleString('pt-PT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app'), sheet = $('#sheet');
let mode0 = 'tv'; try { mode0 = localStorage.getItem('oqv:mode') === 'movie' ? 'movie' : 'tv'; } catch { /* ignora */ }
const S = {
  mode: mode0, keep: {},
  tab: 'hoje', shows: {}, info: {}, last: {}, ov: {}, full: {}, meta: {}, user: null, gate: 'a-carregar', msg: '', f: {}, sug: null, sugErr: null, seen: new Set(), ranked: null,
  deck: null, deckErr: null, deckSkip: new Set(), step: 'base', list: 'watching', find: null, q: '',
};
let store, session, busy = 0, findBusy = 0;

/* ---------- séries e filmes ---------- */
// Os filmes vivem na mesma lista, com o número a partir de api.MOV. Hoje e o widget são só de séries.
const isM = (id) => api.isMov(id);
const mov = () => S.mode === 'movie';
const ofMode = (s) => isM(s.id) === mov();
// A nota mínima vale para os dois (fica guardada na lista partilhada).
const minOf = (m = S.mode) => +(S.meta?.min?.[m] || 0);
// Os títulos de que gostaram, com traços, guardados por lado (séries ou filmes) até a lista mudar.
const likedBy = {};
const liked = async () => { const k = S.mode + ':' + Object.keys(S.shows).length; return (likedBy[k] ||= likedOf(S.shows, mov()).catch(() => [])); };
const F = () => ({ ...S.f, type: S.mode, min: minOf(), minReal: !!S.meta?.min?.real });
// O artigo certo para cada título: "esta série", "este filme".
const este = (id) => (isM(id) ? 'este' : 'esta');
const things = (l) => { const m = l.filter((x) => isM(x.id)).length; return m === l.length ? (l.length === 1 ? 'filme' : 'filmes') : m ? 'títulos' : l.length === 1 ? 'série' : 'séries'; };
const modeSw = () => `<div class="mode" role="group" aria-label="Séries ou filmes">${[['tv', 'Séries'], ['movie', 'Filmes']].map(([k, t]) => `<button data-a="mode" data-v="${k}" aria-pressed="${S.mode === k}">${icon(k === 'tv' ? 'tv' : 'film')}${t}</button>`).join('')}</div>`;
function setMode(v) {
  if (v === S.mode) return false;
  // Cada modo guarda as suas sugestões e filtros, para voltar e encontrar tudo como estava.
  S.keep[S.mode] = { sug: S.sug, ranked: S.ranked, seen: S.seen, f: S.f, dry: S.dry, deck: S.deck };
  S.mode = v; try { localStorage.setItem('oqv:mode', v); } catch { /* só nesta visita */ }
  const k = S.keep[v] || {};
  S.sug = k.sug || null; S.ranked = k.ranked || null; S.seen = k.seen || new Set(); S.f = k.f || {}; S.dry = k.dry; S.deck = k.deck || null;
  S.sugErr = null; S.deckErr = null; S.step = 'base'; S.asking = null; busy++;
  if (S.list === 'watching' && v === 'movie') S.list = 'want';
  return true;
}

const dec = (x) => String(x).replace('.', ',');

/* ---------- formatos ---------- */
const num = (n) => Number(n).toLocaleString('pt-PT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const d0 = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
const inDays = (t) => Math.round((d0(t) - d0(Date.now())) / 864e5);
const dayName = (t) => { const n = inDays(t); if (n === 0) return 'Hoje'; if (n === 1) return 'Amanhã'; const s = new Date(t).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }); return s[0].toUpperCase() + s.slice(1); };
const shortDay = (t) => { const d = new Date(t), y = d.getFullYear() !== new Date().getFullYear(); return d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', ...(y ? { year: 'numeric' } : {}) }); };
const hour = (t) => new Date(t).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
const epCode = (e) => `T${e.s} E${e.n}`;
const hue = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 6;
const REACT = { 3: ['heart', 'Adorámos', 'love'], 2: ['ok', 'Vimos, foi ok', 'fine'], 1: ['down', 'Não gostámos', 'bad'] };
const SOLO = { 3: 'Adorou', 2: 'Foi ok', 1: 'Não gostou' };
const art = (n) => `${US.find((u) => u[0] === n)?.[1] || ''} ${n}`.trim();
const Art = (n) => { const t = art(n); return t[0].toUpperCase() + t.slice(1); };
const said = (s, r) => (s?.who ? `${s.who} ${SOLO[r].toLowerCase()}` : REACT[r][1]);
/* progresso: prog = último episódio visto, upTo = última temporada vista */
const idx = (d, s, n) => Object.entries(d.counts).reduce((a, [k, c]) => a + (+k < s ? c : 0), 0) + Math.min(n, d.counts[s] || n);
const behind = (s, d) => (s.prog && d?.last ? Math.max(0, idx(d, d.last.s, d.last.n) - idx(d, s.prog.s, s.prog.n)) : 0);
const following = (p, d) => (p.n < (d.counts[p.s] || 0) ? { s: p.s, n: p.n + 1 } : { s: p.s + 1, n: 1 });
const DAYS = { Monday: 'segunda', Tuesday: 'terça', Wednesday: 'quarta', Thursday: 'quinta', Friday: 'sexta', Saturday: 'sábado', Sunday: 'domingo' };

/* ---------- peças ---------- */
function poster(s, w = 'w500', eager) {
  const u = api.img(s.poster, w);
  return `<span class="poster h${hue(s.title)}"><span class="pt" style="font-size:${Math.min(15, 138 / Math.max(...String(s.title).split(/\s+/).map((x) => x.length))).toFixed(1)}cqw">${esc(s.title)}</span>${u ? `<img src="${u}" alt="" ${eager ? '' : 'loading="lazy"'} decoding="async">` : ''}</span>`;
}
const score = (r, s) => {
  const o = [];
  if (r?.imdb) o.push(`<span class="rt"><b>IMDb</b> ${num(r.imdb)}</span>`);
  if (r?.rt) o.push(`<span class="rt"><b>Rotten</b> ${esc(r.rt)}</span>`);
  if (!r?.imdb && s?.vote) o.push(`<span class="rt"><b>TMDB</b> ${num(s.vote)}</span>`);
  return o.join('');
};
const where = (d) => d.platforms?.length ? esc(d.platforms.slice(0, 2).join(', ')) : 'Sem streaming cá';
// Quem está nesta sessão: pelo nome da conta Google ou, se não bater certo, pelo que a pessoa disser uma vez.
const plain = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const meKey = () => 'oqv:me:' + (S.user?.email || '');
function me() {
  if (!S.user) return null;
  const mine = S.casa?.pessoas?.find((p) => p.uid && p.uid === S.user.uid);
  if (mine) return mine.n;
  let v; try { v = localStorage.getItem(meKey()); } catch { /* ignora */ }
  v ||= S.iam;
  return US.some(([n]) => n === v) ? v : US.find(([n]) => plain(S.user.displayName).split(/\s+/)[0] === plain(n))?.[0] || null;
}
// Cada um vota pelo que viu sozinho. O que viram juntos, responde qualquer um dos dois,
// mas enquanto um está a responder não salta para o ecrã do outro.
const myTurn = (s) => !me() || (s.who ? s.who === me() : !s.ask || s.ask === me() || Date.now() - s.at > 10 * 6e4);
const voice = (who, r) => (who === me() ? { 3: 'Adorei', 2: 'Foi ok', 1: 'Não gostei' } : SOLO)[r];
// Quem pediu cada série. Pedida pelos dois é um match.
const wantsOf = (s) => s.wants || US.filter(([n]) => plain(s.by).split(/\s+/)[0] === plain(n)).map(([n]) => n);
const isMatch = (s) => s?.status === 'want' && US.length > 1 && US.every(([n]) => wantsOf(s).includes(n));
const echoes = () => (!me() ? [] : Object.values(S.shows).filter((s) => s.status === 'want' && wantsOf(s).length && !wantsOf(s).includes(me()) && !(s.pass || []).includes(me())).sort((a, b) => a.at - b.at));
const wanted = () => by('want').sort((a, b) => isMatch(b) - isMatch(a));
const wantTag = (s) => (isMatch(s) ? `<span class="mk both">${icon('heart')}Querem os dois</span>` : wantsOf(s).length || s.by ? `<span class="mk">Pedida por ${esc(wantsOf(s)[0] || s.by)}</span>` : '');
const todo = () => pending().length + echoes().length;
const pending = () => Object.values(S.shows).filter((s) => s.status === 'seen' && !s.rating && myTurn(s)).sort((a, b) => a.at - b.at);
// "Não me lembro": volta a perguntar ao fim de uma semana, ou quando pedirem.
const unsure = () => Object.values(S.shows).filter((s) => s.status === 'unsure').sort((a, b) => a.at - b.at);
// "Agora não" não é uma recusa: a série pode voltar às sugestões passado um mês.
const active = () => Object.fromEntries(Object.entries(S.shows).filter(([, s]) => s.status !== 'later' || Date.now() - s.at < 30 * 864e5));
const WANT_MAX = 10;
const trailer = (d, cls = 'btn') => { const u = d.trailer ? `https://www.youtube.com/watch?v=${d.trailer}` : `https://www.youtube.com/results?search_query=${encodeURIComponent(`${d.title} ${d.year || ''} ${isM(d.id) ? 'movie' : 'series'} trailer`)}`; return `<a class="${cls}" href="${u}" target="_blank" rel="noopener" data-tr="${d.id}">${icon('play')}${cls === 'tl' ? 'Trailer' : d.trailer ? 'Ver trailer' : 'Procurar trailer'}</a>`; };
const forMe = (s) => !s.who || !me() || s.who === me();
const by = (st) => Object.values(S.shows).filter((s) => s.status === st).sort((a, b) => b.at - a.at);
const byM = (st) => by(st).filter(ofMode);
const errBox = (e, act) => `<div class="empty"><h2>${e instanceof api.KeyError ? 'A chave do TMDB deixou de funcionar' : 'Não conseguimos falar com o catálogo'}</h2><p>${e instanceof api.KeyError ? 'Abram as definições e colem uma chave nova.' : 'Vejam se têm internet e tentem outra vez. A vossa lista está guardada.'}</p><button class="btn pri" data-a="${e instanceof api.KeyError ? 'keys' : act}">${e instanceof api.KeyError ? 'Abrir definições' : 'Tentar outra vez'}</button></div>`;

/* ---------- o que a app aprende ---------- */
// Ponto de partida guardado na base de dados. Os factos corrigem-no à medida que aparecem.
const prior = () => S.meta.prior || Object.fromEntries((S.meta.taste || []).map((k) => [k, 0.5]));
const think = () => (S.brain = train(examples(S.shows, S.meta.sig), prior()));
const linkOf = (id) => (S.ranked || []).concat(S.deck || [], S.sug || []).find((x) => x.id === id)?.link || 0;
const oddsOf = (d) => chance(S.brain || think(), feats(d), linkOf(d.id));
const fit = (p) => `<p class="fit"><b>${Math.round(p * 100)}%</b> de hipóteses de gostarem</p>`;
// Diz uma vez, e não em cada cartão, que o modelo ainda conhece pouco.
const guess = () => ((S.brain?.n || 0) < 20 ? `<p class="guess">Ainda são palpites. Faltam ${20 - (S.brain?.n || 0)} respostas para os afinar.</p>` : '');
// Sinais discretos: abrir (o), ver o trailer (t), passar à frente (i).
let sigT, dirty = {};
function note(d, kind) {
  if (!d?.genres || S.shows[d.id]) return;
  const all = (S.meta.sig ||= {}), e = all[d.id];
  if (!e && Object.keys(all).length > 300) return;
  all[d.id] = { ...(e || {}), x: feats(d), [kind]: (e?.[kind] || 0) + 1 };
  dirty[d.id] = all[d.id]; clearTimeout(sigT);
  sigT = setTimeout(() => { const s = dirty; dirty = {}; Promise.resolve(store.setMeta({ sig: s })).catch(() => {}); }, 1200);
}
function accuracy() {
  const l = Object.values(S.shows).filter((s) => s.p && s.rating && s.status === 'seen'), ok = l.filter((s) => (s.p >= 0.5) === (s.rating >= 2)).length;
  return l.length < 5 ? '' : ` Das ${l.length} previsões que já puderam confirmar, acertou em ${ok}.`;
}

/* ---------- abertura ---------- */
function intro() {
  let seen; try { seen = sessionStorage.getItem('oqv:intro'); sessionStorage.setItem('oqv:intro', '1'); } catch { seen = 1; }
  if (seen || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const el = document.createElement('div'); el.id = 'intro'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = MARK;
  el.addEventListener('click', () => el.remove());
  document.body.append(el); setTimeout(() => el.classList.add('bye'), 1250); setTimeout(() => el.remove(), 1700);
}

/* ---------- a Kiara decide ---------- */
const CAT = `<svg class="cat" viewBox="0 0 160 150" aria-hidden="true"><path class="tail" d="M121 92c20 2 25 16 20 30-3 9-1 16 7 19" fill="none" stroke="currentColor" stroke-width="11" stroke-linecap="round"/><path d="M22 100c0-30 16-46 34-52h40c22 5 37 24 37 52z" fill="currentColor"/><path d="M28 58c-1-14-1-30 2-42 1-4 5-4 8-1l14 14c6-2 18-2 24 0l14-14c3-3 7-3 8 1 3 12 3 28 2 42 0 20-15 32-36 32S28 78 28 58z" fill="currentColor"/><g fill="none" stroke="var(--face,#10231f)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><g class="eyes"><path d="M43 57c3-5 10-5 13 0M72 57c3-5 10-5 13 0"/></g><path d="M61 67h6l-3 4zM64 71c-1 5-6 6-9 3M64 71c1 5 6 6 9 3M34 68l-15-3M34 74l-14 3M94 68l15-3M94 74l14 3M46 99v-8M84 99v-8"/></g></svg>`;
const pool = () => { const w = by('want'); return w.length > 1 ? w : [...w, ...(S.sug || []).filter((x) => !S.shows[x.id])]; };
let kT;
function kiara(skip) {
  const all = pool(), one = all.filter((x) => x.id !== skip), l = one.flatMap((x) => (isMatch(x) ? [x, x, x] : [x])), win = l[Math.floor(Math.random() * l.length)];
  if (!win) return;
  openId = null; S.cur = null; clearTimeout(kT);
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const draw = (s, done) => {
    sheet.innerHTML = `<button class="ib close" data-a="close" aria-label="Fechar">${icon('x')}</button><div class="kd ${done ? 'won' : ''}"><h1>${done ? 'A Kiara escolheu' : 'A Kiara está a pensar'}</h1>
    <div class="kp">${CAT}${poster(s, 'w500', 1)}</div>${done ? `<p class="dt" role="status"><b>${esc(s.title)}</b></p><div class="acts"><button class="btn pri" data-a="kgo" data-id="${s.id}">${icon('play')}Vamos ver</button><button class="btn" data-a="kagain" data-id="${s.id}">${icon('refresh')}Outra vez</button></div><button class="lnk" data-a="open" data-id="${s.id}">Ver detalhes</button>` : ''}</div>`;
  };
  if (!sheet.open) sheet.showModal();
  if (still || all.length < 2) return draw(win, true);
  let i = 0;
  const step = () => { if (!sheet.open) return; if (i < 7) { draw(all[i % all.length], false); kT = setTimeout(step, 110 + i++ * 28); } else draw(win, true); };
  step();
}

/* ---------- ecrãs ---------- */
function vHoje() {
  // Uma série que só o outro está a ver não aparece em Hoje nesta sessão.
  const act = by('watching').filter(forMe), rows = [], rest = [], late = [];
  let wait = 0;
  for (const s of act) {
    const d = S.info[s.id];
    if (d === undefined) { wait++; continue; }
    const soon = d?.ep && inDays(d.ep.when) >= 0 && inDays(d.ep.when) < 7;
    if (soon) rows.push({ s, d });
    if (d && (behind(s, d) || !s.prog)) late.push({ s, d }); else if (!soon) rest.push({ s, d });
  }
  rows.sort((a, b) => a.d.ep.when - b.d.ep.when);
  // A série em que tocaram por último vem primeiro. As que ainda não dizem onde vão ficam no fim.
  const lastSeen = (s) => (s.prog ? s.progAt || s.at || 0 : -1);
  late.sort((a, b) => lastSeen(b.s) - lastSeen(a.s));
  const first = rows.shift(), n0 = first || (!wait && [...late, ...rest].find((x) => x.d));
  const fresh = by('seen').map((s) => ({ s, n: newSeason(s) })).filter(({ s, n }) => n && n.soon && s.mute !== n.t);
  const days = {};
  rows.forEach((r) => { (days[+d0(r.d.ep.when)] ||= []).push(r); });
  const p = pending().length, want = wanted(), ec = p ? [] : echoes();
  return `<h1 class="vh">Hoje</h1>${n0 ? star(n0, !!first) : wait ? '<div class="sk star"></div>' : ''}${p ? `<button class="ask" data-a="tab" data-v="deck" data-m="${pending().some((s) => !isM(s.id)) ? 'tv' : 'movie'}">${icon('deck')}<span><b>O que acharam de ${p} ${things(pending())}?</b> Um toque em cada, e as sugestões ficam mais certeiras.</span>${icon('next')}</button>` : ''}${ec.length ? `<button class="ask" data-a="tab" data-v="deck" data-m="${isM(ec[0].id) ? 'movie' : 'tv'}">${icon('heart')}<span><b>${Art(wantsOf(ec[0])[0])} quer ver ${esc(ec[0].title)}</b>${ec.length > 1 ? `E mais ${ec.length - 1}. ` : ''}Se também quiseres, é um match.</span>${icon('next')}</button>` : ''}
  ${rows.length || !n0 ? '<h2 class="sec big">Esta semana</h2>' : ''}
  <div class="week">${Object.entries(days).map(([t, rs]) => `<section class="day"><h2>${dayName(+t)}</h2>${rs.map(({ s, d }) => `
    <button class="ep" data-a="open" data-id="${s.id}">${poster(s, 'w342')}<span class="epx"><b class="ept">${esc(s.title)}</b>
    <span>${epCode(d.ep)}${d.ep.name ? ', ' + esc(d.ep.name) : ''}</span>
    <span class="dim">${d.ep.timed ? hour(d.ep.when) + ', ' : ''}${esc(d.platforms[0] || d.airing?.channel || d.networks[0] || 'canal por confirmar')}</span>
    <span class="tags">${d.ep.type === 'finale' ? '<i class="tag fin">Último da temporada</i>' : ''}</span></span></button>`).join('')}</section>`).join('')}</div>
  ${wait ? '<div class="sk ep"></div>' : !first ? `<p class="lead">${act.length ? 'Nada do que estão a ver tem episódio novo nos próximos 7 dias.' : 'Não estão a seguir nenhuma série. Boa altura para começar uma.'}</p>` : ''}
  ${late.length ? `<section><h2 class="sec">Continuar a ver <span class="cnt">${late.length}</span></h2><div class="shelf cws">${late.map(goCard).join('')}</div></section>` : ''}
  ${rest.length ? `<section><h2 class="sec">Em dia</h2><div class="uptd">${rest.map(({ s, d }) => `<button class="ud" data-a="open" data-id="${s.id}"><b>${esc(s.title)}</b><span class="dim">${esc(nextLine(d).replace(/^Volta a /, 'volta a '))}</span>${icon('next')}</button>`).join('')}</div></section>` : ''}
  ${fresh.length ? `<section><h2 class="sec">Há temporada nova</h2><div class="goes">${fresh.map(newRow).join('')}</div></section>` : ''}
  ${want.filter((s) => !isM(s.id)).length ? `<section><h2 class="sec">À vossa espera</h2><div class="shelf">${want.filter((s) => !isM(s.id)).slice(0, 5).map((s) => `<button class="pc" data-a="open" data-id="${s.id}">${poster(s)}<b>${esc(s.title)}</b>${wantTag(s)}</button>`).join('')}</div></section>` : ''}
  ${want.filter((s) => isM(s.id)).length ? `<section><h2 class="sec">Um filme para hoje?</h2><div class="shelf">${want.filter((s) => isM(s.id)).slice(0, 5).map((s) => `<button class="pc" data-a="open" data-id="${s.id}">${poster(s)}<b>${esc(s.title)}</b>${wantTag(s)}</button>`).join('')}</div></section>` : ''}
  ${pool().length > 1 ? `<button class="kask" data-a="kiara">${CAT}<span><b>Não se decidem?</b>A Kiara escolhe entre o que têm à espera.</span></button>` : ''}
  <div class="acts"><button class="btn pri" data-a="tab" data-v="sug" data-m="tv">${icon('spark')}Sugerir série</button><button class="btn" data-a="tab" data-v="sug" data-m="movie">${icon('film')}Sugerir filme</button></div>`;
}
// Temporada depois da última que viram. Só aparece em Hoje quando já saiu ou faltam até 14 dias.
// Nova temporada com data até um ano: sobe nas vistas e ganha etiqueta. Mais longe, fica "à espera".
const near = (s) => { const n = newSeason(s); return n && (n.out || inDays(n.when) <= 365) ? n : null; };
function seasonTag(s) {
  const n = near(s);
  if (n) return `<span class="mk new">T${n.t} ${n.out ? 'já saiu' : 'a ' + shortDay(n.when)}</span>`;
  if (s.over) return '<span class="mk">Terminou</span>';
  if (s.wait && s.upTo) return `<span class="mk">À espera da T${s.upTo + 1}</span>`;
  return '';
}
// Temporada acabada e nada marcado para a seguir: a série sai do Hoje e passa para as vistas.
// Só decide com dados frescos do TVmaze, ou se o catálogo diz que a série acabou, para uma falha de rede não a mudar.
const ended = (d) => /Ended|Canceled/i.test(d?.status || '');
const finished = (s, d) => !!(d && s?.status === 'watching' && s.prog && !behind(s, d) && !(d.ep && d.ep.when > Date.now()) && !(d.next?.date && d.next.date >= new Date().toISOString().slice(0, 10)) && (d.airing || ended(d)));
function finish(id) {
  const s = S.shows[id], d = S.info[id];
  if (!finished(s, d)) return;
  save(id, { status: 'seen', rating: s.rating ?? null, wait: !ended(d), over: ended(d) }, ended(d) ? `${s.title} acabou. Passa para as vistas` : `${s.title}: temporada vista. Passa para as vistas até haver mais`);
}
function newSeason(s) {
  const d = S.last[s.id];
  if (s.who || !s.upTo || !d) return null;
  if (d.last?.s > s.upTo) return { t: s.upTo + 1, out: true, soon: true };
  if (d.next?.s > s.upTo && d.next.date) { const when = d.next.date + 'T00:00'; return { t: d.next.s, when, soon: inDays(when) <= 14 }; }
  return null;
}
// Um cartão por série com episódios por ver: o próximo episódio e o "Visto" à mão, sem descer o ecrã.
function goCard({ s, d }) {
  const n = behind(s, d), f = n && following(s.prog, d), aired = d?.last ? idx(d, d.last.s, d.last.n) : 0, seen = s.prog ? idx(d, s.prog.s, s.prog.n) : 0;
  return `<div class="cw"><button class="pc" data-a="open" data-id="${s.id}">${poster(s, 'w342')}${f && aired ? `<span class="bar" aria-hidden="true"><i style="width:${Math.round((seen / aired) * 100)}%"></i></span>` : ''}<b>${esc(s.title)}</b>${f ? `<span class="nx">${epCode(f)} a seguir</span><span class="dim">${n === 1 ? 'Falta 1 episódio' : `Faltam ${n} episódios`}</span>` : '<span class="nx">Em que episódio vão?</span><span class="dim">Toquem para dizer</span>'}</button>${f ? `<div class="vbs"><button class="btn vb" data-a="plus" data-id="${s.id}" aria-label="Marcar ${epCode(f)} de ${esc(s.title)} como visto">${icon('check')}Visto</button>${n > 1 ? `<button class="btn vm" data-a="many" data-id="${s.id}" aria-label="Marcar vários episódios de ${esc(s.title)}">${icon('listcheck')}</button>` : ''}</div>` : ''}</div>`;
}
function goRow({ s, d }) {
  const n = behind(s, d), f = n && following(s.prog, d);
  const line = f ? `<span class="nx">${epCode(f)} a seguir</span><span class="dim">${n === 1 ? 'Falta 1 episódio' : `Faltam ${n} episódios`}</span>`
    : d && !s.prog ? '<span class="nx">Em que episódio vão?</span><span class="dim">Toquem para dizer</span>' : `<span class="dim">${d ? 'Em dia. ' : ''}${nextLine(d)}</span>`;
  return `<div class="go"><button class="gob" data-a="open" data-id="${s.id}">${poster(s, 'w185')}<span class="gx"><b>${esc(s.title)}</b>${line}</span></button>${f ? `<button class="tick" data-a="plus" data-id="${s.id}" aria-label="Marcar ${epCode(f)} de ${esc(s.title)} como visto"><i>${icon('check')}</i>Visto</button>` : ''}</div>`;
}
function newRow({ s, n }) {
  return `<div class="go"><button class="gob" data-a="open" data-id="${s.id}">${poster(s, 'w185')}<span class="gx"><b>${esc(s.title)}</b><span class="nx">${n.out ? `A temporada ${n.t} já saiu` : `A temporada ${n.t} chega a ${shortDay(n.when)}`}</span><span class="dim">Viram ${s.upTo === 1 ? 'a primeira' : 'até à ' + s.upTo + '.ª'}</span></span></button>${n.out ? `<button class="tick" data-a="resume" data-id="${s.id}" aria-label="Seguir a temporada ${n.t} de ${esc(s.title)}"><i>${icon('play')}</i>Seguir</button>` : ''}<button class="tick q" data-a="mute" data-id="${s.id}" data-v="${n.t}" aria-label="Não avisar mais sobre esta temporada de ${esc(s.title)}"><i>${icon('x')}</i>Ignorar</button></div>`;
}
function star({ s, d }, soon) {
  const b = api.img(d.backdrop, 'w1280');
  return `<button class="star ${b ? '' : 'nob h' + hue(s.title)}" data-a="open" data-id="${s.id}">${b ? `<img src="${b}" alt="" decoding="async">` : ''}<span class="sx"><span class="st">${esc(s.title)}</span>
  <span class="sd">${soon ? `${dayName(d.ep.when)}${d.ep.timed ? ' às ' + hour(d.ep.when) : ''}` : nextLine(d)}</span>
  <span>${[soon && epCode(d.ep), d.platforms[0] || d.airing?.channel || d.networks[0]].filter(Boolean).map(esc).join(', ')}</span>${soon && d.ep.type === 'finale' ? '<span class="tags"><i class="tag fin">Último da temporada</i></span>' : ''}</span></button>`;
}
function nextLine(d) {
  if (!d) return 'Sem informação de momento';
  if (d.ep && inDays(d.ep.when) >= 0) return `Volta a ${shortDay(d.ep.when)}`;
  if (d.status === 'Ended' || d.status === 'Canceled') return 'Terminou, podem ver tudo seguido';
  if (d.last?.date) return `Último episódio a ${shortDay(d.last.date + 'T00:00')}, sem data para o próximo`;
  return 'Sem data para o próximo episódio';
}
const chip = (g, v, label) => `<button class="chip" data-a="filter" data-g="${g}" data-v="${v}" aria-pressed="${S.f[g] === v}">${label}</button>`;
function vSug() {
  return `${modeSw()}<h1>${mov() ? 'Que filme vemos?' : 'O que vemos a seguir?'}</h1>
  <div class="chips" role="group" aria-label="Filtros">${Object.values(S.f).some(Boolean) ? `<button class="chip clr" data-a="resetf">${icon('x')}Limpar</button>` : ''}${mov() ? '' : `${chip('kind', 'ficcao', 'Ficção')}${chip('kind', 'reality', 'Reality e concursos')}<i></i>`}${Object.entries(MOODS).map(([k, m]) => chip('mood', k, m.label)).join('')}<i></i>${Object.entries(lengthsOf(mov())).map(([k, m]) => chip('length', k, m.label)).join('')}</div>${minOf() ? `<p class="minr">${icon('star')}Só com IMDb ${dec(minOf())} ou mais<button class="lnk" data-a="settings">Mudar</button></p>` : ''}
  ${S.sugErr ? errBox(S.sugErr, 'resug') : !S.sug ? '<div class="car" aria-busy="true" aria-label="A escolher sugestões"><div class="sk card"></div><div class="sk card"></div></div>'
    : !S.sug.length && S.dry ? `<div class="empty"><h2>Já não há mais com estes filtros</h2><p>Tirem um filtro, ou voltem a ver as que já passaram.</p><button class="btn pri" data-a="resetf">Limpar filtros</button></div>`
    : `<div class="car">${S.sug.map(sugCard).join('')}${S.sug.length < 5 && !S.dry ? '<div class="sk card"></div>' : ''}</div><button class="btn wide" data-a="more">${icon('refresh')}Trocar ${S.sug.length === 5 ? 'as 5' : 'todas'}</button>${guess()}`}`;
}
function sugCard(c) {
  const st = active()[c.id];
  return `<article class="card" data-card="${c.id}"><button class="pb" data-a="open" data-id="${c.id}" aria-label="Ver detalhes de ${esc(c.title)}">${poster(c, 'w500', 1)}</button>
  <h2>${esc(c.title)}</h2>${fit(c.p)}<p class="meta">${[c.year, c.runtime && (isM(c.id) ? hm(c.runtime) : c.runtime + ' min'), where(c)].filter(Boolean).join(', ')}</p><p class="rts">${score(c.rating, c)}${trailer(c, 'tl')}</p>
  <p class="why">${esc(c.why)}</p>
  ${st ? `<p class="done">${icon('check')}${st.status === 'want' ? 'Na lista para ver' : st.status === 'no' ? 'Não voltamos a sugerir' : st.status === 'unsure' ? 'Perguntamos mais tarde' : st.status === 'later' ? 'Fica para outra altura' : isM(c.id) ? 'Nos vistos' : 'Nas vistas'}</p>`
    : S.asking === c.id ? `<div class="acts three">${[3, 2, 1].map((r) => react(c.id, r, 'sugrate')).join('')}</div><div class="acts">${solos(c.id, 'solo')}</div>`
    : `<div class="acts three"><button class="btn pri" data-a="mark" data-id="${c.id}" data-v="want">${icon('plus')}Quero ver</button><button class="btn" data-a="ask" data-id="${c.id}">${icon('check')}Já vimos</button><button class="btn" data-a="mark" data-id="${c.id}" data-v="later">${icon('moon')}Agora não</button></div>`}
  </article>`;
}
const react = (id, r, a, on, solo) => `<button class="btn re ${REACT[r][2]}" data-a="${a}" data-id="${id}" data-v="${r}" ${on !== undefined ? `aria-pressed="${on}"` : ''}>${icon(REACT[r][0])}<span>${solo ? voice(solo, r) : r === 2 && a === 'sugrate' ? 'Foi ok' : REACT[r][1]}</span></button>`;
const solos = (id, a) => US.map(([n, g]) => `<button class="btn" data-a="${a}" data-id="${id}" data-v="${n}">Só ${g} ${n}</button>`).join('');
// "Já viram?" mostra só o tipo escolhido em cima: séries ou filmes.
function deckNow() { const h = S.hold && S.shows[S.hold]; if (h && h.status === 'seen' && !h.rating && myTurn(h)) return h; const ok = (s) => ofMode(s) && !S.deckSkip.has(s.id); return pending().find(ok) || echoes().find(ok) || unsure().find((s) => ok(s) && (S.again || Date.now() - s.at > 7 * 864e5)) || (S.deck || []).find((s) => !S.shows[s.id] && !S.deckSkip.has(s.id)); }
// Deslizar: direita é sempre sim, esquerda é sempre não. "stay" fica na mesma série, com a pergunta seguinte.
function choices(c) {
  const s = S.shows[c.id], t = c.title;
  if (S.step === 'solo' && !s?.who) return null;
  if (s?.status === 'want') return { r: { t: 'Também quero', fn: () => A.echoNow(c.id, true) }, l: { t: 'Passo', fn: () => A.echoNow(c.id, false) } };
  const rate = (r) => ({ t: s.who ? voice(s.who, r) : REACT[r][1], fn: () => A.rateNow(c.id, r) });
  if (s?.status === 'seen') return { r: rate(3), l: rate(1) };
  if (S.step === 'unseen') return { r: { t: 'Quero ver', fn: () => A.markNow(c.id, 'want') }, l: { t: 'Agora não', fn: () => A.markNow(c.id, 'later') } };
  return { r: { t: 'Vimos', stay: true, fn: () => { S.hold = c.id; save(c.id, { status: 'seen', rating: null }, `${t} ${seenTxt(c.id)}`); } }, l: { t: 'Não vimos', stay: true, fn: () => { S.step = 'unseen'; render(true); } } };
}
function vPitch(c) {
  const d = S.full[c.id];
  if (!d) return '<div class="sk row"></div>';
  return `${fit(oddsOf({ ...d, tags: [...new Set([...(d.tags || []), ...(c.tags || [])])] }))}<ul class="pitch">${pitch(c, d).map(([i, t]) => `<li>${icon(i)}<span>${esc(t)}</span></li>`).join('')}</ul>${trailer(d)}`;
}
async function loadPitch(c) {
  if (S.full[c.id]) return;
  let d; try { d = await api.details(c.id); d = { ...d, rating: await api.ratings(d.imdb) }; } catch { d = { id: c.id, title: c.title, year: c.year }; }
  S.full[c.id] = d;
  const el = $('#pitch');
  if (el && +el.dataset.id === c.id) el.innerHTML = vPitch(c);
}
function vDeck() {
  const c = deckNow(), mine = c && S.shows[c.id]?.status === 'seen' ? S.shows[c.id] : null, left = pending().filter(ofMode).length;
  const elsewhere = [...pending(), ...echoes()].filter((s) => !ofMode(s)).length;
  const q0 = mov() ? 'Já viram este?' : 'Já viram esta?';
  if (S.deckErr && !c) return `${modeSw()}<h1>${q0}</h1>${errBox(S.deckErr, 'redeck')}`;
  if (!c) return `${modeSw()}<h1>${q0}</h1>${S.deck ? `<div class="empty"><h2>Por agora é tudo</h2><p>${elsewhere ? `Há ${elsewhere} ${mov() ? (elsewhere === 1 ? 'série' : 'séries') : elsewhere === 1 ? 'filme' : 'filmes'} à espera de resposta.` : 'Já temos muito por onde escolher. Vejam o que sugerimos.'}</p>${elsewhere ? `<button class="btn pri" data-a="mode" data-v="${mov() ? 'tv' : 'movie'}">Responder ${mov() ? (elsewhere === 1 ? 'à série' : 'às séries') : elsewhere === 1 ? 'ao filme' : 'aos filmes'}</button>` : '<button class="btn pri" data-a="tab" data-v="sug">Ver sugestões</button>'}${unsure().length ? `<button class="btn wide" data-a="again">${icon('refresh')}Rever as ${unsure().length} de que não se lembravam</button>` : ''}</div>` : '<div class="sk big"></div>'}`;
  const echo = S.shows[c.id]?.status === 'want' ? S.shows[c.id] : null;
  const am = api.img(c.poster, 'w185'), sides = choices(c);
  return `${am ? `<div class="amb" aria-hidden="true"><img src="${am}" alt=""></div>` : ''}${modeSw()}<div class="deck ${echo || (S.step === 'unseen' && !mine) ? 'woo' : ''}"><h1>${echo ? `${Art(wantsOf(echo)[0])} quer ver. E tu?` : mine?.who ? (mine.who === me() ? 'E tu, gostaste?' : `${Art(mine.who)} gostou?`) : S.step === 'solo' ? 'Quem viu?' : mine ? 'O que acharam?' : S.step === 'unseen' ? 'E se lhe derem uma hipótese?' : `Já viram ${este(c.id)}?`}</h1>
  <div class="swp">${sides ? `<span class="sl" aria-hidden="true">${icon('back')}${sides.l.t}</span>` : ''}<button class="pb bigp" data-a="open" data-id="${c.id}" aria-label="Ver detalhes de ${esc(c.title)}">${poster(c, 'w500', 1)}${sides ? `<span class="stp no" aria-hidden="true">${sides.l.t}</span><span class="stp yes" aria-hidden="true">${sides.r.t}</span>` : ''}</button>${sides ? `<span class="sr" aria-hidden="true">${icon('fwd')}${sides.r.t}</span>` : ''}</div>
  <div class="dx"><p class="dt"><b>${esc(c.title)}</b>${c.year ? `<span class="dim"> ${c.year}</span>` : ''}</p>
  <p class="syn" id="ov" data-id="${c.id}">${esc(S.ov[c.id] ?? '')}</p>${mine ? '' : echo || S.step === 'unseen' ? `<div id="pitch" data-id="${c.id}">${vPitch(c)}</div>` : `<p class="hint2">${esc(c.src ? reason(c) : '')}</p>`}
  ${echo ? `<div class="acts"><button class="btn pri re love" data-a="echo" data-id="${c.id}" data-v="1">${icon('heart')}Também quero</button><button class="btn" data-a="echo" data-id="${c.id}">${icon('moon')}Passo</button></div><div class="foot"><button class="lnk" data-a="seenit" data-id="${c.id}">Já vimos ${este(c.id)}</button></div>`
    : S.step === 'solo' && !mine?.who ? `<div class="acts">${solos(c.id, 'dsolo')}</div><button class="lnk" data-a="step" data-v="base">${icon('back')}Voltar</button>`
    : S.step === 'unseen' && !mine ? `<div class="acts"><button class="btn pri" data-a="dmark" data-id="${c.id}" data-v="want">${icon('plus')}Quero ver</button><button class="btn" data-a="dmark" data-id="${c.id}" data-v="later">${icon('moon')}Agora não</button></div><div class="foot"><button class="lnk" data-a="step" data-v="base">Afinal já vimos</button><button class="lnk" data-a="dmark" data-id="${c.id}" data-v="no">Não é para nós</button></div>`
    : `<div class="acts">${[3, 2, 1].map((r) => react(c.id, r, 'rate', undefined, mine?.who)).join('')}${mine ? `<button class="btn re" data-a="skip" data-id="${c.id}">${icon('next')}<span>Decidir depois</span></button>` : `<button class="btn re" data-a="step" data-v="unseen">${icon('unseen')}<span>Não vimos</span></button>`}</div><div class="foot">${mine?.who || US.length < 2 ? '' : `<button class="lnk" data-a="step" data-v="solo">Só um de nós viu</button>`}${mine ? '' : `<button class="lnk" data-a="forgot" data-id="${c.id}">Não me lembro</button>`}${mine ? `<span class="dim">${left === 1 ? 'É a última' : `Faltam ${left}`}</span>` : ''}</div>`}</div></div>`;
}
function vLista() {
  // Nos filmes não há "A ver": se a app abrir já em Filmes, a lista começa em "Para ver".
  if (mov() && S.list === 'watching') S.list = 'want';
  const seg = mov() ? [['want', 'Para ver'], ['seen', 'Vistos']] : [['watching', 'A ver'], ['want', 'Para ver'], ['seen', 'Vistas']];
  const l = S.list === 'seen' ? byM('seen').sort((a, b) => !!near(b) - !!near(a) || (b.rating || 0) - (a.rating || 0)) : S.list === 'want' ? wanted().filter(ofMode) : byM(S.list);
  const empty = mov() ? { want: ['Nenhum filme à espera', 'Toquem em "Quero ver" num filme sugerido. Há 10 lugares, para a lista não crescer sem fim.'], seen: ['Ainda sem filmes vistos', 'Respondam em "Já viram?" e os vossos filmes aparecem aqui.'] }[S.list]
    : { watching: ['Não estão a ver nada', 'Quando começarem uma série, marquem "A ver" e os episódios aparecem em Hoje.'], want: ['Lista por estrear', 'Toquem em "Quero ver" numa sugestão. Há 10 lugares, para a lista não crescer sem fim.'], seen: ['Ainda sem vistas', 'Respondam em "Já viram?" e as vossas séries aparecem aqui.'] }[S.list];
  return `${modeSw()}<h1>A nossa lista</h1>
  <label class="find">${icon('search')}<input id="q" type="search" placeholder="${mov() ? 'Procurar um filme' : 'Procurar uma série'}" value="${esc(S.q)}" autocomplete="off" enterkeyhint="search" aria-label="${mov() ? 'Procurar um filme para juntar' : 'Procurar uma série para juntar'}"></label>
  <div id="found">${vFound()}</div>
  <div id="mine" ${S.q.trim().length > 1 ? 'hidden' : ''}><div class="seg" role="group" aria-label="Lista">${seg.map(([k, t]) => `<button data-a="list" data-v="${k}" aria-pressed="${S.list === k}">${t} <span>${byM(k).length}</span></button>`).join('')}</div>
  ${l.length ? `<div class="grid">${l.map((s) => `<button class="pc" data-a="open" data-id="${s.id}">${poster(s, 'w342')}<b>${esc(s.title)}</b>${s.rating ? `<span class="mk ${REACT[s.rating][2]}">${icon(REACT[s.rating][0])}${esc(said(s, s.rating))}</span>` : s.status === 'seen' ? `<span class="mk">${s.who ? `Só ${esc(art(s.who))}, por avaliar` : 'Por avaliar'}</span>` : s.status === 'want' ? wantTag(s) : s.status === 'watching' && s.who ? `<span class="mk">Só ${esc(art(s.who))}</span>` : ''}${s.status === 'seen' ? seasonTag(s) : ''}</button>`).join('')}</div>` : `<div class="empty"><h2>${empty[0]}</h2><p>${empty[1]}</p></div>`}</div>`;
}
function vFound() {
  if (S.q.trim().length < 2) return '';
  if (S.find instanceof Error) return '<p class="lead">A procura falhou. Vejam a ligação e escrevam outra vez.</p>';
  if (!S.find) return '<div class="sk row"></div><div class="sk row"></div>';
  // Procura só no tipo escolhido em cima. Se o nome só existir do outro lado, diz e deixa mudar.
  const here = S.find.filter(ofMode), other = S.find.length - here.length;
  const hop = other ? `<button class="lnk" data-a="mode" data-v="${mov() ? 'tv' : 'movie'}">${icon(mov() ? 'tv' : 'film')}${other === 1 ? (mov() ? 'Há 1 série' : 'Há 1 filme') : `Há ${other} ${mov() ? 'séries' : 'filmes'}`} com este nome</button>` : '';
  if (!here.length) return `<p class="lead">${mov() ? 'Nenhum filme' : 'Nenhuma série'} com o nome "${esc(S.q)}".${other ? '' : ' Experimentem o título original.'}</p>${hop}`;
  return here.slice(0, 8).map((s) => `<button class="row" data-a="open" data-id="${s.id}">${poster(s, 'w185')}<span><b>${esc(s.title)}</b><span class="dim">${[s.year, ['want', 'watching', 'seen'].includes(S.shows[s.id]?.status) && 'já na lista'].filter(Boolean).join(', ')}</span></span></button>`).join('') + hop;
}
const TABS = [['hoje', 'home', 'Hoje', vHoje], ['sug', 'spark', 'Sugestões', vSug], ['deck', 'deck', 'Já viram?', vDeck], ['lista', 'list', 'Lista', vLista]];

/* ---------- entrada ---------- */
function vGate() {
  const brand = `<p class="mark big" role="img" aria-label="MJflix"><span class="tile">${MARK}</span>${WORD}</p>`;
  if (S.gate === 'login') return `<main class="gate">${brand}<h1>${invited() ? 'Tens um convite' : 'Sofá pronto?'}</h1><p>${invited() ? 'Alguém partilhou contigo a lista de séries lá de casa. Entra com a tua conta Google para te juntares.' : 'Entrem com a vossa conta Google. A lista é a mesma nos dois telemóveis.'}</p>${S.msg ? `<p class="err" role="alert">${esc(S.msg)}</p>` : ''}<button class="btn pri wide" data-a="login">Entrar com o Google</button></main>`;
  if (S.gate === 'sem-acesso') return `<main class="gate">${brand}<h1>Esta conta não tem acesso</h1><p>${esc(S.user?.email || '')} não está na lista de emails autorizados nas regras do Firestore.</p><button class="btn pri wide" data-a="logout">Usar outra conta</button></main>`;
  if (S.gate === 'sem-casa') return `<main class="gate">${brand}<h1>Falta o convite</h1><p>A MJflix funciona por convite. Abre a ligação que te mandaram, com esta conta Google (${esc(S.user?.email || '')}).</p><button class="lnk" data-a="logout">Usar outra conta</button></main>`;
  if (S.gate === 'convite') return `<main class="gate">${brand}<h1>O convite não abriu</h1><p>A ligação pode estar incompleta ou já ter sido trocada por outra. Pede um convite novo a quem te convidou.</p><button class="btn pri wide" data-a="reload">Tentar outra vez</button><button class="lnk" data-a="logout">Usar outra conta</button></main>`;
  if (S.gate === 'erro') return `<main class="gate">${brand}<h1>Não foi possível abrir</h1><p>${esc(S.msg)}</p><button class="btn pri wide" data-a="reload">Tentar outra vez</button></main>`;
  if (S.gate === 'chaves') return `<main class="gate">${brand}<h1>Ligar o catálogo</h1><p>Só é preciso fazer isto uma vez. As chaves ficam ${store.kind === 'cloud' ? 'guardadas na vossa base de dados, atrás do login' : 'só neste telemóvel'}.</p>${keyForm()}</main>`;
  return `<main class="gate">${brand}<p>${esc(S.msg || 'A abrir a vossa lista')}</p></main>`;
}
const person = (k, v, t) => `<div class="two pe"><label>${t}<input name="n${k}" required maxlength="20" autocomplete="off" value="${esc(v)}"></label><label class="sel"><span class="vh">Ele ou ela</span><select name="g${k}" aria-label="Ele ou ela"><option value="o">Ele</option><option value="a">Ela</option></select></label></div>`;
const invited = () => /^#entrar=/.test(location.hash);
const keyForm = (m = {}) => `<form id="keys"><label>Chave do TMDB<input name="tmdb" required autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(m.tmdb)}"></label><p class="hint">Catálogo, cartazes e plataformas. <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">Pedir no TMDB</a></p>
<label>Chave do OMDb (opcional)<input name="omdb" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(m.omdb)}"></label><p class="hint">Notas do IMDb e do Rotten Tomatoes. <a href="https://www.omdbapi.com/apikey.aspx" target="_blank" rel="noopener">Pedir no OMDb</a></p>
<p class="err" id="kerr" role="alert"></p><button class="btn pri wide">Guardar chaves</button></form>`;

function render(keep) {
  if (S.gate) { app.innerHTML = S.html = vGate(); return; }
  const y = scrollY, car = $('.car')?.scrollLeft, chips = $('.chips')?.scrollLeft;
  const act = document.activeElement, foc = act?.id === 'q', key = app.contains(act) && act.dataset?.a ? ['a', 'id', 'v', 'g'].filter((k) => act.dataset[k]).map((k) => `[data-${k}="${act.dataset[k]}"]`).join('') : null;
  const html = `<header><button class="mark" data-a="tab" data-v="hoje" aria-label="MJflix, ir para Hoje">${WORD}</button><button class="ib" data-a="settings" aria-label="Definições">${icon('gear')}</button></header>
  ${DEMO ? '<p class="demo">Exemplo com dados ilustrativos</p>' : ''}<main class="v-${S.tab}">${TABS.find((t) => t[0] === S.tab)[3]()}</main>
  <nav aria-label="Principal">${TABS.map(([k, i, t]) => `<button data-a="tab" data-v="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${icon(i)}<span>${t}</span>${k === 'deck' && todo() ? `<em aria-label="${todo()} por responder">${todo()}</em>` : ''}</button>`).join('')}</nav>`;
  // Se nada mudou no ecrã, não o redesenha.
  if (keep && html === S.html) return;
  app.innerHTML = S.html = html;
  if (key && keep) app.querySelector(key)?.focus({ preventScroll: true });
  if (S.tab === 'deck') { loadOv(); const c = deckNow(); if (c && (S.step === 'unseen' || S.shows[c.id]?.status === 'want')) loadPitch(c); }
  scrollTo(0, keep ? y : 0);
  if (keep && car && $('.car')) $('.car').scrollLeft = car;
  if (keep && chips && $('.chips')) $('.chips').scrollLeft = chips;
  if (foc) { const q = $('#q'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }
}
// Sinopse em "Já viram?": carrega a da série à vista e adianta as duas seguintes.
async function loadOv() {
  const cur = deckNow();
  if (!cur) return;
  const next = [...pending(), ...(S.deck || []).filter((x) => !S.shows[x.id])].filter((x) => x.id !== cur.id && !S.deckSkip.has(x.id)).slice(0, 2);
  for (const { id } of [cur, ...next]) {
    if (S.ov[id] !== undefined) continue;
    S.ov[id] = null;
    try { S.ov[id] = (await api.details(id)).overview || 'Sem descrição disponível.'; } catch { S.ov[id] = undefined; continue; }
    const el = $('#ov');
    if (el && +el.dataset.id === id) el.textContent = S.ov[id];
  }
}
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);

/* ---------- dados ---------- */
let loading = false;
async function loadInfo() {
  if (loading) return;
  loading = true;
  try { await loadAll(); } finally { loading = false; }
}
async function loadAll() {
  for (const s of by('watching')) {
    if (S.info[s.id] !== undefined) continue;
    try { S.info[s.id] = await api.full(s.id); } catch { S.info[s.id] = null; }
    if (finished(S.shows[s.id], S.info[s.id])) finish(s.id);
    if (S.tab === 'hoje' && !S.gate) render(true);
  }
  for (const { id } of by('seen')) {
    if (S.last[id]) continue;
    let d; try { d = await api.details(id); } catch { continue; }
    S.last[id] = d;
    // Ao marcar como vista, assume-se tudo o que já saiu. Muda-se no detalhe.
    const s = S.shows[id], up = d.last?.s || d.seasons;
    const add = { ...(s?.status === 'seen' && !s.upTo && up ? { upTo: up } : {}), ...(s && !s.fx ? { fx: feats(d) } : {}) };
    if (s && Object.keys(add).length) Promise.resolve(store.put({ ...s, ...add })).catch(() => {});
  }
  // Retrato das restantes séries, uma só vez, para o modelo aprender também com elas.
  for (const { id } of Object.values(S.shows).filter((s) => !s.fx && s.status !== 'seen')) {
    let d; try { d = await api.details(id); } catch { continue; }
    if (S.shows[id] && !S.shows[id].fx) Promise.resolve(store.put({ ...S.shows[id], fx: feats(d) })).catch(() => {});
  }
  if (S.tab === 'hoje' && !S.gate) render(true);
}
async function loadSug(fresh) {
  const me = ++busy;
  S.sug = null; S.sugErr = null; S.asking = null; S.dry = false; gone = null;
  if (fresh) S.ranked = null;
  if (S.tab === 'sug') render(true);
  try {
    S.ranked ||= await rank(active(), F(), think());
    const r = await pick(S.ranked, { ...F(), liked: await liked() }, new Set([...S.seen, ...Object.keys(active()).map(Number)]), S.brain);
    if (me !== busy) return;
    S.sug = r; S.dry = r.length < 5; r.forEach((x) => S.seen.add(x.id));
  } catch (e) { if (me !== busy) return; S.sugErr = e; }
  if (S.tab === 'sug') render(true);
}
// Ao responderem a uma sugestão, ela sai e entra outra no fim: ficam sempre cinco.
let gone = null, filling = false;
function leaveSug(id) {
  setTimeout(() => {
    const i = S.sug?.findIndex((x) => x.id === id) ?? -1;
    if (i < 0 || !active()[id]) return;
    const cut = () => {
      const k = S.sug?.findIndex((x) => x.id === id) ?? -1;
      if (k < 0 || !active()[id]) return;
      gone = { item: S.sug[k], k };
      S.sug = S.sug.filter((x) => x.id !== id);
      if (S.tab === 'sug') render(true);
      refill();
    };
    const el = S.tab === 'sug' && !sheet.open && $(`[data-card="${id}"]`);
    if (!el || calm()) return cut();
    const w = el.offsetWidth;
    el.animate([{ opacity: 1, width: w + 'px', marginRight: 0 }, { opacity: 0, width: w + 'px', marginRight: 0, transform: 'translateY(-18px)', offset: 0.45 }, { opacity: 0, width: 0, marginRight: '-14px', transform: 'translateY(-18px)' }], { duration: 420, easing: spring, fill: 'forwards' });
    el.style.overflow = 'hidden'; setTimeout(cut, 410);
  }, 750);
}
function backSug() {
  const g = gone; gone = null;
  if (!g || !S.sug || S.sug.some((x) => x.id === g.item.id)) return;
  const l = [...S.sug]; l.splice(g.k, 0, g.item);
  l.splice(5).forEach((x) => S.seen.delete(x.id));
  S.sug = l;
  if (S.tab === 'sug') render(true);
}
async function refill() {
  if (filling) return;
  filling = true;
  const me = busy;
  try {
    while (S.sug && S.sug.length < 5 && me === busy) {
      S.ranked ||= await rank(active(), F(), think());
      const r = await pick(S.ranked, { ...F(), liked: await liked() }, new Set([...S.seen, ...Object.keys(active()).map(Number)]), S.brain, 1, S.sug);
      if (me !== busy || !r.length) break;
      if (S.sug.length >= 5) break;
      S.sug = [...S.sug, ...r]; r.forEach((x) => S.seen.add(x.id));
      if (S.tab === 'sug') render(true);
    }
    if (me === busy) S.dry = S.sug?.length < 5;
  } catch { S.dry = true; } finally { filling = false; if (S.tab === 'sug' && me === busy) render(true); }
}
async function loadDeck() {
  S.deckErr = null; const m = S.mode;
  try {
    // Séries muito vistas perto do vosso gosto: são as que mais provavelmente já conhecem.
    const d = (await rank(S.shows, { type: m }, think())).filter((c) => c.votes > (m === 'movie' ? 1500 : 150)).sort((a, b) => (b.score + Math.log10(b.votes + 1)) - (a.score + Math.log10(a.votes + 1))).slice(0, 60);
    if (m === S.mode) S.deck = d; else (S.keep[m] ||= {}).deck = d;
  } catch (e) { if (m === S.mode) S.deckErr = e; }
  if (S.tab === 'deck') render(true);
}
const known = (id) => S.shows[id] || S.info[id] || S.sug?.find((x) => x.id === id) || S.deck?.find((x) => x.id === id) || (Array.isArray(S.find) && S.find.find((x) => x.id === id));
let toastT, undo;
function toast(t, fn, ms = 5000) {
  undo = fn; clearTimeout(toastT);
  $('#toast').innerHTML = `<span>${esc(t)}</span>${fn ? `<button data-a="undo">${icon('undo')}Anular</button>` : ''}`;
  $('#toast').classList.add('on');
  // Dentro de um <dialog> aberto, o aviso tem de estar na mesma camada para se ver.
  (sheet.open ? sheet : document.body).append($('#toast'));
  toastT = setTimeout(() => $('#toast').classList.remove('on'), ms);
}
function save(id, patch, text) {
  const old = S.shows[id], k = known(id);
  if (!k) return;
  const s = { id, title: k.title, year: k.year ?? null, poster: k.poster ?? null, genres: k.genres || [], status: 'seen', rating: null, lang: 'en', at: Date.now(), ...(old || {}), ...patch };
  if (patch.prog) { s.progAt = Date.now(); s.eps = (old?.eps || 0) + 1; }
  const rich = S.full[id] || S.sug?.find((x) => x.id === id) || (S.cur?.id === id ? S.cur : null);
  if (!s.fx && rich?.genres) s.fx = feats(rich);
  if (!old && !s.p && (k.p || rich?.p)) s.p = +(rich?.p || k.p).toFixed(2);
  if (patch.status === 'seen' && old?.status !== 'seen') s.ask = me();
  if (patch.status === 'seen' && old?.status !== 'seen') { s.upTo = null; s.part = false; delete S.last[id]; setTimeout(loadInfo, 400); }
  if (patch.status && !['seen', 'watching'].includes(patch.status)) s.who = null;
  if (patch.status === 'watching') { s.wait = false; s.over = false; }
  if (patch.status === 'watching' && old?.status !== 'watching') {
    s.prog = old?.status === 'want' ? { s: 1, n: 0 } : old?.upTo ? { s: old.upTo, n: 999 } : null;
    delete S.info[id]; setTimeout(loadInfo, 400);
  }
  if (patch.status === 'want' && old?.status !== 'want') { s.by = me() || S.user?.displayName?.split(' ')[0] || null; s.wants = me() ? [me()] : []; s.pass = []; s.metBy = []; }
  if (patch.status && old?.status !== patch.status) s.at = Date.now();
  S.ranked = null;
  Promise.resolve(store.put(s)).catch(() => toast('Não ficou guardado. Tentem outra vez.'));
  touchCasa();
  if (patch.prog && finished(s, S.info[id])) setTimeout(() => finish(id), 1600);
  if (patch.status && S.sug?.some((x) => x.id === id)) leaveSug(id);
  // A lista "Para ver" tem lugares contados: ao entrar mais uma, a mais antiga dá o lugar.
  let out = null;
  if (patch.status === 'want' && old?.status !== 'want') {
    const w = by('want').filter((x) => x.id !== id && isM(x.id) === isM(id));
    if (w.length >= WANT_MAX) { out = w.filter((x) => !isMatch(x)).at(-1) || w.at(-1); Promise.resolve(store.put({ ...out, status: 'later', at: Date.now() })).catch(() => {}); text = `${k.title} entrou, ${out.title} deu o lugar`; }
  }
  if (text) toast(text, () => { if (out) Promise.resolve(store.put(out)).catch(() => {}); Promise.resolve(old ? store.put(old) : store.del(id)).catch(() => {}); S.deckSkip.delete(id); S.ranked = null; if (gone?.item.id === id) setTimeout(backSug, 60); });
}
const TXT = { later: 'fica para outra altura', want: 'ficou na lista para ver', no: 'não volta a aparecer', watching: 'está em "A ver"', seen: 'está nas vistas' };
const seenTxt = (id) => (isM(id) ? 'está nos vistos' : TXT.seen);
const txt = (id, v) => (v === 'seen' ? seenTxt(id) : TXT[v]);

/* ---------- detalhe ---------- */
let openId = null;
async function openShow(id) {
  openId = id;
  sheet.innerHTML = `<button class="ib close" data-a="close" aria-label="Fechar">${icon('x')}</button><div class="sk big"></div>`;
  if (!sheet.open) sheet.showModal();
  let d; try { d = await api.full(id); } catch { d = null; }
  if (openId !== id) return;
  if (d) { if (S.shows[id]?.status === 'watching') S.info[id] = d; note(d, 'o'); drawShow(d); extras(d); } else sheet.innerHTML = `<button class="ib close" data-a="close" aria-label="Fechar">${icon('x')}</button><div class="empty"><h2>Não abriu</h2><p>Vejam a ligação e tentem outra vez.</p><button class="btn pri" data-a="open" data-id="${id}">Tentar outra vez</button></div>`;
}
// Saga e "Mais como esta" chegam depois da ficha abrir, e ficam guardados para não piscarem quando a ficha se redesenha.
const EX = { saga: {}, more: {} };
async function extras(d) {
  const jobs = [];
  if (d.coll && !EX.saga[d.id]) jobs.push(api.collection(d.coll.id).then((l) => { EX.saga[d.id] = { name: d.coll.name, parts: l }; }).catch(() => {}));
  if (!EX.more[d.id]) jobs.push(moreLike(d, S.shows).then((l) => { EX.more[d.id] = l; }).catch(() => { EX.more[d.id] = []; }));
  await Promise.all(jobs);
  if (!sheet.open || S.cur?.id !== d.id) return;
  const a = $('#saga'), b = $('#morelike');
  if (a) a.innerHTML = sagaHtml(d); if (b) b.innerHTML = moreHtml(d);
}
// Sinopses dos episódios: o último que viram à vista, o seguinte escondido (pode estragar a surpresa).
EX.eps = {};
const epsOf = (id, s) => EX.eps[`${id}:${s}`];
function loadEps(id, seasons, then) {
  const miss = [...new Set(seasons)].filter((s) => s > 0 && !epsOf(id, s));
  if (!miss.length) return;
  miss.forEach((s) => { EX.eps[`${id}:${s}`] = []; });
  Promise.all(miss.map((s) => api.season(id, s).then((l) => { EX.eps[`${id}:${s}`] = l; }).catch(() => {}))).then(then);
}
const epOf = (id, e) => e && (epsOf(id, e.s) || []).find((x) => x.n === e.n);
const epName = (x) => (x?.name ? ` · ${esc(x.name)}` : '');
const epOv = (x) => (x?.ov ? `<p class="epov"${x.en ? ' lang="en"' : ''}>${esc(x.ov)}${x.en ? ' <span class="dim">(em inglês)</span>' : ''}</p>` : '');
function epsHtml(s, d) {
  if (s?.status !== 'watching' || !s.prog || isM(d.id)) return '';
  const last = s.prog.n ? s.prog : null, next = behind(s, d) ? following(s.prog, d) : null;
  const a = epOf(d.id, last), b = epOf(d.id, next);
  if (!a?.ov && !b?.ov && !a?.name && !b?.name) return '';
  return `<div class="epbox">${last && (a?.name || a?.ov) ? `<div class="ep1"><p class="epk">O último que viram, ${epCode(last)}${epName(a)}</p>${epOv(a)}</div>` : ''}
  ${next && (b?.name || b?.ov) ? `<details class="ep1 nx"><summary><span class="epk">A seguir, ${epCode(next)}${epName(b)}</span>${b?.ov ? '<span class="dim">Ler a sinopse</span>' : ''}</summary>${epOv(b)}</details>` : ''}</div>`;
}
function wantEps(d) {
  const s = S.shows[d.id]; if (s?.status !== 'watching' || !s.prog || isM(d.id)) return;
  const n = behind(s, d) ? following(s.prog, d) : null;
  loadEps(d.id, [s.prog.s, n?.s].filter(Boolean), () => { const e = $('#sheet #eps'); if (e && S.cur?.id === d.id) e.innerHTML = epsHtml(S.shows[d.id], d); });
}
const mini = (x, extra = '') => `<button class="pc" data-a="open" data-id="${x.id}">${poster(x)}<b>${esc(x.title)}</b>${extra}</button>`;
function sagaHtml(d) {
  const g = EX.saga[d.id]; if (!g || g.parts.length < 2) return '';
  const seen = g.parts.filter((x) => S.shows[x.id]?.status === 'seen').length;
  const next = g.parts.find((x) => x.id !== d.id && S.shows[x.id]?.status !== 'seen' && x.first && x.first <= new Date().toISOString().slice(0, 10));
  const lastSeen = Math.max(-1, ...g.parts.map((x, i) => (S.shows[x.id]?.status === 'seen' ? i : -1)));
  const label = next && g.parts.indexOf(next) < lastSeen ? 'Falta ver' : 'A seguir';
  return `<h2 class="lb">Saga ${esc(g.name)}</h2><p class="dim">${seen ? `Viram ${seen} de ${g.parts.length}.` : `${g.parts.length} filmes.`}${next ? ` ${label}: ${esc(next.title)}.` : ''}</p>
  <div class="shelf mini">${g.parts.map((x, i) => mini(x, `<span class="mk${S.shows[x.id]?.status === 'seen' ? ' new' : ''}">${x.id === d.id ? 'Este' : S.shows[x.id]?.status === 'seen' ? 'Visto' : x.first && x.first > new Date().toISOString().slice(0, 10) ? 'Em breve' : `Parte ${i + 1}`}</span>`)).join('')}</div>`;
}
function moreHtml(d) {
  const l = EX.more[d.id];
  if (l === undefined) return `<h2 class="lb">Mais como ${isM(d.id) ? 'este' : 'esta'}</h2><div class="shelf mini">${'<div class="sk pc"></div>'.repeat(3)}</div>`;
  if (!l.length) return '';
  return `<h2 class="lb">Mais como ${isM(d.id) ? 'este' : 'esta'}</h2><div class="shelf mini">${l.map((x) => mini(x, ['want', 'watching', 'seen'].includes(S.shows[x.id]?.status) ? '<span class="mk">Na lista</span>' : '')).join('')}</div>`;
}
function drawShow(d) {
  queueMicrotask(() => wantEps(d));
  const s = S.shows[d.id], a = d.airing, u = api.img(d.backdrop, 'w1280');
  sheet.dataset.d = d.id; S.cur = d;
  const dd = (t, v) => (v ? `<div><dt>${t}</dt><dd>${v}</dd></div>` : '');
  const ep = d.ep && inDays(d.ep.when) >= 0 ? `${dayName(d.ep.when)}${d.ep.timed ? ' às ' + hour(d.ep.when) : ''}<br>${epCode(d.ep)}${d.ep.name ? ', ' + esc(d.ep.name) : ''}${d.ep.type === 'finale' ? '<br>Último da temporada' : ''}` : esc(nextLine(d));
  const m = isM(d.id), st = m ? [['want', 'Quero ver'], ['seen', 'Visto']] : [['want', 'Quero ver'], ['watching', 'A ver'], ['seen', 'Vista']];
  sheet.innerHTML = `<button class="ib close" data-a="close" aria-label="Fechar">${icon('x')}</button>
  <div class="hero ${u ? '' : 'nob h' + hue(d.title)}">${u ? `<img src="${u}" alt="">` : ''}</div>
  <div class="sb"><div class="hd">${poster(d, 'w342', 1)}<div><h1>${esc(d.title)}</h1><p class="meta">${[m && 'Filme', d.year, d.seasons && `${d.seasons} ${d.seasons === 1 ? 'temporada' : 'temporadas'}`, d.runtime && (m ? hm(d.runtime) : d.runtime + ' min'), d.genres.map((g) => G[g]).filter(Boolean).slice(0, 3).join(', ')].filter(Boolean).join(' · ')}</p>
  ${!s || ['want', 'later', 'unsure'].includes(s.status) ? fit(oddsOf(d)) : ''}<p class="rts">${score(d.rating, d)}${trailer(d, 'tl')}</p></div></div>
  ${s?.status === 'want' ? wantTag(s) : ''}${s?.status === 'want' && me() && !wantsOf(s).includes(me()) ? `<button class="btn pri me2" data-a="status" data-id="${d.id}" data-v="want">${icon('heart')}Também quero</button>` : ''}
  <div class="seg" role="group" aria-label="Estado">${st.map(([k, t]) => `<button data-a="status" data-id="${d.id}" data-v="${k}" aria-pressed="${s?.status === k}">${t}</button>`).join('')}</div>
  ${(s?.status === 'seen' || (s?.status === 'watching' && !m)) && US.length > 1 ? `<h2 class="lb">${s.status === 'seen' ? 'Quem viu' : 'Quem está a ver'}</h2><div class="seg" role="group" aria-label="${s.status === 'seen' ? 'Quem viu' : 'Quem está a ver'}">${[['', 'Os dois'], ...US.map(([n]) => [n, `Só ${n}`])].map(([k, t]) => `<button data-a="who" data-id="${d.id}" data-v="${k}" aria-pressed="${(s.who || '') === k}">${t}</button>`).join('')}</div>` : ''}
  ${s?.status === 'seen' && s.who && me() && s.who !== me() ? `<p class="vote">${s.rating ? `${icon(REACT[s.rating][0])}${esc(said(s, s.rating))}` : `O voto é d${art(s.who)}. A pergunta aparece na sessão d${US.find((u) => u[0] === s.who)[1] === 'a' ? 'ela' : 'ele'}.`}</p>` : s?.status === 'seen' || s?.status === 'watching' ? `<div class="acts three">${[3, 2, 1].map((r) => react(d.id, r, 'srate', s.rating === r, s.who)).join('')}</div>` : ''}
  ${d.overview ? `<p class="ov">${esc(d.overview)}</p>` : ''}
  ${voices(d)}
  ${progress(s, d)}
  <div id="saga">${sagaHtml(d)}</div><div id="morelike">${moreHtml(d)}</div>
  <dl>${m ? dd('Estreia', d.first && esc(shortDay(d.first + 'T00:00'))) + dd('Realização', esc(d.director || '')) + dd('Com', esc((d.cast || []).join(', '))) : dd('Próximo episódio', ep)}${dd('Onde ver em Portugal', d.platforms.length ? esc(d.platforms.join(', ')) : 'Sem streaming conhecido' + (d.buy.length ? '. Comprar ou alugar: ' + esc(d.buy.slice(0, 3).join(', ')) : ''))}
  ${m ? '' : dd('Canal de origem', esc(a?.channel ? a.channel + (a.country ? ` (${a.country})` : '') : d.networks[0] || '')) + dd('Dia habitual', a?.days?.length ? esc(a.days.map((x) => DAYS[x] || x).join(', ')) + (a.country ? ', no país de origem' : '') : '')}</dl>
  ${d.imdb && !DEMO ? `<a class="lnk" href="https://www.imdb.com/title/${encodeURIComponent(d.imdb)}/" target="_blank" rel="noopener">${icon('ext')}Abrir no IMDb</a>` : ''}
  ${!s || ['want', 'later', 'unsure'].includes(s.status) ? `<button class="lnk" data-a="nope" data-id="${d.id}">${icon('x')}Não é para nós</button>` : ''}${s ? `<button class="lnk" data-a="remove" data-id="${d.id}">${icon('trash')}Tirar da nossa lista</button>` : ''}</div>`;
}
// Os críticos não têm uma fonte gratuita: atalho para lá. O que há de graça são as opiniões do TMDB.
function voices(d) {
  const q = encodeURIComponent(d.title), l = d.reviews || [];
  return `<h2 class="lb">O que dizem lá fora</h2>
  <div class="acts out2"><a class="btn" href="https://www.rottentomatoes.com/search?search=${q}" target="_blank" rel="noopener">${icon('ext')}Rotten Tomatoes</a><a class="btn" href="https://www.metacritic.com/search/${q}/" target="_blank" rel="noopener">${icon('ext')}Metacritic</a></div>
  ${l.length ? `<details class="rev"><summary>${l.length === 1 ? 'Ler 1 opinião do público' : `Ler ${l.length} opiniões do público`}<span class="dim">Em inglês, e pode ter spoilers</span></summary>${l.map((x) => `<blockquote lang="en"><p>${esc(x.text)}${x.text.length >= 240 ? '…' : ''}</p><footer>${esc(x.who)}${x.score ? `, ${x.score}/10` : ''}${x.id ? ` <a href="https://www.themoviedb.org/review/${x.id}" target="_blank" rel="noopener">no TMDB</a>` : ''}</footer></blockquote>`).join('')}</details>` : ''}`;
}
function progress(s, d) {
  const top = d.last?.s || d.seasons, opt = (n, sel, t) => `<option value="${n}" ${n === sel ? 'selected' : ''}>${t}</option>`;
  const list = (k) => Array.from({ length: k }, (_, i) => i + 1);
  if (!s || !top) return '';
  if (s.status === 'seen') return `<label class="sel">${s.who ? 'O que viu' : 'O que viram'}<select data-c="upto" data-id="${d.id}">${opt(top, s.part ? 0 : s.upTo || top, 'Tudo o que saiu')}${top > 1 ? opt(-1, s.part ? -1 : 0, 'Só algumas temporadas') : ''}${list(top - 1).reverse().map((n) => opt(n, s.part ? 0 : s.upTo || top, `Até à temporada ${n}`)).join('')}</select></label>`;
  if (s.status !== 'watching') return '';
  const p = s.prog || { s: 0, n: 0 }, ps = Math.min(p.s, top), max = ps === d.last?.s ? d.last.n : d.counts[ps] || 0, n = behind(s, d);
  return `<h2 class="lb" id="prog">Último episódio que viram</h2><div class="two"><label class="sel"><span class="vh">Temporada</span><select data-c="ps" data-id="${d.id}">${p.s ? '' : opt(0, 0, 'Temporada')}${list(top).map((x) => opt(x, ps, `Temporada ${x}`)).join('')}</select></label>
  <label class="sel"><span class="vh">Episódio</span><select data-c="pn" data-id="${d.id}" ${p.s ? '' : 'disabled'}>${opt(0, p.n, 'Nenhum')}${list(max).map((x) => opt(x, Math.min(p.n, max), `Episódio ${x}`)).join('')}</select></label></div>
  <p class="dim">${!s.prog ? 'Digam onde vão, e a app conta o que falta.' : n ? (n === 1 ? 'Falta 1 episódio.' : `Faltam ${n} episódios.`) : 'Estão em dia.'}</p><div id="eps">${epsHtml(s, d)}</div>${seenNext(s, d)}${!s.prog || n ? `<button class="btn" data-a="caught" data-id="${d.id}">${icon('check')}Já vimos tudo o que saiu</button>` : ''}`;
}
// O próximo episódio, pronto a marcar, logo no topo da ficha (é aqui que o widget do iPhone vem dar).
function seenNext(s, d) {
  if (s?.status !== 'watching' || !s.prog) return '';
  const f = behind(s, d) && following(s.prog, d);
  return f ? `<button class="btn pri wide" data-a="plus" data-id="${d.id}">${icon('check')}Visto: ${epCode(f)}</button>` : '';
}
// #ver=nome-da-serie abre essa série. O widget do iPhone usa este endereço.
const slugOf = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function deep() {
  const m = /^#ver=([a-z0-9-]+)$/.exec(location.hash);
  if (!m || S.gate) return;
  const hit = Object.values(S.shows).filter((x) => slugOf(x.title || '') === m[1]).sort((a, b) => (b.status === 'watching') - (a.status === 'watching'))[0];
  if (!hit) return;
  history.replaceState(null, '', location.pathname + location.search);
  // Vindo do widget ou de um aviso: abre a série já no sítio de marcar o episódio.
  Promise.resolve(openShow(+hit.id)).then(() => setTimeout(() => $('#sheet #prog')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 350));
}
window.addEventListener('hashchange', deep);
// Um endereço com #gosto=tema,tema guarda o ponto de partida, sem mais perguntas.
async function proposed() {
  const m = /^#gosto=([a-z,]+)$/.exec(location.hash);
  if (!m || S.gate) return;
  history.replaceState(null, '', location.pathname + location.search);
  const p = Object.fromEntries(m[1].split(',').filter((k) => THEMES[k]).map((k) => [k, 0.5]));
  if (!Object.keys(p).length) return;
  try { await store.setMeta({ prior: p }); } catch { toast('Não ficou guardado. Tentem outra vez.'); return; }
  S.meta.prior = p; S.ranked = null; S.sug = null; S.deck = null; S.seen.clear();
  if (S.tab === 'sug') loadSug(true); if (S.tab === 'deck') loadDeck();
  toast('Ponto de partida guardado. Daqui para a frente aprende convosco');
}
window.addEventListener('hashchange', proposed);
function match(s) {
  openId = null; S.cur = null; clearTimeout(kT);
  sheet.innerHTML = `<button class="ib close" data-a="close" aria-label="Fechar">${icon('x')}</button><div class="kd won mt"><h1>É um match!</h1><p>Querem os dois ver esta.</p>
  <div class="kp">${CAT}${poster(s, 'w500', 1)}</div><p class="dt"><b>${esc(s.title)}</b></p><div class="acts"><button class="btn pri" data-a="mok" data-id="${s.id}">${icon('check')}Combinado</button><button class="btn" data-a="kgo" data-id="${s.id}">${icon('play')}Começar já</button></div><p class="dim">Fica em "Para ver". Só passa para "A ver" quando começarem.</p></div>`;
  if (!sheet.open) sheet.showModal();
}
// Quem pediu primeiro sabe do match ao abrir Hoje, uma só vez.
function tellMatch() {
  if (!me() || S.gate || S.tab !== 'hoje' || sheet.open) return;
  const s = Object.values(S.shows).find((x) => isMatch(x) && x.metBy?.length && !x.metBy.includes(me()));
  if (!s) return;
  Promise.resolve(store.put({ ...s, metBy: [...s.metBy, me()] })).catch(() => {});
  match(s);
}
const asked = (id, who) => (!me() ? `${known(id).title}: só ${art(who)} viu` : who === me() ? `${known(id).title}: só tu viste. Dá o teu voto em "Já viram?"` : `${known(id).title}: perguntamos à sessão d${art(who)}`);
const whoBtns = () => `<div class="acts">${US.map(([n]) => `<button class="btn" data-a="iam" data-v="${n}" aria-pressed="${me() === n}">${n}</button>`).join('')}</div>`;
// Logo a seguir a criar a casa: o convite para a outra pessoa.
function welcome() {
  const o = other();
  sheet.innerHTML = `<button class="ib close" data-a="close" aria-label="Fechar">${icon('x')}</button><div class="sb top"><h1>Bem-vind${me() && S.casa.pessoas.find((p) => p.n === me())?.g === 'a' ? 'a' : 'o'}!</h1><p>Esta é a vossa lista de séries, só vossa. Falta ${o ? esc(`${o.g} ${o.n}`) : 'a outra pessoa'}: manda-lhe esta ligação por WhatsApp. Entra com a conta Google e fica com a mesma lista.</p><button class="btn pri wide" data-a="invite">${icon('ext')}Enviar a ligação${o ? ' ' + (o.g === 'a' ? 'à' : 'ao') + ' ' + esc(o.n) : ''}</button><button class="lnk" data-a="close">Mais tarde, fica nas Definições</button></div>`;
  if (!sheet.open) sheet.showModal();
}
// Só aparece se o nome da conta Google não disser quem é.
function askMe() {
  if (!S.user || me() || sheet.open) return;
  sheet.innerHTML = `<div class="sb top"><h1>Quem está aí?</h1><p>Assim cada um responde pelo que viu sozinho. Só perguntamos uma vez.</p>${whoBtns()}</div>`;
  sheet.showModal();
}
async function openSettings() {
  openId = null; delete sheet.dataset.d;
  const m = DEMO ? S.meta : await store.getMeta().catch(() => S.meta);
  S.meta = { ...S.meta, ...m };
  const cloud = store.kind === 'cloud', fold = (t, sub, body) => `<details class="fold"><summary><span><b>${t}</b><span class="dim">${sub}</span></span>${icon('next')}</summary><div class="fb">${body}</div></details>`;
  sheet.innerHTML = `<button class="ib close" data-a="close" aria-label="Fechar">${icon('x')}</button><div class="sb top set"><h1>Definições</h1>
  <h2 class="lb">Visual</h2><div class="looks" role="group" aria-label="Visual">${Object.entries(LOOKS).map(([k, [t, c]]) => `<button data-a="look" data-v="${k}" aria-pressed="${look() === k}"><i style="background:${c}"></i>${t}</button>`).join('')}</div>
  <div class="folds">
  ${fold('Nota mínima nas sugestões', minOf('tv') || minOf('movie') ? [minOf('tv') && `Séries ${dec(minOf('tv'))}+`, minOf('movie') && `Filmes ${dec(minOf('movie'))}+`].filter(Boolean).join(', ') : 'Sem mínimo', `<p>Só sugerimos títulos com esta nota no IMDb ou mais. As estreias que ainda não têm nota continuam a aparecer.</p><div class="two">${[['tv', 'Séries'], ['movie', 'Filmes']].map(([k, t]) => `<label class="sel">${t}<select data-c="minr" data-v="${k}">${[0, 6, 6.5, 7, 7.5, 8].map((x) => `<option value="${x}" ${minOf(k) === x ? 'selected' : ''}>${x ? dec(x) + ' ou mais' : 'Sem mínimo'}</option>`).join('')}</select></label>`).join('')}</div><label class="chk"><input type="checkbox" data-c="minreal" ${S.meta?.min?.real ? '' : 'checked'}> Reality shows sem mínimo <span class="dim">(costumam ter notas mais baixas no IMDb)</span></label><p class="dim">Vale para os dois.</p>`)}
  ${fold('Conta', cloud ? esc(S.user?.email || '') : 'Só neste aparelho', cloud ? `<p>A lista é partilhada entre os dois. Nesta sessão está:</p>${whoBtns()}` + '<button class="btn" data-a="logout">Terminar sessão</button>' : '<p>A lista está só neste aparelho, sem partilha.</p>')}
  ${cloud && !DEMO ? fold('Avisos de episódios', 'No telemóvel, quando sai um episódio', '<div id="avisos"><p class="dim">A ver o estado</p></div>') : ''}
  ${S.casaId ? fold('A nossa casa', US.map(([n]) => n).join(' e '), `<p>${joined() ? 'Estão os dois ligados à mesma lista.' : `${esc(other()?.n || 'A outra pessoa')} ainda não entrou. Manda-lhe o convite.`}</p><button class="btn pri wide" data-a="invite">${icon('ext')}Enviar convite</button><p class="dim">O convite serve para entrar nesta casa. Não o partilhem com mais ninguém.</p><p class="dim">${esc(S.casa?.por || 'Quem gere a app')} vê se estão a usar a app (quantos títulos têm e quando entraram), mas não vê o que está na vossa lista.</p>`) : ''}
  ${S.admin && !S.casaId ? fold('Convidar amigos', invs().length ? `${invs().length} ${invs().length === 1 ? 'convite' : 'convites'}` : 'Uma lista por casal', `<p>Escreve os nomes do casal. A app cria a lista deles e dá-te uma ligação para mandares.</p><form id="convite" class="casa">${person(1, '', 'Nome')}${person(2, '', 'E')}<p class="err" id="ierr" role="alert"></p><button class="btn pri wide">Criar convite</button></form>${invs().length ? `<h3 class="lb">As casas</h3><p class="hint">Vês se entraram e se usam a app. O que veem fica só com eles.</p><div id="casas">${invs().map((c) => `<div class="inv"><span><b>${esc(c.nomes.join(' e '))}</b><span class="dim">A ver o estado</span></span></div>`).join('')}</div>` : ''}`) : ''}
  ${fold('Sobre', `Versão de ${vText(VERSION)}`, `<p id="ver" class="dim">A ver se há uma mais recente</p><p>As sugestões aprendem com o que marcam, abrem, veem e passam à frente, os dois.${accuracy()}</p><p class="dim">Este produto usa a API do TMDB, mas não é aprovado nem certificado pelo TMDB. Onde ver: JustWatch. Dias e horas: <a href="https://www.tvmaze.com" target="_blank" rel="noopener">TVmaze</a> (CC BY-SA). Notas do IMDb e do Rotten Tomatoes: OMDb.</p>${DEMO || (S.casaId && !S.admin) ? '' : `<details class="keys"><summary>Trocar as chaves do catálogo</summary>${keyForm(m)}</details>`}`)}
  </div></div>`;
  if (!sheet.open) sheet.showModal();
  const n = await newer(), el = $('#ver');
  if (el) el.innerHTML = n === null ? 'Não foi possível ver se há uma mais recente.' : n ? `Há uma mais recente, de ${vText(n)}. <button class="lnk" data-a="reload">${icon('refresh')}Atualizar</button>` : 'É a mais recente.';
}
async function newer() {
  if (DEMO) return '';
  try { const j = await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json(); return j.version !== VERSION ? j.version : ''; } catch { return null; }
}
async function checkNew() { const n = await newer(); if (n) { document.body.classList.add('old'); $('#upd').hidden = false; } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNew(); });

/* ---------- ações ---------- */
function leave(sel, fn) {
  const el = $(sel);
  if (!el || matchMedia('(prefers-reduced-motion:reduce)').matches) return fn();
  el.classList.add('out'); setTimeout(fn, 190);
}
const A = {
  mode(b) { if (!setMode(b.dataset.v)) return; render(true); if (S.tab === 'sug' && !S.sug) loadSug(); if (S.tab === 'deck' && !S.deck) loadDeck(); },
  tab(b) {
    // "Já viram?" abre o lado de onde vêm as perguntas pendentes (o número no separador), se o lado atual não tiver nenhuma.
    if (!b.dataset.m && b.dataset.v === 'deck') { const q = [...pending(), ...echoes()]; if (q.length && !q.some(ofMode)) setMode(isM(q[0].id) ? 'movie' : 'tv'); }
    if (b.dataset.m) setMode(b.dataset.m); S.tab = b.dataset.v; S.step = 'base'; render(); if (S.tab === 'sug' && !S.sug) loadSug(); if (S.tab === 'deck' && !S.deck) loadDeck(); if (S.tab === 'hoje') { loadInfo(); tellMatch(); } },
  filter(b) { const { g, v } = b.dataset; S.f = { ...S.f, [g]: S.f[g] === v ? undefined : v }; S.seen.clear(); loadSug(true); },
  resetf() { S.f = {}; S.seen.clear(); loadSug(true); },
  more() { (S.sug || []).forEach((x) => { if (!S.meta.sig?.[x.id]?.o && !S.meta.sig?.[x.id]?.t) note(x, 'i'); }); loadSug(); }, resug() { loadSug(true); }, redeck() { loadDeck(); },
  list(b) { S.list = b.dataset.v; render(true); },
  solo(b) { const id = +b.dataset.id; S.asking = null; save(id, { status: 'seen', rating: null, who: b.dataset.v }, asked(id, b.dataset.v)); },
  dsolo(b) { const id = +b.dataset.id; const own = !me() || b.dataset.v === me(); S.hold = own ? id : null; S.step = 'base'; save(id, { status: 'seen', rating: null, who: b.dataset.v }, own ? '' : asked(id, b.dataset.v)); },
  who(b) {
    const id = +b.dataset.id, v = b.dataset.v || null, s = S.shows[id];
    if ((s.who || null) === v) return;
    if (s.status === 'watching') { save(id, { who: v }, v ? `${s.title}: só ${art(v)} está a ver${me() && v !== me() ? '. Sai do teu Hoje' : ''}` : `${s.title}: os dois estão a ver`); return; }
    // O voto é de quem viu: se muda de pessoa, volta a perguntar a quem de direito.
    const keep = !me() || v === me();
    save(id, { who: v, ...(keep ? {} : { rating: null, ask: null }) }, v && !keep ? asked(id, v) : '');
  },
  iam(b) { S.iam = b.dataset.v; try { localStorage.setItem(meKey(), S.iam); } catch { /* só nesta visita */ } claimMe(); sheet.close(); render(true); toast(`Olá, ${S.iam}`); if (S.joinedNow) { S.joinedNow = false; if (!joined()) setTimeout(welcome, 600); } },
  invite() { shareInvite(); },
  sendinv(b) { sendInv(invs()[+b.dataset.v]); },
  // Um sinal imediato no botão antes de a lista mudar; no Android também uma vibração curta.
  plus(b) {
    const id = +b.dataset.id, s = S.shows[id], f = following(s.prog, S.info[id]);
    if (b.classList.contains('vb') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      b.classList.add('ok'); b.disabled = true; navigator.vibrate?.(12);
      setTimeout(() => save(id, { prog: f }, `${s.title}: ${epCode(f)} visto`), 380);
    } else save(id, { prog: f }, `${s.title}: ${epCode(f)} visto`);
  },
  // Maratona: escolher até onde viram, sem marcar um a um.
  many(b) {
    const id = +b.dataset.id, s = S.shows[id], d = S.info[id], l = [];
    for (let e = following(s.prog, d); l.length < 60 && idx(d, e.s, e.n) <= idx(d, d.last.s, d.last.n); e = following(e, d)) l.push(e);
    openId = null; delete sheet.dataset.d;
    // Com o título e a sinopse de cada um, para saberem qual foi o último sem adivinhar.
    const rows = () => l.map((e) => { const x = epOf(id, e); return `<button class="eprow" data-a="upto" data-id="${id}" data-s="${e.s}" data-n="${e.n}"><b>${epCode(e)}${epName(x)}</b>${x?.ov ? `<span${x.en ? ' lang="en"' : ''}>${esc(x.ov)}</span>` : ''}</button>`; }).join('');
    sheet.innerHTML = `<button class="ib close" data-a="close" aria-label="Fechar">${icon('x')}</button><div class="sb top"><h1>Até onde viram?</h1><p class="dim">${esc(s.title)}. Toquem no último episódio que viram.</p><div class="eplist">${rows()}</div></div>`;
    if (!sheet.open) sheet.showModal();
    loadEps(id, l.map((e) => e.s), () => { const b = $('#sheet .eplist'); if (b) b.innerHTML = rows(); });
  },
  upto(b) { const id = +b.dataset.id, p = { s: +b.dataset.s, n: +b.dataset.n }; sheet.close(); save(id, { prog: p }, `${S.shows[id].title}: vistos até ao ${epCode(p)}`); },
  caught(b) { const l = S.cur.last; if (l) save(+b.dataset.id, { prog: { s: l.s, n: l.n } }); },
  nope(b) { const id = +b.dataset.id; save(id, { status: 'no', rating: null }, `${S.cur.title} ${TXT.no}`); },
  mute(b) { const id = +b.dataset.id; save(id, { mute: +b.dataset.v }, `${S.shows[id].title}: não avisamos mais desta temporada`); },
  resume(b) { const id = +b.dataset.id; save(id, { status: 'watching', rating: S.shows[id].rating }, `${S.shows[id].title} voltou a "A ver"`); },
  step(b) { S.step = b.dataset.v; render(true); },
  ask(b) { S.asking = +b.dataset.id; render(true); },
  mark(b) { const id = +b.dataset.id; save(id, { status: b.dataset.v, rating: null }, `${known(id).title} ${txt(id, b.dataset.v)}`); },
  sugrate(b) { const id = +b.dataset.id; S.asking = null; save(id, { status: 'seen', rating: +b.dataset.v }, `${known(id).title}: ${REACT[b.dataset.v][1].toLowerCase()}`); },
  rate(b) { leave('.bigp', () => A.rateNow(+b.dataset.id, +b.dataset.v)); },
  dmark(b) { leave('.bigp', () => A.markNow(+b.dataset.id, b.dataset.v)); },
  forgot(b) { leave('.bigp', () => { const id = +b.dataset.id; S.step = 'base'; save(id, { status: 'unsure', rating: null, at: Date.now() }, `${known(id).title}: perguntamos daqui a uma semana`); if (S.again) S.deckSkip.add(id); render(true); }); },
  again() { S.again = true; unsure().forEach((s) => S.deckSkip.delete(s.id)); render(); },
  rateNow(id, r) { const t = known(id).title; { S.step = 'base'; save(id, { status: 'seen', rating: r }, S.shows[id]?.who && S.shows[id].who === me() ? `${t}: voto guardado` : `${t}: ${said(S.shows[id], r).replace(/^(Ador|Vimos|Não)/, (x) => x.toLowerCase())}`); setTimeout(() => { if (!pending().length && !S.deckFresh) { S.deckFresh = true; loadDeck(); } }, 300); } },
  markNow(id, v) { S.step = 'base'; save(id, { status: v, rating: null }, `${known(id).title} ${txt(id, v)}`); },
  skip(b) { S.hold = null; S.deckSkip.add(+b.dataset.id); render(true); },
  open(b) { openShow(+b.dataset.id); },
  echo(b) { leave('.bigp', () => A.echoNow(+b.dataset.id, !!b.dataset.v)); },
  echoNow(id, yes) {
    const s = S.shows[id], n = me();
    if (!s || !n) return;
    if (!yes) return save(id, { wants: wantsOf(s), pass: [...(s.pass || []), n] }, `${s.title}: fica só pedida por ${wantsOf(s)[0]}`);
    const wants = [...new Set([...wantsOf(s), n])], hit = wants.length >= US.length;
    save(id, { wants, pass: (s.pass || []).filter((x) => x !== n), ...(hit ? { metBy: [n] } : {}) }, hit ? '' : `${s.title}: pedida por ${n}`);
    if (hit) match({ ...s, wants });
  },
  seenit(b) { const id = +b.dataset.id; S.hold = id; S.step = 'base'; save(id, { status: 'seen', rating: null }); },
  status(b) { const id = +b.dataset.id; if (b.dataset.v === 'want' && S.shows[id]?.status === 'want') { if (me() && !wantsOf(S.shows[id]).includes(me())) A.echoNow(id, true); return; } save(id, { status: b.dataset.v }, `${S.cur.title} ${txt(id, b.dataset.v)}`); },
  srate(b) { const id = +b.dataset.id, r = +b.dataset.v; save(id, { rating: S.shows[id]?.rating === r ? null : r }); },
  remove(b) { const id = +b.dataset.id, old = S.shows[id]; Promise.resolve(store.del(id)).catch(() => {}); S.ranked = null; toast(`${old.title} saiu da lista`, () => store.put(old)); },
  undo() { undo?.(); undo = null; $('#toast').classList.remove('on'); },
  look(b) { look(b.dataset.v); document.querySelectorAll('.looks button').forEach((x) => x.setAttribute('aria-pressed', x === b)); },
  kiara() { kiara(); }, kagain(b) { kiara(+b.dataset.id); },
  // Um match fica na lista para ver: só passa a "A ver" quando começarem mesmo.
  mok(b) { const id = +b.dataset.id; sheet.close(); toast(`${known(id).title} fica em "Para ver"`); },
  kgo(b) { const id = +b.dataset.id, t = known(id).title; sheet.close(); if (isM(id)) save(id, { status: 'seen', rating: null }, `Bom filme! Depois digam o que acharam de ${t}`); else save(id, { status: 'watching' }, `${t} está em "A ver". Bom serão!`); },
  close() { sheet.close(); }, settings() { openSettings().then(() => { fillCasas(); fillAvisos(); }); },
  async avisoOn(b) {
    b.disabled = true; b.textContent = 'A ligar';
    try {
      const sub = await push.enable(S.pushKey);
      await session.saveAviso({ sub: JSON.parse(JSON.stringify(sub)), casa: S.casaId || null, nome: me() || null, at: Date.now() });
      toast('Avisos ligados neste telemóvel');
    } catch (e) { toast(e.code === 'denied' ? 'Sem autorização para avisos. Podes ligá-la nos ajustes do telemóvel.' : 'Não foi possível ligar os avisos. Tenta outra vez.'); }
    fillAvisos();
  },
  async avisoOff(b) { b.disabled = true; await push.disable().catch(() => {}); await session.dropAviso().catch(() => {}); toast('Avisos desligados'); fillAvisos(); },
  async dropcasa(b) {
    const c = invs()[+b.dataset.v];
    if (!confirm(`Tirar o acesso a ${c.nomes.join(' e ')}? A lista deles deixa de abrir e não dá para recuperar.`)) return;
    try { await session.dropCasa(c.casa).catch((e) => { if (e.code !== 'not-found') throw e; }); await A.forget(b, true); toast(`${c.nomes.join(' e ')} já não têm acesso`); } catch { toast('Não foi possível tirar o acesso. Tenta outra vez.'); }
  },
  async forget(b, quiet) {
    const c = invs()[+b.dataset.v], list = (S.acesso?.convites || []).filter((x) => x.casa !== c.casa);
    await session.setAcesso({ convites: list }); S.acesso = { ...S.acesso, convites: list };
    if (!quiet) toast(`${c.nomes.join(' e ')} saíram da lista`);
    await openSettings(); sheet.querySelectorAll('details').forEach((x) => { if (x.querySelector('#casas')) x.open = true; }); fillCasas();
  }, async keys() { await openSettings(); sheet.querySelectorAll('details').forEach((x) => { if (x.matches('.keys') || x.querySelector('.keys')) x.open = true; }); }, reload() { location.reload(); },
  async login() { try { S.msg = ''; await session.login(); } catch (e) { S.msg = e.code === 'auth/popup-blocked' ? 'O telemóvel bloqueou a janela do Google. Permitam janelas e tentem outra vez.' : e.code === 'auth/unauthorized-domain' ? 'Falta autorizar este endereço no Firebase, em Authentication, Settings, Authorized domains.' : 'A entrada não terminou. Tentem outra vez.'; render(); } },
  async logout() { if (sheet.open) sheet.close(); await session.logout(); },
};
// Toque: o botão encolhe, salta e larga um efeito da cor dele. A ação corre logo a seguir.
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const PUSH = '.mark,.btn,.chip,.ask,.kask,.seg button,.looks button,nav button,.ib,.tick';
const spring = 'cubic-bezier(.16,1,.3,1)';
document.addEventListener('pointerdown', (e) => { const b = e.target.closest(PUSH); if (b && !b.disabled) b.classList.add('press'); });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => document.querySelectorAll('.press').forEach((b) => b.classList.remove('press')));
function pop(b) {
  if (calm()) return;
  b.animate([{ transform: 'scale(.92)' }, { transform: 'scale(1.07)', offset: 0.45 }, { transform: 'scale(1)' }], { duration: 300, easing: spring });
  if (navigator.vibrate) navigator.vibrate(12);
  if (!b.matches('.btn')) return;
  const r = b.getBoundingClientRect(), ic = b.querySelector('.i'), k = ic ? ic.getBoundingClientRect() : r;
  const fx = document.createElement('div'), love = b.matches('.love');
  fx.className = 'fx'; fx.setAttribute('aria-hidden', 'true'); fx.style.color = getComputedStyle(ic && b.matches('.re') ? ic : b.matches('.pri') ? b : b).getPropertyValue(ic && b.matches('.re') ? 'color' : 'background-color');
  (sheet.open ? sheet : document.body).append(fx);
  const ring = document.createElement('i');
  Object.assign(ring.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: getComputedStyle(b).borderRadius });
  fx.append(ring);
  ring.animate([{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.12,1.42)', opacity: 0 }], { duration: 420, easing: spring, fill: 'forwards' });
  if (love) for (let n = 0; n < 7; n++) {
    const h = document.createElement('b'); h.innerHTML = icon('heart');
    Object.assign(h.style, { left: k.left + 'px', top: k.top + 'px' }); fx.append(h);
    const x = (n - 3) * 24, y = -60 - ((n * 37) % 55);
    h.animate([{ transform: 'translate(0,0) scale(.5)', opacity: 1 }, { transform: `translate(${x}px,${y}px) scale(${1 + (n % 3) * 0.25}) rotate(${(n - 3) * 9}deg)`, opacity: 1, offset: 0.6 }, { transform: `translate(${x * 1.15}px,${y - 22}px) scale(.8)`, opacity: 0 }], { duration: 760, easing: spring, fill: 'forwards' });
  }
  setTimeout(() => fx.remove(), 800);
}
let drag = null, dragged = false;
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.bigp'), c = b && deckNow(), ch = c && choices(c);
  dragged = false;
  if (ch && e.button === 0 && e.isPrimary) drag = { b, ch, x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, dx: 0 };
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  if (!drag.on) {
    if (Math.abs(e.clientY - drag.y) > 12 && Math.abs(dx) < 12) { drag = null; return; }
    if (Math.abs(dx) < 8) return;
    drag.on = dragged = true; drag.b.classList.add('drag');
    try { drag.b.setPointerCapture(e.pointerId); } catch { /* segue sem captura */ }
  }
  drag.dx = dx;
  drag.b.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
  const k = Math.min(1, Math.abs(dx) / 80);
  drag.b.querySelector('.yes').style.opacity = dx > 0 ? k : 0;
  drag.b.querySelector('.no').style.opacity = dx < 0 ? k : 0;
});
function drop(e, cancel) {
  const d = drag; drag = null;
  if (!d?.on) return;
  const fast = Math.abs(d.dx) / Math.max(1, e.timeStamp - d.t) > 0.55 && Math.abs(d.dx) > 36;
  if (!cancel && (Math.abs(d.dx) > 88 || fast)) swipe(d.b, d.dx > 0 ? d.ch.r : d.ch.l, Math.sign(d.dx), d.dx); else home(d.b, d.dx);
}
document.addEventListener('pointerup', (e) => drop(e));
document.addEventListener('pointercancel', (e) => drop(e, true));
function home(b, dx) {
  b.classList.remove('drag'); b.style.transform = ''; b.querySelectorAll('.stp').forEach((x) => { x.style.opacity = ''; });
  if (!calm()) b.animate([{ transform: `translateX(${dx}px) rotate(${dx / 22}deg)` }, { transform: 'none' }], { duration: 260, easing: spring });
}
let flying = false;
function swipe(b, ch, dir, dx = 0) {
  if (flying) return;
  if (navigator.vibrate && !calm()) navigator.vibrate(12);
  if (ch.stay || calm()) { home(b, dx); ch.fn(); return; }
  flying = true;
  const o = b.querySelector(dir > 0 ? '.yes' : '.no'); if (o) o.style.opacity = 1;
  b.animate([{ transform: `translateX(${dx}px) rotate(${dx / 22}deg)`, opacity: 1 }, { transform: `translateX(${dir * innerWidth * 0.95}px) rotate(${dir * 20}deg)`, opacity: 0.2 }], { duration: 230, easing: 'ease-in', fill: 'forwards' });
  setTimeout(() => { flying = false; ch.fn(); }, 225);
}
document.addEventListener('keydown', (e) => {
  if (S.tab !== 'deck' || S.gate || sheet.open || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const c = deckNow(), ch = c && choices(c), b = $('.bigp');
  if (ch && b) swipe(b, e.key === 'ArrowRight' ? ch.r : ch.l, e.key === 'ArrowRight' ? 1 : -1);
});
document.addEventListener('dragstart', (e) => { if (e.target.closest('.bigp')) e.preventDefault(); });
let acting = false;
document.addEventListener('click', (e) => {
  const tr = e.target.closest('a[data-tr]');
  if (tr) { const id = +tr.dataset.tr; note(S.full[id] || S.sug?.find((x) => x.id === id) || S.cur, 't'); }
  const b = e.target.closest('[data-a]');
  if (!b) { if (e.target === sheet) sheet.close(); return; }
  if (dragged && b.matches('.bigp')) { dragged = false; return; }
  const go = () => A[b.dataset.a]?.(b);
  // A janela do Google tem de abrir no próprio toque, senão o browser bloqueia-a.
  if (!b.matches('.btn,.chip') || b.dataset.a === 'login' || calm()) { if (b.matches(PUSH)) pop(b); go(); return; }
  if (acting) return;
  acting = true; pop(b); setTimeout(() => { acting = false; go(); }, 130);
});
sheet.addEventListener('close', () => { openId = null; S.cur = null; document.body.append($('#toast')); });
document.addEventListener('change', (e) => {
  const c = e.target.dataset?.c, id = +e.target.dataset?.id, v = +e.target.value;
  if (c === 'upto') save(id, v < 0 ? { part: true, upTo: S.cur.last?.s || S.cur.seasons } : { part: false, upTo: v });
  if (c === 'ps' && v) { const l = S.cur.last; save(id, { prog: { s: v, n: l && v === l.s ? 0 : S.cur.counts[v] || 0 } }); }
  if (c === 'pn') save(id, { prog: { s: S.shows[id].prog.s, n: v } });
  if (c === 'minr' || c === 'minreal') {
    const cur = { tv: 0, movie: 0, real: false, ...(S.meta.min || {}) };
    if (c === 'minr') cur[e.target.dataset.v] = v; else cur.real = !e.target.checked;
    S.meta.min = cur;
    Promise.resolve(store.setMeta({ min: cur })).catch(() => toast('Não ficou guardado. Tentem outra vez.'));
    // As sugestões dos dois lados voltam a ser escolhidas com a nota nova.
    S.keep = {}; S.sug = null; S.dry = false; busy++;
    if (S.tab === 'sug') loadSug();
    const t = sheet.querySelector('.fold[open] summary .dim');
    if (t && c === 'minr') t.textContent = [cur.tv && `Séries ${dec(cur.tv)}+`, cur.movie && `Filmes ${dec(cur.movie)}+`].filter(Boolean).join(', ') || 'Sem mínimo';
    toast(c === 'minr' ? (v ? `${e.target.dataset.v === 'movie' ? 'Filmes' : 'Séries'}: só IMDb ${dec(v)} ou mais` : 'Sem nota mínima') : (cur.real ? 'Reality shows também com mínimo' : 'Reality shows sem mínimo'));
  }
});
let typeT;
document.addEventListener('input', (e) => {
  if (e.target.id !== 'q') return;
  S.q = e.target.value; S.find = null; clearTimeout(typeT);
  const draw = () => { if ($('#found')) { $('#found').innerHTML = vFound(); $('#mine').hidden = S.q.trim().length > 1; } };
  draw();
  if (S.q.trim().length < 2) return;
  typeT = setTimeout(async () => { const me = ++findBusy; let r; try { r = await api.search(S.q.trim()); } catch (x) { r = x; } if (me === findBusy) { S.find = r; draw(); } }, 300);
});
document.addEventListener('submit', async (e) => {
  if (e.target.id === 'convite') {
    e.preventDefault();
    const f = new FormData(e.target), b = e.target.querySelector('button'), err = $('#ierr');
    const p = [1, 2].map((k) => ({ n: f.get('n' + k).trim().replace(/\s+/g, ' '), g: f.get('g' + k), uid: null }));
    if (plain(p[0].n) === plain(p[1].n)) { err.textContent = 'Os dois nomes têm de ser diferentes.'; return; }
    b.disabled = true; b.textContent = 'A criar'; err.textContent = '';
    try {
      const c = await session.inviteCasa(p, { por: me() || (S.user?.displayName || '').split(' ')[0] || null });
      const list = [...(S.acesso?.convites || []), { ...c, nomes: p.map((x) => x.n), g2: p[1].g, at: Date.now() }];
      await session.setAcesso({ convites: list }); S.acesso = { ...S.acesso, convites: list };
      sheet.close(); toast(`Convite para ${p[0].n} e ${p[1].n} criado`); sendInv(list[list.length - 1]);
    } catch { err.textContent = 'Não foi possível criar. Vê a ligação e tenta outra vez.'; b.disabled = false; b.textContent = 'Criar convite'; }
    return;
  }
  if (e.target.id !== 'keys') return;
  e.preventDefault();
  const f = new FormData(e.target), tmdb = f.get('tmdb').trim(), omdb = f.get('omdb').trim(), b = e.target.querySelector('button'), err = $('#kerr');
  b.disabled = true; b.textContent = 'A confirmar'; err.textContent = '';
  try {
    await api.testTmdb(tmdb); if (omdb) await api.testOmdb(omdb);
    if (S.casaId) await session.setChaves({ tmdb, omdb }); else await store.setMeta({ tmdb, omdb });
    api.setKeys({ tmdb, omdb });
    if (S.gate) return start();
    sheet.close(); S.info = {}; S.last = {}; S.sug = null; S.sugErr = null; S.deck = null; render(); loadInfo(); if (S.tab === 'sug') loadSug(true); if (S.tab === 'deck') loadDeck(); toast('Chaves guardadas');
  } catch (x) {
    err.textContent = x instanceof api.KeyError ? (x.message === 'omdb' ? 'O OMDb não aceitou a chave. Confirmem o email de ativação que eles enviam.' : 'O TMDB não aceitou a chave. Copiem-na outra vez, sem espaços.') : 'Não foi possível confirmar. Vejam a ligação e tentem outra vez.';
    b.disabled = false; b.textContent = 'Guardar chaves';
  }
});

/* ---------- arranque ---------- */
// As séries guardadas antes da mudança para inglês recebem o título e o cartaz novos, sem tocar nas avaliações.
let fixing = false;
async function toEnglish() {
  const old = Object.values(S.shows).filter((s) => s.lang !== 'en');
  if (fixing || !old.length) return;
  fixing = true;
  const got = await Promise.allSettled(old.map((s) => api.details(s.id)));
  got.forEach((g) => { const s = g.value && S.shows[g.value.id]; if (s) Promise.resolve(store.put({ ...s, title: g.value.title, poster: g.value.poster, lang: 'en' })).catch(() => {}); });
}
async function seed(have) {
  let n = 0, miss = [];
  for (const [title, year, status] of SEEDS) {
    S.msg = `A juntar as vossas séries, ${++n} de ${SEEDS.length}`; render();
    const r = (await api.searchTv(title, year)).concat(await api.searchTv(title).catch(() => []));
    const norm = (t) => (t || '').toLowerCase().replace(/[^a-z0-9]/g, ''), eq = r.filter((x) => [x.title, x.orig].some((t) => norm(t) === norm(title)));
    // Só aceita nome igual e ano próximo: mais vale faltar uma do que entrar a errada.
    const s = eq.find((x) => x.year === year) || eq.find((x) => x.year && Math.abs(x.year - year) <= 1);
    if (!s) { miss.push(title); continue; }
    if (!have[s.id]) await store.put({ id: s.id, title: s.title, year: s.year, poster: s.poster, genres: s.genres, status, rating: null, lang: 'en', at: Date.now() + n });
  }
  await store.setMeta({ seeded: true });
  return miss;
}
// A casa desta conta: entra pelo convite, passa a lista antiga para uma casa, ou pede para criar uma.
async function enterCasa() {
  // A lista do João e da Miriam fica onde sempre esteve. Só os amigos têm "casa".
  const old = await session.legacyMeta().catch(() => null);
  if (old?.seeded) {
    if (/^#entrar=/.test(location.hash)) { history.replaceState(null, '', location.pathname + location.search); S.note = 'Essa ligação é para os teus amigos. Manda-lha, eles abrem no telemóvel deles.'; }
    const a = await session.acesso(); S.admin = !!a; S.acesso = a || {};
    if (S.admin && old.tmdb) session.chaves().then((k) => { if (!k?.tmdb) return session.setChaves({ tmdb: old.tmdb, omdb: old.omdb || '' }); }).catch(() => {});
    return true;
  }
  let conta = await session.conta();
  const inv = /^#entrar=([a-z0-9]+)\.([a-z0-9]+)$/.exec(location.hash);
  if (inv) {
    history.replaceState(null, '', location.pathname + location.search);
    if (conta?.casa !== inv[1]) {
      try { await session.joinCasa(inv[1], inv[2]); conta = { casa: inv[1] }; S.joinedNow = true; } catch { S.gate = 'convite'; render(); return false; }
    }
  }
  if (!conta?.casa) { S.gate = 'sem-casa'; render(); return false; }
  // Uma casa apagada já não se deixa ler: fica como quem ainda não tem convite.
  S.casa = await session.casa(conta.casa).catch((e) => { if (e.code === 'permission-denied') return null; throw e; });
  if (!S.casa) { S.gate = 'sem-casa'; render(); return false; }
  S.casaId = conta.casa; US.splice(0, US.length, ...S.casa.pessoas.map((p) => [p.n, p.g]));
  session.use(S.casaId); claimMe();
  if (!S.casa.stats || Date.now() - S.casa.stats.at > 6 * 36e5) setTimeout(() => touchCasa(true), 3000);
  // Quem fez o convite sai da casa logo que o casal entra: a lista passa a ser só deles.
  const { dono, membros } = S.casa;
  if (dono !== S.user.uid && membros.includes(dono)) { S.casa.membros = membros.filter((x) => x !== dono); session.saveCasa(S.casaId, { membros: S.casa.membros }).catch(() => {}); }
  return true;
}
// Nas casas dos amigos, guarda só números (quantos títulos e quando usaram a app), nunca o que veem.
let touchT;
function touchCasa(now) {
  if (!S.casaId) return;
  clearTimeout(touchT);
  touchT = setTimeout(() => {
    const n = Object.values(S.shows).filter((x) => ['want', 'watching', 'seen'].includes(x.status)).length;
    S.casa.stats = { n, at: Date.now() };
    session.saveCasa(S.casaId, { stats: S.casa.stats }).catch(() => {});
  }, now ? 0 : 4000);
}
const ago = (t) => { const d = Math.floor((Date.now() - t) / 864e5); return d < 1 ? 'hoje' : d === 1 ? 'ontem' : d < 14 ? `há ${d} dias` : d < 60 ? `há ${Math.round(d / 7)} semanas` : `há ${Math.round(d / 30)} meses`; };
// Avisos: explica o que falta (ecrã principal, permissão) ou mostra o botão certo.
async function fillAvisos() {
  const box = $('#avisos'); if (!box) return;
  const what = '<p>Avisamos quando sair um episódio novo de uma série que estão a ver. Mais nada.</p>';
  if (!push.can()) {
    box.innerHTML = what + (push.ios() && !push.standalone() ? '<p class="dim">No iPhone, os avisos só funcionam com a MJflix no ecrã principal. No Safari, toca em Share e depois em Add to Home Screen. Abre a MJflix pelo ícone novo e liga os avisos aqui.</p>' : '<p class="dim">Este browser não deixa receber avisos.</p>');
    return;
  }
  S.pushKey ||= await session.pushKey();
  if (!$('#avisos')) return;
  if (!S.pushKey) { box.innerHTML = what + `<p class="dim">${S.admin ? 'Falta ligar os avisos do lado do servidor (o passo no GitHub).' : 'Os avisos ainda não estão disponíveis.'}</p>`; return; }
  const on = await push.current().catch(() => null);
  box.innerHTML = what + (Notification.permission === 'denied' ? '<p class="dim">Os avisos estão bloqueados para a MJflix. No iPhone, abre Settings, depois Notifications, depois MJflix, e liga Allow Notifications.</p>'
    : on ? `<p class="dim">Ligados neste telemóvel.</p><button class="btn wide" data-a="avisoOff">${icon('x')}Desligar avisos</button>` : `<button class="btn pri wide" data-a="avisoOn">${icon('bell')}Ligar avisos</button>`);
}
// O painel de quem gere a app: uma linha por casal, com o estado e a atividade.
async function fillCasas() {
  const box = $('#casas'); if (!box) return;
  const l = invs(), got = await Promise.all(l.map((c) => session.casa(c.casa).then((x) => ({ ok: x }), (e) => ({ err: e.code || 'x' }))));
  if (!$('#casas')) return;
  const denied = got.some((g) => g.err === 'permission-denied');
  box.innerHTML = (denied ? '<p class="hint">Para veres o estado de cada casa, falta atualizar as regras no Firebase.</p>' : '') + l.map((c, i) => {
    const x = got[i].ok, inn = x ? x.pessoas.filter((p) => p.uid).map((p) => p.n) : [];
    const state = got[i].err ? '' : !x ? 'Sem acesso' : inn.length === x.pessoas.length ? 'Os dois entraram' : inn.length ? `Só entrou ${x.pessoas.find((p) => p.uid).g} ${esc(inn[0])}` : 'Ainda ninguém entrou';
    const use = x?.stats ? `${x.stats.n} ${x.stats.n === 1 ? 'título' : 'títulos'}, última vez ${ago(x.stats.at)}` : x && inn.length ? 'Ainda sem atividade registada' : '';
    const dot = !x ? 'off' : inn.length === x.pessoas.length ? 'on' : 'half';
    return `<div class="inv"><span><b>${esc(c.nomes.join(' e '))}</b>${state ? `<span class="dim"><i class="dot ${got[i].err ? '' : dot}" aria-hidden="true"></i>${state}${use ? `. ${use}` : ''}</span>` : ''}</span><span class="ia">${x && inn.length < x.pessoas.length || got[i].err ? `<button class="lnk" data-a="sendinv" data-v="${i}">${icon('ext')}Convite</button>` : ''}${x || got[i].err ? `<button class="lnk warn" data-a="dropcasa" data-v="${i}">Tirar acesso</button>` : `<button class="lnk" data-a="forget" data-v="${i}">Tirar da lista</button>`}</span></div>`;
  }).join('');
}
// Guarda na casa quem é esta conta, para os votos irem para a pessoa certa.
function claimMe() {
  const n = me(), uid = S.user?.uid;
  if (!S.casaId || !n || !uid || S.casa.pessoas.some((p) => p.uid === uid)) return;
  S.casa.pessoas = S.casa.pessoas.map((p) => (p.n === n && !p.uid ? { ...p, uid } : p));
  session.saveCasa(S.casaId, { pessoas: S.casa.pessoas }).catch(() => {});
}
const other = () => S.casa?.pessoas.find((p) => p.n !== me());
const joined = () => !!S.casa?.pessoas.every((p) => p.uid);
const invs = () => (S.acesso?.convites || []).slice().reverse();
async function sendInv(c) {
  const url = `${location.origin}${location.pathname}#entrar=${c.casa}.${c.codigo}`;
  await share(`Olá ${c.nomes[0]}! Fiz-vos uma lista de séries na MJflix, para ti e para ${c.g2 === 'o' ? 'o' : 'a'} ${c.nomes[1]}. Entra por aqui com a tua conta Google: ${url}`);
}
async function share(text) {
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Convite copiado. Cola-o no WhatsApp'); } catch { prompt('Copia o convite:', text); }
}
async function shareInvite() {
  const url = `${location.origin}${location.pathname}#entrar=${S.casaId}.${S.casa.codigo}`, o = other();
  const text = `${o ? o.n + ', a' : 'A'} nossa lista de séries está na MJflix. Entra por aqui com a tua conta Google: ${url}`;
  await share(text);
}
async function start() {
  S.gate = 'a-carregar'; S.msg = ''; render();
  try {
    if (store.kind === 'cloud' && !DEMO && !(await enterCasa())) return;
    let m = await store.getMeta();
    if (S.casaId) {
      const k = await session.chaves();
      if (k?.tmdb) m = { ...m, tmdb: k.tmdb, omdb: k.omdb || '' };
      else if (S.admin && m.tmdb) session.setChaves({ tmdb: m.tmdb, omdb: m.omdb || '' }).catch(() => {});
    }
    if (store.kind === 'cloud') {
      // Passa para a base de dados partilhada o que já estava marcado neste telemóvel.
      const l = localStore(), lm = await l.getMeta();
      if (!m.tmdb && lm.tmdb) { await store.setMeta({ tmdb: lm.tmdb, omdb: lm.omdb || '' }); m = { ...m, tmdb: lm.tmdb, omdb: lm.omdb }; }
      if (!m.seeded && lm.seeded) { let o = {}; l.watch((x) => { o = x; }); await Promise.all(Object.values(o).map((s) => store.put(s))); await store.setMeta({ seeded: true }); m.seeded = true; }
    }
    S.meta = m;
    if (DEMO) m.tmdb = 'demo', m.omdb = 'demo';
    if (!m.tmdb && S.casaId && !S.admin) { S.gate = 'erro'; S.msg = 'O catálogo de séries ainda não está ligado. Avisa quem te convidou.'; render(); return; }
    if (!m.tmdb) { S.gate = 'chaves'; render(); return; }
    api.setKeys({ tmdb: m.tmdb, omdb: m.omdb });
    let first = true, ready = !!m.seeded;
    const changed = (o) => {
      S.shows = o; first = false;
      if (!ready) return;
      const was = S.gate; S.gate = null;
      render(!was); if (was || S.tab === 'hoje') loadInfo(); if (was) { proposed(); deep(); askMe(); if (S.joinedNow && me()) { S.joinedNow = false; if (!joined()) welcome(); } if (S.note) { toast(S.note, null, 9000); S.note = ''; } } tellMatch();
      toEnglish();
      if (sheet.open && S.cur) { const y = sheet.scrollTop; const t = $('#toast'); document.body.append(t); drawShow(S.cur); sheet.append(t); sheet.scrollTop = y; }
      if (!first && S.tab === 'deck' && !S.deck && !S.deckErr) loadDeck();
    };
    store.watch(changed, (e) => { S.gate = e.code === 'permission-denied' ? 'sem-acesso' : 'erro'; S.msg = 'A base de dados não respondeu.'; render(); });
    if (!ready) { const miss = await seed(S.shows); ready = true; changed(S.shows); if (miss.length) toast(`Não encontrámos: ${miss.join(', ')}. Juntem em Lista.`, null, 15000); }
  } catch (e) {
    S.gate = e.code === 'permission-denied' ? 'sem-acesso' : e instanceof api.KeyError ? 'chaves' : 'erro';
    S.msg = 'Vejam a ligação à internet e tentem outra vez.'; render();
  }
}
(async () => {
  intro(); render(); checkNew();
  if (!firebaseConfig || DEMO) { store = localStore(DEMO ? 'demo:' : ''); return start(); }
  try {
    session = await cloudSession(firebaseConfig, (u) => { S.user = u; S.shows = {}; if (u) start(); else { S.gate = 'login'; render(); } });
    store = session.store;
  } catch { S.gate = 'erro'; S.msg = 'O bloco em config.js parece incompleto.'; render(); }
})();
