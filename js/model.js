// O modelo de gosto: pesos por resposta, proximidade entre séries e géneros, qualidade e novidade.
import * as api from './api.js';
import { US } from './seeds.js';

export const G = { 10759: 'ação', 16: 'animação', 35: 'comédia', 80: 'crime', 99: 'documentário', 18: 'drama', 10751: 'família', 10762: 'infantil', 9648: 'mistério', 10763: 'notícias', 10764: 'reality', 10765: 'ficção científica e fantasia', 10766: 'novela', 10767: 'conversa', 10768: 'guerra e política', 37: 'western' };
const SKIP = [10762, 10763, 10766, 10767];
export const isReality = (s) => (s.genres || []).includes(10764);
export const MOODS = {
  leve: { label: 'Leve', any: [35, 10751], not: [80, 10768, 9648] },
  tenso: { label: 'Tenso', any: [80, 9648, 10759], not: [35] },
  pensar: { label: 'Para pensar', any: [18, 10765, 99], not: [35, 10764] },
};
export const LENGTHS = { curto: { label: 'Até 35 min', min: 1, max: 35 }, medio: { label: '36 a 55 min', min: 36, max: 55 }, longo: { label: 'Mais de 55 min', min: 56, max: 400 } };

// O que só um viu conta, mas com menos peso do que o gosto dos dois.
const SOLO = 0.4;
export const weight = (s) => base(s) * (s.who ? SOLO : 1);
function base(s) {
  if (s.status === 'no') return -1;
  if (s.status === 'watching') return 2;
  if (s.status === 'want') return 1.2;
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
const join = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a.at(-1));
export function reason(c) {
  const src = c.src.sort((a, b) => b.v - a.v).slice(0, 2).map((x) => x.s);
  if (src.length) {
    const loved = src.filter((s) => s.rating === 3 && !s.who);
    if (loved.length) return `Porque adoraram ${join(loved.map((s) => s.title))}.`;
    const s = src.find((x) => !x.who) || src[0];
    if (s.who) return `Porque ${US.find(([n]) => n === s.who)?.[1] || ''} ${s.who} ${s.rating === 3 ? 'adorou' : 'viu'} ${s.title}.`;
    if (s.status === 'watching') return `Porque estão a ver ${s.title}.`;
    if (s.status === 'want') return `Parecida com ${s.title}, que querem ver.`;
    return `Porque viram ${join(src.filter((x) => x.status === 'seen' && !x.who).map((x) => x.title))}.`;
  }
  if (c.shared.length) return `Tem ${join(c.shared.map((x) => G[x]))}, como outras de que gostam.`;
  return 'Está em alta esta semana.';
}

const iso = (d) => d.toISOString().slice(0, 10);
export async function rank(map, f = {}) {
  const shows = Object.values(map), prof = profile(shows);
  const pos = shows.filter((s) => weight(s) > 0).sort((a, b) => weight(b) - weight(a)).slice(0, 14);
  const pool = new Map();
  const add = (r, src, v) => {
    if (map[r.id] || r.genres.some((g) => SKIP.includes(g)) || !r.genres.length) return;
    if (r.first && r.first > iso(new Date())) return;
    const c = pool.get(r.id) || { ...r, src: [], link: 0 };
    if (src) { c.src.push({ s: src, v }); c.link += v; }
    pool.set(r.id, c);
  };
  const top = Object.entries(prof).filter(([k, v]) => v > 0 && !SKIP.includes(+k)).sort((a, b) => b[1] - a[1]).map(([k]) => +k);
  const year = iso(new Date(Date.now() - 365 * 864e5)), q = { sort_by: 'popularity.desc' };
  const want = [];
  const real = f.kind === 'reality', fic = f.kind === 'ficcao';
  const mood = MOODS[f.mood], len = LENGTHS[f.length];
  const lim = len ? { 'with_runtime.gte': len.min, 'with_runtime.lte': len.max } : {};
  const genre = real ? '10764' : mood ? mood.any.join('|') : null;
  // Estreias do último ano nos géneros de que mais gostam, e o melhor de sempre quando há filtros.
  if (genre) {
    want.push(api.discover({ ...q, ...lim, with_genres: genre, 'first_air_date.gte': year, 'vote_count.gte': 10 }));
    want.push(api.discover({ ...q, ...lim, with_genres: genre, 'vote_count.gte': 150, 'vote_average.gte': 7 }));
  } else {
    top.slice(0, 3).forEach((g) => want.push(api.discover({ ...q, ...lim, with_genres: g, 'first_air_date.gte': year, 'vote_count.gte': 10 })));
    if (len) want.push(api.discover({ ...q, ...lim, 'vote_count.gte': 200, 'vote_average.gte': 7.5 }));
  }
  want.push(api.trending());
  const recs = await Promise.allSettled(pos.map((s) => api.recs(s.id)));
  const more = await Promise.allSettled(want);
  const bad = [...recs, ...more].find((x) => x.status === 'rejected');
  if (bad && (bad.reason instanceof api.KeyError || [...recs, ...more].every((x) => x.status === 'rejected'))) throw bad.reason;
  recs.forEach((r, i) => r.value?.forEach((x, n) => add(x, pos[i], weight(pos[i]) / (1 + n * 0.12))));
  more.forEach((r) => r.value?.forEach((x) => add(x)));

  let list = [...pool.values()].filter((c) => {
    if (real && !isReality(c)) return false;
    if (fic && (isReality(c) || c.genres.includes(99))) return false;
    if (mood && !(mood.any.some((g) => c.genres.includes(g)) && !mood.not.some((g) => c.genres.includes(g)))) return false;
    return true;
  });
  for (const c of list) {
    const gs = c.genres.reduce((a, g) => a + (prof[g] || 0), 0) / Math.sqrt(c.genres.length);
    const qual = (c.votes * c.vote + 60 * 6.8) / (c.votes + 60);
    const age = c.first ? (Date.now() - new Date(c.first)) / 31536e6 : 20;
    c.shared = c.genres.filter((g) => G[g] && (prof[g] || 0) > 0.05).slice(0, 2);
    c.score = 1.4 * Math.log1p(c.link) + 2.2 * gs + 0.55 * (qual - 6.8) + (age < 1.5 ? 0.5 : age > 12 ? -0.4 : 0);
  }
  return list.sort((a, b) => b.score - a.score);
}
// Cinco de cada vez, variadas: não repete a mesma origem e, sem filtro, junta ficção e reality.
export async function pick(list, f, skip, n = 5) {
  const len = LENGTHS[f.length], out = [], used = {};
  const rest = list.filter((c) => !skip.has(c.id));
  const take = async (c) => {
    let d; try { d = await api.full(c.id); } catch (e) { if (e instanceof api.KeyError) throw e; return false; }
    if (len && !(d.runtime >= len.min && d.runtime <= len.max)) return false;
    const o = c.src[0]?.s.id; if (o) used[o] = (used[o] || 0) + 1;
    out.push({ ...c, ...d, why: reason(c) });
    return true;
  };
  const mixed = !f.kind && !f.mood;
  let tries = 0;
  for (const c of rest) {
    if (out.length >= n || tries > 40) break;
    const o = c.src[0]?.s.id, r = isReality(c);
    if (o && (used[o] || 0) >= 2) continue;
    if (mixed && (r ? out.filter(isReality).length >= 2 : out.filter((x) => !isReality(x)).length >= n - 1 && rest.some((x) => isReality(x)))) continue;
    tries++; await take(c);
  }
  for (const c of rest) { if (out.length >= n || tries > 50) break; if (!out.some((x) => x.id === c.id)) { tries++; await take(c); } }
  return out;
}
