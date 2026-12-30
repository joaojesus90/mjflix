// Quão parecidos são dois títulos, pelo que partilham. Os traços raros contam mais:
// uma palavra-chave que só dois títulos têm diz mais do que uma que quase todos têm.
const W = { kw: 1, g: 0.6, mk: 3, st: 1.2, co: 0.8, saga: 5 };
export function traitsOf(d) {
  if (!d) return [];
  return [...new Set([
    ...(d.kw || []).map((x) => 'kw:' + x.toLowerCase()),
    ...(d.genres || []).map((g) => 'g:' + g),
    ...(d.makers || []).map((x) => 'mk:' + x),
    ...(d.stars || []).slice(0, 5).map((x) => 'st:' + x),
    ...(d.studio || []).map((x) => 'co:' + x),
    ...(d.coll ? ['saga:' + d.coll.id] : []),
  ])];
}
// Raridade de cada traço dentro de um conjunto de títulos.
export function rarity(sets) {
  const df = {}, n = sets.length;
  sets.forEach((s) => s.forEach((t) => { df[t] = (df[t] || 0) + 1; }));
  return (t) => Math.log(1 + (n + 1) / (1 + (df[t] || 0)));
}
export function likeness(a, b, idf) {
  const B = new Set(b), why = [];
  let s = 0;
  for (const t of a) if (B.has(t)) { const w = (W[t.split(':')[0]] || 0.5) * idf(t); s += w; why.push([t, w]); }
  return { s, why: why.sort((x, y) => y[1] - x[1]) };
}
// A frase que explica a semelhança, só quando há um traço forte e concreto.
export function traitReason(why, other, mov) {
  const mk = why.find(([t]) => t.startsWith('mk:')), st = why.find(([t]) => t.startsWith('st:'));
  if (mk) return `Do mesmo ${mov ? 'realizador' : 'criador'} de ${other.title}, ${mk[0].slice(3)}.`;
  if (st) return `Com ${st[0].slice(3)}, de ${other.title}.`;
  if (why.filter(([t]) => t.startsWith('kw:')).length >= 3) return `Tem muito em comum com ${other.title}.`;
  return '';
}
