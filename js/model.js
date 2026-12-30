// O modelo de gosto: pesos por resposta, proximidade entre séries e géneros, qualidade e novidade.
import * as api from './api.js';
import { traitsOf, rarity, likeness, traitReason } from './traits.js';
import { US } from './seeds.js';
import { THEMES } from './themes.js';
import { feats, chance, themesOf } from './learn.js';

export const G = { 10759: 'ação', 16: 'animação', 35: 'comédia', 80: 'crime', 99: 'documentário', 18: 'drama', 10751: 'família', 10762: 'infantil', 9648: 'mistério', 10763: 'notícias', 10764: 'reality', 10765: 'ficção científica ou fantasia', 10766: 'novela', 10767: 'conversa', 10768: 'guerra e política', 37: 'western',
  28: 'ação', 12: 'aventura', 14: 'fantasia', 27: 'terror', 36: 'história', 10402: 'música', 10749: 'romance', 878: 'ficção científica', 53: 'suspense', 10752: 'guerra', 10770: 'telefilme' };
const SKIP = [10762, 10763, 10766, 10767, 10770];
// Géneros das séries e o que lhes corresponde nos filmes, para o gosto de umas guiar a procura dos outros.
const TV2MOV = { 10759: [28, 12], 10765: [878, 14], 10768: [10752], 9648: [9648, 53] };
const asMov = (g) => TV2MOV[g] || (g === 10764 ? [] : [g]);
export const isReality = (s) => (s.genres || []).includes(10764);
export const MOODS = {
  leve: { label: 'Leve', any: [35, 10751], not: [80, 10768, 9648], mov: [35, 10751, 16, 10749], movNot: [80, 27, 53, 10752] },
  tenso: { label: 'Tenso', any: [80, 9648, 10759], not: [35], mov: [80, 9648, 53, 27, 28], movNot: [35, 10751] },
  pensar: { label: 'Para pensar', any: [18, 10765, 99], not: [35, 10764], mov: [18, 878, 99, 36], movNot: [35] },
};
const MOOD = (m, mov) => m && (mov ? { any: m.mov, not: m.movNot } : m);
export const LENGTHS = { curto: { label: 'Até 35 min', min: 1, max: 35 }, medio: { label: '36 a 55 min', min: 36, max: 55 }, longo: { label: 'Mais de 55 min', min: 56, max: 400 } };
export const MOV_LENGTHS = { curto: { label: 'Até 1h30', min: 1, max: 95 }, medio: { label: '1h30 a 2h', min: 96, max: 125 }, longo: { label: 'Mais de 2h', min: 126, max: 400 } };
export const lengthsOf = (mov) => (mov ? MOV_LENGTHS : LENGTHS);
export const hm = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`);

// O que só um viu conta, mas com menos peso do que o gosto dos dois.
const SOLO = 0.4;
// Vista só em parte: conta, mas é um sinal médio.
const PART = 0.6;
export const weight = (s) => base(s) * (s.who ? SOLO : 1) * (s.part ? PART : 1);
function base(s) {
  if (s.status === 'unsure' || s.status === 'later') return 0;
  if (s.status === 'no') return -1;
  if (s.status === 'watching') return 2;
  if (s.status === 'want') return s.wants?.length > 1 ? 2 : 1.2;
  return { 3: 3, 2: 1, 1: -3 }[s.rating] ?? 0.8;
}
export function profile(shows) {
  const g = {}; let tot = 0;
  for (const s of shows) {
    const w = weight(s), n = Math.max(1, (s.genres || []).length);
    for (const x of s.genres || []) g[x] = (g[x] || 0) + w / Math.sqrt(n);
    tot += Math.abs(w);
  }
  for (const k in g) g[k] /= Math.max(1, tot);
  return g;
}
const join = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + (/ ou /.test(a.at(-1)) ? ', e ' : ' e ') + a.at(-1));
// O motivo: a série que mais pesou na escolha, o que têm em comum, e um facto útil para decidir.
// As frases variam de série para série, mas só dizem o que os dados confirmam.
const vary = (id, a) => a[id % a.length];
export function reason(c, d) {
  const src = c.src.sort((a, b) => b.v - a.v).map((x) => x.s), us = src.filter((s) => !s.who), s = us[0] || src[0];
  const f = c.th?.length ? ' ' + THEMES[c.th[0]].why : d ? fact(d) : '';
  if (!s && c.th?.length) return `Fora do habitual, mas tem a vossa cara. ${THEMES[c.th[0]].why}`;
  if (!s) return (c.shared.length ? `Tem ${join(c.shared.map((x) => G[x]))}, que é muito a vossa praia.` : 'Anda toda a gente a ver esta semana.') + f;
  const both = c.genres.filter((g) => G[g] && (s.genres || []).includes(g)).slice(0, 2).map((g) => G[g]);
  const also = both.includes('reality') ? ', também reality' : both.length ? `, também com ${join(both)}` : '';
  if (s.who) {
    const n = `${(US.find(([x]) => x === s.who)?.[1] || 'a').toUpperCase()} ${s.who}`;
    return (s.rating === 3 ? `${n} adorou ${s.title}. ${api.isMov(c.id) ? 'Este' : 'Esta'} pode conquistar os dois.` : `Na linha de ${s.title}, que ${n[0].toLowerCase() + n.slice(1)} viu.`) + f;
  }
  const second = us.slice(1).find((x) => x.rating === 3);
  if (s.rating === 3 && s.status === 'seen') {
    return (second ? vary(c.id, [`Algures entre ${s.title} e ${second.title}.`, `Para quem adora ${s.title} e ${second.title}.`, `Fica bem ao lado de ${s.title} e ${second.title}.`])
      : vary(c.id, [`Para matar saudades de ${s.title}${also}.`, `Se ${s.title} vos prendeu, comecem por aqui${also}.`, `Um bom próximo passo depois de ${s.title}${also}.`])) + f;
  }
  if (s.status === 'watching') return vary(c.id, [`Para os dias em que não há ${s.title}${also}.`, `Faz boa companhia a ${s.title}${also}.`]) + f;
  if (s.status === 'want') return `Do género de ${s.title}, que já têm na lista${also}.` + f;
  return vary(c.id, [`Na linha de ${s.title}${also}.`, `Parecida com ${s.title}, que já viram${also}.`]) + f;
}
// Conversa para quem precisa de ser convencido: só factos que se podem confirmar.
export function pitch(c, d) {
  const o = [], n = d.episodes, r = d.rating?.imdb;
  if (api.isMov(d.id)) {
    if (r >= 7.5) o.push(['star', `${r.toLocaleString('pt-PT', { minimumFractionDigits: 1 })} no IMDb${r >= 8.5 ? ', e isso é para muito poucos' : r >= 8 ? ', está entre os bons' : ''}.`]);
    if (d.runtime) o.push(['moon', d.runtime <= 100 ? `Dura ${hm(d.runtime)}: cabe numa noite sem deitar tarde.` : `Dura ${hm(d.runtime)}. Escolham uma noite sem pressa.`]);
    if (c.src?.length) o.push(['heart', reason(c)]);
    else if (d.director) o.push(['heart', `Realizado por ${d.director}${d.cast?.length ? `, com ${join(d.cast.slice(0, 2))}` : ''}.`]);
    if (o.length < 3 && d.platforms?.length) o.push(['play', `Está à mão: ${d.platforms[0]}.`]);
    return o.slice(0, 3);
  }
  if (r >= 7.5) o.push(['star', `${r.toLocaleString('pt-PT', { minimumFractionDigits: 1 })} no IMDb${r >= 8.5 ? ', e isso é para muito poucas' : r >= 8 ? ', está entre as boas' : ''}.`]);
  if (n && n <= 12) { const k = Math.ceil(n / 2); o.push(['moon', `São ${n} episódios${d.runtime ? ` de ${d.runtime} min` : ''}. A dois por noite, ${k === 1 ? 'uma noite chega' : `em ${k} noites está vista`}.`]); }
  else if (n) o.push(['moon', `${d.seasons > 1 ? `Tem ${d.seasons} temporadas` : `Tem ${n} episódios`}, mas basta um${d.runtime ? ` de ${d.runtime} min` : ''} para saberem se pega.`]);
  if (c.src?.length) o.push(['heart', reason(c)]);
  else if (c.shared?.length) o.push(['heart', `Tem ${join(c.shared.map((x) => G[x]))}, que é a vossa praia.`]);
  if (c.th?.length && o.length > 2) o.splice(1, 1);
  if (o.length < 3 && d.platforms?.length) o.push(['play', `Está à mão: ${d.platforms[0]}.`]);
  return o.slice(0, 3);
}
function fact(d) {
  if (api.isMov(d.id)) {
    const o = [], y = new Date().getFullYear();
    if (d.runtime && d.runtime <= 100) o.push(`Dura ${hm(d.runtime)}, cabe numa noite.`);
    if (d.year === y) o.push('Estreou este ano.');
    if (d.rating?.imdb >= 8) o.push(`Tem ${d.rating.imdb.toLocaleString('pt-PT', { minimumFractionDigits: 1 })} no IMDb.`);
    if (d.director) o.push(`Realizado por ${d.director}.`);
    return o.length ? ' ' + vary(d.id, o) : '';
  }
  const o = [], y = new Date().getFullYear(), min = (d.episodes || 0) * (d.runtime || 0), over = d.status === 'Ended' || d.status === 'Canceled';
  if (over && min && min <= 600) o.push(`São só ${d.episodes} episódios e já terminou, dá para um fim de semana.`);
  else if (over) o.push('Já terminou, podem ver tudo seguido.');
  if (d.runtime && d.runtime <= 32) o.push(`Episódios de ${d.runtime} minutos, boa para uma noite curta.`);
  if (d.year === y) o.push('Estreou este ano.');
  if (d.rating?.imdb >= 8.4) o.push(`Tem ${d.rating.imdb.toLocaleString('pt-PT', { minimumFractionDigits: 1 })} no IMDb.`);
  return o.length ? ' ' + vary(d.id, o) : '';
}

const iso = (d) => d.toISOString().slice(0, 10);
export async function rank(map, f = {}, brain) {
  const mov = f.type === 'movie', all = Object.values(map), prof = profile(all);
  // Recomendações parecidas só dentro do mesmo tipo: uma série puxa séries, um filme puxa filmes.
  const pos = all.filter((s) => weight(s) > 0 && api.isMov(s.id) === mov).sort((a, b) => weight(b) - weight(a)).slice(0, 14);
  const pool = new Map();
  const add = (r, src, v) => {
    if (map[r.id] || api.isMov(r.id) !== mov || r.genres.some((g) => SKIP.includes(g)) || !r.genres.length) return;
    if (r.first && r.first > iso(new Date())) return;
    const c = pool.get(r.id) || { ...r, src: [], link: 0 };
    if (src) { c.src.push({ s: src, v }); c.link += v; }
    pool.set(r.id, c);
  };
  let top = Object.entries(prof).filter(([k, v]) => v > 0 && !SKIP.includes(+k)).sort((a, b) => b[1] - a[1]).map(([k]) => +k);
  const TVG = [10759, 16, 35, 80, 99, 18, 10751, 9648, 10764, 10765, 10768, 37], MOV2TV = { 28: 10759, 12: 10759, 878: 10765, 14: 10765, 10752: 10768, 53: 9648 };
  top = [...new Set(mov ? top.flatMap((g) => (g >= 10759 && g <= 10768 ? asMov(g) : [g])) : top.map((g) => MOV2TV[g] || g).filter((g) => TVG.includes(g)))];
  const year = iso(new Date(Date.now() - 365 * 864e5)), q = { sort_by: 'popularity.desc' };
  const want = [];
  const real = !mov && f.kind === 'reality', fic = !mov && f.kind === 'ficcao';
  const mood = MOOD(MOODS[f.mood], mov), len = lengthsOf(mov)[f.length];
  const lim = len ? { 'with_runtime.gte': len.min, 'with_runtime.lte': len.max } : {};
  const genre = real ? '10764' : mood ? mood.any.join('|') : null;
  // Estreias do último ano nos géneros de que mais gostam, e o melhor de sempre quando há filtros.
  if (genre) {
    want.push(api.discover({ ...q, ...lim, with_genres: genre, 'first_air_date.gte': year, 'vote_count.gte': mov ? 50 : 10 }, mov));
    want.push(api.discover({ ...q, ...lim, with_genres: genre, 'vote_count.gte': mov ? 1000 : 150, 'vote_average.gte': 7 }, mov));
  } else {
    top.slice(0, 3).forEach((g) => want.push(api.discover({ ...q, ...lim, with_genres: g, 'first_air_date.gte': year, 'vote_count.gte': mov ? 50 : 10 }, mov)));
    // Nos filmes, os clássicos bem cotados contam tanto como as estreias.
    if (len || mov) want.push(api.discover({ ...q, ...lim, ...(mov && top.length ? { with_genres: top.slice(0, 3).join('|') } : {}), 'vote_count.gte': mov ? 2000 : 200, 'vote_average.gte': 7.5 }, mov));
  }
  want.push(api.trending(mov));
  const hot = themesOf(brain).filter((k) => THEMES[k] && !((fic || mov) && THEMES[k].genre === 10764));
  const byTheme = await Promise.allSettled(hot.map((k) => api.themed(k, { ...lim, ...(genre && !THEMES[k].genre ? { with_genres: genre } : {}) }, mov)));
  const recs = await Promise.allSettled(pos.map((s) => api.recs(s.id)));
  // Sagas: a parte seguinte de um filme de que gostaram, se já estreou e ainda não está na lista.
  const sagas = [];
  if (mov) {
    const ds = await Promise.allSettled(pos.map((s) => api.details(s.id)));
    const seenColl = new Map();
    ds.forEach((r, i) => { const c = r.value?.coll; if (c && !seenColl.has(c.id)) seenColl.set(c.id, { c, s: pos[i] }); });
    const parts = await Promise.allSettled([...seenColl.values()].map(({ c }) => api.collection(c.id)));
    [...seenColl.values()].forEach(({ c, s }, i) => {
      const l = parts[i].value || [], seen = l.map((x, k) => (map[x.id]?.status === 'seen' ? k : -1)).filter((k) => k >= 0), last = Math.max(...seen, l.findIndex((x) => x.id === s.id));
      // A parte seguinte; se já viram as seguintes, a que ficou para trás.
      const ok = (x) => !map[x.id] && x.first && x.first <= iso(new Date());
      const after = l.slice(last + 1).find(ok), before = l.slice(0, last).find(ok);
      if (after || before) sagas.push({ next: after || before, c, after: l[last] || s, s, back: !after });
    });
  }
  const more = await Promise.allSettled(want);
  const bad = [...recs, ...more].find((x) => x.status === 'rejected');
  if (bad && (bad.reason instanceof api.KeyError || [...recs, ...more].every((x) => x.status === 'rejected'))) throw bad.reason;
  recs.forEach((r, i) => r.value?.forEach((x, n) => add(x, pos[i], weight(pos[i]) / (1 + n * 0.12))));
  more.forEach((r) => r.value?.forEach((x) => add(x)));
  sagas.forEach(({ next, c, after, s, back }) => { add(next, s, weight(s) * 1.6); const x = pool.get(next.id); if (x) x.saga = { name: c.name, after: after.title, back }; });

  const tag = {};
  byTheme.forEach((r, i) => r.value?.forEach((x) => { if (!x.veto?.includes(hot[i])) { add(x); (tag[x.id] ||= []).push(hot[i]); } }));
  let list = [...pool.values()].filter((c) => {
    if (real && !isReality(c)) return false;
    if (fic && (isReality(c) || c.genres.includes(99))) return false;
    if (mood && !(mood.any.some((g) => c.genres.includes(g)) && !mood.not.some((g) => c.genres.includes(g)))) return false;
    return true;
  });
  for (const c of list) {
    const age = c.first ? (Date.now() - new Date(c.first)) / 31536e6 : 20;
    c.shared = c.genres.filter((g) => G[g] && (prof[g] || 0) > 0.05).slice(0, 2);
    c.th = hot.filter((k) => tag[c.id]?.includes(k) || c.tags?.includes(k));
    c.tags = [...new Set([...(c.tags || []), ...(tag[c.id] || [])])];
    c.p = chance(brain, feats(c), c.link);
    c.score = Math.log(c.p / (1 - c.p)) + (age < 1.5 ? 0.25 : 0);
  }
  return list.sort((a, b) => b.score - a.score);
}
// Cinco de cada vez, variadas: não repete a mesma origem e, sem filtro, junta ficção e reality.
export async function pick(list, f, skip, brain, n = 5, have = []) {
  // have: as que já estão no ecrã, para a variedade contar com elas.
  const len = lengthsOf(f.type === 'movie')[f.length], out = [], used = {}, all = () => [...have, ...out], total = n + have.length;
  have.forEach((c) => { const o = c.src?.[0]?.s.id; if (o) used[o] = (used[o] || 0) + 1; });
  const rest = list.filter((c) => !skip.has(c.id));
  // A continuação de uma saga de que gostaram passa à frente: é a sugestão mais óbvia de todas.
  rest.sort((a, b) => !!b.saga - !!a.saga);
  // Uma das cinco vem de fora do círculo habitual: a melhor que só lá chega pelo tema.
  if (!f.kind && !f.mood) {
    const i = rest.findIndex((c) => c.th?.length && !c.src.length);
    if (i > 2) rest.splice(2, 0, rest.splice(i, 1)[0]);
  }
  // Nota mínima escolhida nas Definições. Sem nota ainda (estreias), passa. Os reality podem ficar de fora do mínimo.
  const low = (c) => { const m = f.min && !(f.minReal === false && isReality(c)) ? f.min : 0; return m && c.votes >= 300 && c.vote < m - 1; };
  // Os títulos de que gostaram, com os seus traços, para comparar com cada candidato.
  const liked = (f.liked || []).map((x) => ({ s: x.s, t: traitsOf(x.d) })).filter((x) => x.t.length);
  const take = async (c) => {
    if (low(c)) return false; // o TMDB já mostra que fica muito abaixo: nem vale a pena perguntar ao IMDb
    let d; try { d = await api.full(c.id); } catch (e) { if (e instanceof api.KeyError) throw e; return false; }
    if (len && !(d.runtime >= len.min && d.runtime <= len.max)) return false;
    const m = f.min && !(f.minReal === false && isReality(c)) ? f.min : 0;
    const score = d.rating?.imdb ?? (c.votes >= 50 ? c.vote : null);
    if (m && score != null && score < m) return false;
    const o = c.src[0]?.s.id; if (o) used[o] = (used[o] || 0) + 1;
    const tags = [...new Set([...c.tags, ...(d.tags || [])])], x = { ...c, ...d, tags };
    let near = null;
    if (liked.length) {
      const mine = traitsOf(d), idf = rarity([...liked.map((l) => l.t), mine]);
      for (const l of liked) { const k = likeness(mine, l.t, idf); if (!near || k.s > near.k.s) near = { s: l.s, k }; }
    }
    const tr = near && near.k.s >= 3 ? traitReason(near.k.why, near.s, f.type === 'movie') : '';
    const fx = (t) => { const x = fact(d); return t.includes(x.trim().replace(/^Realizado por .*/, '§')) || /^ Realizado por/.test(x) && /realizador/.test(t) ? '' : x; };
    const sg = c.saga && (c.saga.back ? `Vem antes de ${c.saga.after}, na saga ${c.saga.name}. Falta-vos esta parte.` : `A seguir a ${c.saga.after}, na saga ${c.saga.name}.`);
    const why = sg ? sg + fx(sg) : tr ? tr + fx(tr) : reason(c, d);
    out.push({ ...x, p: chance(brain, feats(x), c.link), why, sim: near ? Math.min(near.k.s, 12) : 0 });
    return true;
  };
  const mixed = !f.kind && !f.mood;
  // Um tema não ocupa mais de duas das cinco, para as sugestões não ficarem todas iguais.
  const perTheme = (c) => mixed && c.th?.[0] && all().filter((x) => x.th?.[0] === c.th[0]).length >= 2;
  let tries = 0; const cap = f.min ? 30 : 0;
  for (const c of rest) {
    if (out.length >= n || tries > 40 + cap) break;
    const o = c.src[0]?.s.id, r = isReality(c);
    if ((o && (used[o] || 0) >= 2) || perTheme(c)) continue;
    if (mixed && (r ? all().filter(isReality).length >= 2 : all().filter((x) => !isReality(x)).length >= total - 1 && rest.some((x) => isReality(x)))) continue;
    tries++; await take(c);
  }
  for (const c of rest) { if (out.length >= n || tries > 50 + cap) break; if (!out.some((x) => x.id === c.id)) { tries++; await take(c); } }
  return out.sort((a, b) => (b.p + b.sim * 0.006) - (a.p + a.sim * 0.006));
}
// Os títulos de que gostaram, com o detalhe que os traços precisam (vem da memória, quase sempre sem novos pedidos).
export async function likedOf(map, mov) {
  const l = Object.values(map).filter((s) => weight(s) > 0 && api.isMov(s.id) === mov).sort((a, b) => weight(b) - weight(a)).slice(0, 14);
  const ds = await Promise.allSettled(l.map((s) => api.details(s.id)));
  return l.map((s, i) => ({ s, d: ds[i].value })).filter((x) => x.d);
}
// "Mais como esta": as recomendações do TMDB, ordenadas pelo que partilham com este título.
export async function moreLike(d, map) {
  const recs = (await api.recs(d.id).catch(() => [])).filter((r) => map[r.id]?.status !== 'no').slice(0, 12);
  const ds = await Promise.allSettled(recs.map((r) => api.details(r.id)));
  const mine = traitsOf(d), sets = ds.map((x) => traitsOf(x.value)), idf = rarity([mine, ...sets]);
  return recs.map((r, i) => ({ ...r, poster: ds[i].value?.poster || r.poster, sim: likeness(mine, sets[i], idf).s + (12 - i) * 0.15 }))
    .sort((a, b) => b.sim - a.sim).slice(0, 8);
}
