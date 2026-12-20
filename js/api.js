// Fontes: TMDB (catálogo, plataformas JustWatch), TVmaze (dias e horas), OMDb (IMDb e Rotten Tomatoes).
import { THEMES, tagsOf } from './themes.js';
const T = 'https://api.themoviedb.org/3', H = 3600e3;
let keys = {};
export const setKeys = (k) => { keys = { ...keys, ...k }; };
export const hasOmdb = () => !!keys.omdb;

const mem = new Map();
const PFX = 'oqv:c7:';
try { Object.keys(localStorage).filter((x) => x.startsWith('oqv:c') && !x.startsWith(PFX)).forEach((x) => localStorage.removeItem(x)); } catch { /* ignora */ }
function cacheGet(k) {
  if (mem.has(k)) { const c = mem.get(k); if (c.t > Date.now()) return c.v; }
  try { const c = JSON.parse(localStorage.getItem(PFX + k)); if (c && c.t > Date.now()) { mem.set(k, c); return c.v; } } catch { /* ignora */ }
}
function cacheSet(k, v, ttl) {
  const c = { t: Date.now() + ttl, v };
  mem.set(k, c);
  try { localStorage.setItem(PFX + k, JSON.stringify(c)); } catch {
    try { Object.keys(localStorage).filter((x) => x.startsWith(PFX)).forEach((x) => localStorage.removeItem(x)); } catch { /* ignora */ }
  }
}
async function cached(k, ttl, fn) {
  const hit = cacheGet(k);
  if (hit !== undefined) return hit;
  const v = await fn();
  cacheSet(k, v, ttl);
  return v;
}

export class KeyError extends Error {}
async function tmdb(path, params = {}, key = keys.tmdb) {
  const u = new URL(T + path), bearer = key && key.length > 40, o = {};
  Object.entries({ language: 'en-US', ...params }).forEach(([a, b]) => u.searchParams.set(a, b));
  if (bearer) o.headers = { Authorization: 'Bearer ' + key }; else u.searchParams.set('api_key', key || '');
  for (let i = 0; ; i++) {
    const r = await fetch(u, o);
    if (r.ok) return r.json();
    if (r.status === 401) throw new KeyError('tmdb');
    if (r.status === 429 && i < 2) { await new Promise((s) => setTimeout(s, 1500 * (i + 1))); continue; }
    throw new Error('TMDB ' + r.status);
  }
}
export const testTmdb = (key) => tmdb('/configuration', {}, key);
export async function testOmdb(key) {
  const r = await fetch('https://www.omdbapi.com/?i=tt0944947&apikey=' + encodeURIComponent(key));
  if (r.status === 401) throw new KeyError('omdb');
  if (!r.ok) throw new Error('OMDb ' + r.status);
}

const ids = (r) => r.genre_ids || (r.genres || []).map((g) => g.id);
const slim = (r) => ({
  tags: tagsOf(`${r.name} ${r.overview || ''}`, ids(r)), veto: Object.keys(THEMES).filter((k) => THEMES[k].not?.test(`${r.name} ${r.overview || ''}`)),
  id: r.id, title: r.name, orig: r.original_name, year: +(r.first_air_date || '').slice(0, 4) || null, first: r.first_air_date || null,
  genres: r.genre_ids || (r.genres || []).map((g) => g.id), poster: r.poster_path || null, lang: r.original_language || null,
  vote: r.vote_average || 0, votes: r.vote_count || 0, pop: r.popularity || 0,
});
const many = (j) => (j.results || []).map(slim);

export const search = (q, year) => cached(`s:${q}:${year || ''}`, 24 * H, async () =>
  many(await tmdb('/search/tv', { query: q, ...(year ? { first_air_date_year: year } : {}) })));
const keyword = (w) => cached('k:' + w, 720 * H, async () => (await tmdb('/search/keyword', { query: w })).results?.find((x) => x.name.toLowerCase() === w)?.id || 0);
// Séries marcadas no TMDB com as palavras-chave de um tema.
export async function themed(key, extra = {}) {
  const t = THEMES[key], k = (await Promise.all(t.words.map((w) => keyword(w).catch(() => 0)))).filter(Boolean);
  return k.length ? discover({ sort_by: 'popularity.desc', 'vote_count.gte': 40, ...(t.genre ? { with_genres: t.genre } : {}), ...extra, with_keywords: k.join('|') }) : [];
}
export const recs = (id) => cached('r:' + id, 72 * H, async () => many(await tmdb(`/tv/${id}/recommendations`)));
export const trending = () => cached('tr', 12 * H, async () => many(await tmdb('/trending/tv/week')));
export const discover = (p) => cached('d:' + JSON.stringify(p), 24 * H, async () => many(await tmdb('/discover/tv', { include_adult: 'false', ...p })));

export const details = (id) => cached('i:' + id, 8 * H, async () => {
  const d = await tmdb('/tv/' + id, { append_to_response: 'external_ids,watch/providers,translations,videos,reviews', include_video_language: 'en,pt,null' });
  // O trailer mais antigo é o da estreia: convence sem estragar temporadas seguintes.
  const vids = (d.videos?.results || []).filter((v) => v.site === 'YouTube' && /^[\w-]{6,20}$/.test(v.key)).sort((a, b) => String(a.published_at).localeCompare(String(b.published_at)));
  const vid = vids.find((v) => v.type === 'Trailer' && v.official) || vids.find((v) => v.type === 'Trailer') || vids.find((v) => v.type === 'Teaser');
  // Títulos e cartazes em inglês, sinopse em português quando existe.
  const tr = (d.translations?.translations || []).filter((t) => t.iso_639_1 === 'pt' && t.data?.overview);
  const overview = (tr.find((t) => t.iso_3166_1 === 'PT') || tr[0])?.data.overview || d.overview;
  const pt = d['watch/providers']?.results?.PT || {};
  const ep = (e) => e && { s: e.season_number, n: e.episode_number, name: e.name, date: e.air_date, type: e.episode_type };
  const last = ep(d.last_episode_to_air);
  return {
    ...slim(d), overview, backdrop: d.backdrop_path || null,
    runtime: d.episode_run_time?.[0] || d.last_episode_to_air?.runtime || d.next_episode_to_air?.runtime || null,
    seasons: d.number_of_seasons, counts: Object.fromEntries((d.seasons || []).filter((x) => x.season_number > 0 && x.episode_count).map((x) => [x.season_number, x.episode_count])), episodes: d.number_of_episodes, status: d.status,
    networks: (d.networks || []).map((n) => n.name), imdb: d.external_ids?.imdb_id || null,
    platforms: [...new Set([...(pt.flatrate || []), ...(pt.free || []), ...(pt.ads || [])].map((p) => p.provider_name))],
    buy: [...new Set([...(pt.buy || []), ...(pt.rent || [])].map((p) => p.provider_name))],
    trailer: vid ? vid.key : null,
    // Opiniões de utilizadores do TMDB, só um excerto: o resto lê-se na origem.
    reviews: (d.reviews?.results || []).filter((x) => x.content).slice(0, 3).map((x) => ({
      who: x.author || 'Anónimo', score: x.author_details?.rating ?? null, id: /^[a-f0-9]{24}$/.test(x.id) ? x.id : null,
      text: x.content.replace(/<[^>]+>|https?:\S+|[*_#>~`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240),
    })),
    next: ep(d.next_episode_to_air), last,
  };
});

export const ratings = async (imdb) => {
  if (!imdb || !keys.omdb) return null;
  try {
    return await cached('o:' + imdb, 72 * H, async () => {
      const r = await fetch(`https://www.omdbapi.com/?i=${imdb}&apikey=${encodeURIComponent(keys.omdb)}`);
      if (!r.ok) throw new Error('OMDb ' + r.status);
      const j = await r.json(), v = parseFloat(j.imdbRating);
      const rt = (j.Ratings || []).find((x) => x.Source === 'Rotten Tomatoes');
      return { imdb: Number.isFinite(v) ? v : null, rt: rt ? rt.Value : null };
    });
  } catch { return null; }
};

export const airing = async (imdb) => {
  if (!imdb) return null;
  try {
    return await cached('m:' + imdb, 8 * H, async () => {
      const r = await fetch('https://api.tvmaze.com/lookup/shows?imdb=' + imdb);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('TVmaze ' + r.status);
      const s = await r.json();
      const f = await fetch(`https://api.tvmaze.com/shows/${Number(s.id)}?embed=nextepisode`);
      if (!f.ok) throw new Error('TVmaze ' + f.status);
      const j = await f.json(), n = j._embedded?.nextepisode;
      return {
        channel: (j.network || j.webChannel)?.name || null, country: j.network?.country?.name || null,
        days: j.schedule?.days || [], time: j.schedule?.time || '',
        next: n ? { s: n.season, n: n.number, name: n.name, stamp: n.airstamp, timed: !!n.airtime, date: n.airdate } : null,
      };
    });
  } catch { return null; }
};

// Próximo episódio: a hora do TVmaze, convertida para a hora local, tem prioridade sobre a data do TMDB.
export async function full(id) {
  const d = await details(id);
  const [r, a] = await Promise.all([ratings(d.imdb), airing(d.imdb)]);
  let when = null, timed = false, ep = d.next;
  if (a?.next) {
    timed = a.next.timed;
    when = timed ? new Date(a.next.stamp) : new Date(a.next.date + 'T00:00');
    ep = { type: d.next && d.next.s === a.next.s && d.next.n === a.next.n ? d.next.type : null, ...a.next };
  } else if (d.next?.date) when = new Date(d.next.date + 'T00:00');
  return { ...d, rating: r, airing: a, ep: when && { s: ep.s, n: ep.n, name: ep.name, type: ep.type, when: +when, timed } };
}
export const img = (p, w) => (p && /^\/[\w.-]+$/.test(p) ? `https://image.tmdb.org/t/p/${w}${p}` : null);
