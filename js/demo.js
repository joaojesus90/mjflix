// Dados de exemplo: responde no lugar das fontes reais, para ver e testar a app sem chaves.
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// id, título, ano, géneros, minutos, plataforma, nota, próximo episódio (dias)
const D = [
  [1, 'Below Deck', 2013, [10764], 44, 'hayu', 7.4, 1], [2, "The Devil's Plan", 2023, [10764], 70, 'Netflix', 7.9, 2],
  [3, 'Below Deck Mediterranean', 2016, [10764], 44, 'hayu', 7.3], [4, 'Below Deck Sailing Yacht', 2020, [10764], 44, 'hayu', 7.2],
  [5, 'Below Deck Down Under', 2022, [10764], 44, 'hayu', 7.5], [6, 'Below Deck Adventure', 2022, [10764], 44, 'hayu', 6.2],
  [7, 'Carrie', 2026, [18, 9648], 50, 'Amazon Prime Video', 7], [8, 'Nobody Wants This', 2024, [35], 27, 'Netflix', 7.8],
  [9, 'American Horror Story', 2011, [18, 9648, 10765], 45, 'Disney Plus', 7.9], [10, 'Dark Matter', 2024, [18, 10765], 55, 'Apple TV', 7.7],
  [11, 'Shining Girls', 2022, [18, 80, 9648], 50, 'Apple TV', 7.3], [12, 'Ted Lasso', 2020, [35, 18], 45, 'Apple TV', 8.7],
  [13, 'Silo', 2023, [18, 10765], 50, 'Apple TV', 8.1], [14, 'The Body', 2026, [18, 9648], 55, 'Netflix', 7.3],
  [15, '12 12 12', 2026, [10759, 80, 18], 52, 'Apple TV', 6.8, 5], [16, 'CIA', 2026, [80, 18, 10759], 43, '', 7, 15],
  [21, 'Severance', 2022, [18, 9648, 10765], 50, 'Apple TV', 8.6], [22, 'Shrinking', 2023, [35, 18], 33, 'Apple TV', 8],
  [23, 'Physical: 100', 2023, [10764], 60, 'Netflix', 7.5], [24, 'Slow Horses', 2022, [80, 18], 48, 'Apple TV', 8.2],
  [25, 'The Haunting of Hill House', 2018, [18, 9648], 57, 'Netflix', 8.5], [26, 'The Traitors', 2023, [10764], 58, '', 8],
  [27, 'Foundation', 2021, [10765, 18], 60, 'Apple TV', 7.6], [28, 'Dark', 2017, [80, 18, 9648, 10765], 55, 'Netflix', 8.7],
  [29, 'Hacks', 2021, [35, 18], 32, 'Max', 8.2], [30, 'From', 2022, [9648, 18, 10765], 52, 'Max', 7.8],
  [31, 'Paradise', 2025, [18, 9648], 50, 'Disney Plus', 7.9], [32, 'The Bear', 2022, [35, 18], 34, 'Disney Plus', 8.5],
];
// Filmes de exemplo: id, título, ano, géneros, minutos, plataforma, nota.
const M = [
  [101, 'Knives Out', 2019, [35, 80, 9648], 130, 'Netflix', 7.9], [102, 'Past Lives', 2023, [18, 10749], 106, '', 7.8],
  [103, 'Dune: Part Two', 2024, [878, 12], 166, 'Max', 8.5], [104, 'The Grand Budapest Hotel', 2014, [35, 18], 100, 'Disney Plus', 8.1],
  [105, 'Gone Girl', 2014, [9648, 53, 18], 149, 'Disney Plus', 8.1], [106, 'Arrival', 2016, [18, 878, 9648], 116, 'Netflix', 7.9],
  [107, 'Glass Onion', 2022, [35, 80, 9648], 139, 'Netflix', 7.1], [108, 'Everything Everywhere All at Once', 2022, [28, 12, 878], 139, '', 7.8],
  [109, 'Dune', 2021, [878, 12], 155, 'Max', 8.0],
];
// Sagas de exemplo e traços (palavras-chave, quem cria, quem entra) para as comparações.
const SAGA = { 1: { name: 'Knives Out Collection', parts: [101, 107] }, 2: { name: 'Dune Collection', parts: [109, 103] } };
const sagaOf = (id) => Object.entries(SAGA).find(([, v]) => v.parts.includes(id));
const KW = { 101: ['murder', 'detective', 'whodunit', 'family secrets'], 107: ['murder', 'detective', 'whodunit', 'island'], 105: ['marriage', 'missing person', 'murder'], 109: ['desert', 'prophecy', 'space opera'], 103: ['desert', 'prophecy', 'space opera', 'revenge'], 106: ['alien', 'linguistics', 'time'] };
const MAKER = { 101: 'Rian Johnson', 107: 'Rian Johnson', 109: 'Denis Villeneuve', 103: 'Denis Villeneuve', 106: 'Denis Villeneuve', 105: 'David Fincher' };
const STARS = { 101: ['Daniel Craig', 'Ana de Armas'], 107: ['Daniel Craig', 'Janelle Monáe'], 109: ['Timothée Chalamet', 'Zendaya'], 103: ['Timothée Chalamet', 'Zendaya'], 106: ['Amy Adams'], 105: ['Rosamund Pike', 'Ben Affleck'] };
const RM = { 101: [107, 105, 106], 106: [103, 108, 109], 104: [102], 105: [101, 107], 109: [106, 103, 108], 103: [109, 106] };
const byM = (id) => M.find((d) => d[0] === +id);
const sm = (d) => ({ id: d[0], media_type: 'movie', title: d[1], original_title: d[1], release_date: d[2] + '-05-01', genre_ids: d[3], poster_path: window.OQV_IMG ? `/p${d[0]}.jpg` : null, vote_average: d[6], vote_count: 9000, popularity: 60 });
const R = { 13: [21, 27, 28, 30], 10: [28, 21, 27], 11: [24, 25, 28], 12: [22, 32, 29], 8: [22, 29], 9: [25, 30], 14: [31, 30, 25], 1: [26, 23], 2: [23, 26], 7: [25, 31], 15: [24], 16: [24] };
const by = (id) => D.find((d) => d[0] === +id);
const sl = (d) => ({ id: d[0], name: d[1], original_name: d[1], first_air_date: d[2] + '-03-01', genre_ids: d[3], poster_path: window.OQV_IMG ? `/p${d[0]}.jpg` : null, vote_average: d[6], vote_count: 900, popularity: 50 });
const ok = (v, s = 200) => Promise.resolve(new Response(JSON.stringify(v), { status: s, headers: { 'Content-Type': 'application/json' } }));
export function answer(url) {
  const u = new URL(url), p = u.pathname.replace('/3', ''), q = u.searchParams;
  if (u.hostname === 'api.themoviedb.org') {
    if (p === '/configuration') return ok({});
    if (p === '/search/keyword') return ok({ results: [{ id: { eroticism: 901, dating: 902 }[q.get('query')] || 900, name: q.get('query') }] });
    if (q.get('with_keywords')) return ok({ results: (q.get('with_keywords').includes('901') ? [31] : q.get('with_keywords').includes('902') ? [26] : []).map((i) => sl(by(i))) });
    if (p === '/search/multi') { const s = q.get('query').toLowerCase(); return ok({ results: [...D.filter((d) => d[1].toLowerCase().includes(s)).map((d) => ({ ...sl(d), media_type: 'tv' })), ...M.filter((d) => d[1].toLowerCase().includes(s)).map(sm), { id: 1, media_type: 'person', name: 'Pessoa' }] }); }
    if (p.startsWith('/collection/')) { const g = SAGA[p.split('/')[2]]; return g ? ok({ name: g.name, parts: g.parts.map((i) => sm(byM(i))) }) : ok({}, 404); }
    if (p.startsWith('/movie/') || p.startsWith('/discover/movie') || p.startsWith('/trending/movie')) {
      if (p.endsWith('/recommendations')) return ok({ results: (RM[p.split('/')[2]] || []).map((i) => sm(byM(i))) });
      if (!p.startsWith('/movie/')) { const g = (q.get('with_genres') || '').split('|').filter(Boolean).map(Number); return ok({ results: M.filter((d) => !g.length || d[3].some((x) => g.includes(x))).map(sm) }); }
      const d = byM(p.split('/')[2]); if (!d) return ok({}, 404);
      return ok({ ...sm(d), genres: d[3].map((id) => ({ id })), genre_ids: undefined, runtime: d[4], status: 'Released', imdb_id: 'tt' + d[0], backdrop_path: window.OQV_IMG ? `/b${d[0]}.jpg` : null, videos: { results: [] }, reviews: { results: [] }, credits: { crew: [{ job: 'Director', name: MAKER[d[0]] || 'Realizador de exemplo' }], cast: (STARS[d[0]] || ['Atriz de exemplo']).map((name) => ({ name })) }, keywords: { keywords: (KW[d[0]] || []).map((name) => ({ name })) }, belongs_to_collection: sagaOf(d[0]) ? { id: +sagaOf(d[0])[0], name: sagaOf(d[0])[1].name } : null, overview: 'Aqui aparece a sinopse verdadeira, vinda do TMDB, quando a app estiver ligada.', translations: { translations: [] }, 'watch/providers': { results: { PT: { flatrate: d[5] ? [{ provider_name: d[5] }] : [] } } } });
    }
    if (p === '/search/tv') { const s = q.get('query').toLowerCase(); return ok({ results: D.filter((d) => d[1].toLowerCase().includes(s)).map(sl) }); }
    if (p.endsWith('/recommendations')) return ok({ results: (R[p.split('/')[2]] || []).map((i) => sl(by(i))) });
    if (p.startsWith('/discover') || p.startsWith('/trending')) {
      const g = (q.get('with_genres') || '').split('|').filter(Boolean).map(Number);
      return ok({ results: D.filter((d) => d[0] > 20 && (!g.length || d[3].some((x) => g.includes(x)))).map(sl) });
    }
    if (/^\/tv\/\d+\/season\/\d+$/.test(p)) {
      const [, , id, , s] = p.split('/'), pt = q.get('language') === 'pt-PT';
      return ok({ episodes: Array.from({ length: 8 }, (_, i) => ({ episode_number: i + 1, name: pt && i % 3 ? `Episódio ${i + 1}` : `${pt ? 'O' : 'The'} ${['início', 'convite', 'jantar', 'tempestade', 'segredo', 'regresso', 'escolha', 'fim'][i]} (T${s})`, overview: pt ? (i % 2 ? '' : `Sinopse em português do episódio ${i + 1} da série ${id}, com o que acontece.`) : `English synopsis of episode ${i + 1}: what happens in it.`, air_date: day(-60 + i * 7), runtime: 44 })) });
    }
    const d = by(p.split('/')[2]); if (!d) return ok({}, 404);
    const ep = (n) => ({ season_number: 1, episode_number: 8, name: 'Episódio de exemplo', air_date: day(n), episode_type: d[0] === 15 ? 'finale' : 'standard', runtime: d[4] });
    return ok({ ...sl(d), genres: d[3].map((id) => ({ id })), genre_ids: undefined, backdrop_path: window.OQV_IMG ? `/b${d[0]}.jpg` : null, videos: { results: d[0] % 2 ? [{ site: 'YouTube', key: 'exemplo' + d[0], type: 'Trailer', official: true, published_at: '2020' }] : [] }, reviews: { results: d[0] === 15 ? [{ id: 'a'.repeat(24), author: 'Exemplo <b>', author_details: { rating: 6 }, content: '**Exemplo** de opinião com <i>marcas</i> e https://exemplo.pt. ' + 'Texto de exemplo. '.repeat(30) }] : [] }, overview: 'Aqui aparece a sinopse verdadeira, vinda do TMDB, quando a app estiver ligada às fontes.', episode_run_time: [d[4]], number_of_seasons: d[0] === 13 ? 2 : 1, seasons: d[0] === 13 ? [{ season_number: 1, episode_count: 8 }, { season_number: 2, episode_count: 8 }] : [{ season_number: 1, episode_count: 8 }], number_of_episodes: 8, status: 'Returning Series', networks: d[5] ? [{ name: d[5] }] : [], external_ids: { imdb_id: 'tt' + d[0] }, 'watch/providers': { results: d[5] ? { PT: { flatrate: [{ provider_name: d[5] }] } } : {} }, next_episode_to_air: d[7] ? ep(d[7]) : null, last_episode_to_air: { ...ep(-5), season_number: d[0] === 13 ? 2 : 1, episode_number: d[7] ? 7 : 8 } });
  }
  if (u.hostname === 'www.omdbapi.com') { const d = by((q.get('i') || '').slice(2)) || byM((q.get('i') || '').slice(2)); return ok({ imdbRating: d ? String(d[6]) : 'N/A', Ratings: d && d[0] % 2 ? [{ Source: 'Rotten Tomatoes', Value: '90%' }] : [] }); }
  return ok({}, 404);
}
export function install() { const real = window.fetch; window.fetch = (u, o) => (/themoviedb|omdbapi|tvmaze/.test(String(u)) ? answer(String(u)) : real(u, o)); }
