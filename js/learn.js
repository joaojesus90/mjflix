// Estima a probabilidade de gostarem de uma série, a partir do que fazem na app.
// Regressão logística pequena: cada característica começa num ponto de partida e é puxada pelos factos.
const DAY = 864e5;
const bucket = (m) => (m <= 35 ? 'curto' : m <= 55 ? 'medio' : 'longo');

// Características de uma série: géneros, temas, língua, época, duração, tamanho e plataforma.
// Géneros dos filmes com par nas séries contam como o género da série, para o gosto passar de um lado para o outro.
const MOV2TV = { 28: 10759, 12: 10759, 878: 10765, 14: 10765, 10752: 10768, 53: 9648 };
export function feats(d) {
  const mov = d.kind === 'movie' || d.id >= 1e8;
  const f = [...new Set((d.genres || []).map((g) => 'g:' + (mov ? MOV2TV[g] || g : g)))];
  if (mov) f.push('k:filme');
  (d.tags || []).filter((t) => !d.veto?.includes(t)).forEach((t) => f.push('t:' + t));
  if (d.lang) f.push('l:' + d.lang);
  if (d.year) f.push('y:' + (d.year >= 2022 ? 'nova' : d.year >= 2012 ? 'meio' : 'antiga'));
  if (d.runtime) f.push('r:' + (mov ? (d.runtime <= 95 ? 'fcurto' : d.runtime <= 125 ? 'fmedio' : 'flongo') : bucket(d.runtime)));
  if (d.episodes) f.push('s:' + (d.episodes <= 12 ? 'curta' : d.episodes <= 45 ? 'media' : 'longa'));
  if (d.platforms?.length) f.push('p:' + d.platforms[0]);
  const v = d.votes || 0;
  return { f, q: v ? +((v * d.vote + 60 * 6.8) / (v + 60) - 7).toFixed(2) : 0 };
}

// O que cada comportamento diz: [sucesso de 0 a 1, quanto pesa].
function outcome(s, now) {
  let y, w;
  if (s.status === 'seen') [y, w] = { 3: [1, 1.6], 2: [0.6, 1], 1: [0, 1.6] }[s.rating] || [0.65, 0.3];
  else if (s.status === 'watching') {
    if (s.rating) [y, w] = { 3: [1, 1.6], 2: [0.6, 1], 1: [0, 1.6] }[s.rating];
    else if (s.progAt && now - s.progAt > 45 * DAY) [y, w] = [0.3, 0.8]; // ficou a meio
    else [y, w] = [0.95, Math.min(1.4, 0.8 + 0.1 * (s.eps || 0))]; // quantos mais episódios seguidos, mais certo
  } else if (s.status === 'want') {
    // Pedida pelos dois pesa quase como uma série que já adoraram. Se o outro passou, pesa pouco.
    const both = s.wants?.length > 1;
    [y, w] = now - s.at > 60 * DAY ? [0.5, 0.3] : both ? [0.93, 1] : s.pass?.length ? [0.5, 0.4] : [0.8, 0.5];
  }
  else if (s.status === 'later') [y, w] = [0.35, 0.4];
  else if (s.status === 'no') [y, w] = [0, 0.9];
  else return null;
  return [y, w * (s.who ? 0.4 : 1) * (s.part ? 0.6 : 1)];
}
export function examples(shows, sig = {}, now = Date.now()) {
  const out = [];
  for (const s of Object.values(shows)) { const o = outcome(s, now); if (o) out.push({ x: s.fx || { f: (s.genres || []).map((g) => 'g:' + g), q: 0 }, y: o[0], w: o[1] }); }
  // Sinais leves: abriram, foram ver o trailer, ou passaram à frente sem tocar.
  for (const [id, g] of Object.entries(sig)) {
    if (shows[id] || !g?.x) continue;
    if (g.t) out.push({ x: g.x, y: 0.75, w: 0.3 }); else if (g.o) out.push({ x: g.x, y: 0.6, w: 0.2 }); else if (g.i >= 2) out.push({ x: g.x, y: 0.3, w: 0.25 });
  }
  return out;
}

const sig1 = (z) => 1 / (1 + Math.exp(-z));
const RIDGE = 1.3;
export function train(ex, prior = {}) {
  const w0 = { q: 0.45 };
  for (const k in prior) w0['t:' + k] = prior[k];
  const w = { ...w0 }, b0 = 0.1; let b = b0;
  for (const e of ex) for (const f of e.x.f) w[f] ??= 0;
  const keys = Object.keys(w);
  for (let n = 0; n < 500; n++) {
    const g = {}; let gb = 0.5 * (b - b0);
    for (const k of keys) g[k] = RIDGE * (w[k] - (w0[k] || 0));
    for (const e of ex) {
      let z = b + w.q * e.x.q; for (const f of e.x.f) z += w[f];
      const d = e.w * (sig1(z) - e.y); gb += d; g.q += d * e.x.q; for (const f of e.x.f) g[f] += d;
    }
    const lr = 0.6 / (4 + ex.length * 0.8);
    b -= lr * gb; for (const k of keys) w[k] -= lr * g[k];
  }
  return { w, b, n: ex.filter((e) => e.w >= 0.5).length };
}
// link: proximidade, segundo o TMDB, às séries de que gostaram.
export function chance(m, x, link = 0) {
  let z = m.b + m.w.q * x.q + 0.5 * Math.log1p(Math.max(0, link));
  for (const f of x.f) z += m.w[f] || 0;
  // Só conhecemos bem as séries que escolheram ver, e isso inflaciona a estimativa.
  // Com poucos dados, a percentagem fica perto do meio, sem alterar a ordem.
  z *= 0.35 + 0.65 * (m.n / (m.n + 25));
  return Math.min(0.95, Math.max(0.05, sig1(z)));
}
export const themesOf = (m) => Object.entries(m.w).filter(([k, v]) => k.startsWith('t:') && v > 0.12).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k.slice(2));
