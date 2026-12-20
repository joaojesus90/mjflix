// Temas que a app reconhece numa série. Quanto cada um pesa aprende-se com o uso e fica na base de dados, nunca aqui.
// words: palavras-chave do TMDB. test: o que procurar na descrição. why: o que dizer na sugestão.
export const THEMES = {
  quente: { label: 'Escaldantes', why: 'Pelo tema, promete aquecer a sala.', words: ['eroticism', 'sexuality', 'seduction', 'erotic thriller', 'open relationship', 'polyamory', 'infidelity', 'extramarital affair', 'sexual desire'],
    test: /\b(sexual\w*|erotic\w*|seduct\w*|seduc\w*|lust\w*|steamy|polyamor\w*|infidelity|(illicit|extramarital|passionate|secret|torrid|love) affairs?|(an|the) affair|(sexual|forbidden|carnal|hidden) desires?|open (marriage|relationship))\b/i, not: /\b(teen\w*|high school\w*|student\w*|adolescen\w*|boarding school|school|minors?|child\w*|abuse\w*|assault\w*|traffick\w*)\b/i },
  encontros: { label: 'Encontros e tentações', why: 'Mete casais, tentações e confusão.', words: ['dating show', 'dating', 'reality dating', 'matchmaking'], genre: 10764, test: /\b(dating|singles|couples?|matchmak\w*|temptations?)\b/i },
  mente: { label: 'Jogos mentais', why: 'É daquelas de estratégia e jogo mental.', words: ['mind game', 'strategy game', 'survival game', 'game of wits'], test: /\b(strateg\w*|mind games?|outwit\w*|survival game|game of wits)\b/i },
  acido: { label: 'Humor ácido', why: 'Tem humor com veneno.', words: ['dark comedy', 'satire', 'black humor'], test: /\b(satir\w*|dark comedy|darkly comic|black comedy)\b/i },
  comida: { label: 'Comida e vinho', why: 'Anda à volta de comida, convém ver de barriga cheia.', words: ['cooking', 'chef', 'restaurant', 'cooking competition', 'wine', 'gastronomy'], test: /\b(chefs?|cook\w*|kitchen|restaurants?|culinary|wine\w*|baker\w*)\b/i },
  viagens: { label: 'Viagens e sol', why: 'Dá vontade de marcar a próxima viagem.', words: ['travel', 'yacht', 'road trip', 'luxury hotel', 'resort', 'vacation'], test: /\b(yachts?|resorts?|vacation\w*|road trip|travel(s|ing|ers?)?|luxury hotel)\b/i },
  sombrio: { label: 'Suspense sombrio', why: 'É sombria, boa para ver de luz apagada.', words: ['psychological thriller', 'cult', 'haunted house', 'serial killer'], test: /\b(serial killer|cult|haunt\w*|sinister|psychological)\b/i },
  mundos: { label: 'Outros mundos', why: 'Passa-se num mundo que dá que pensar.', words: ['dystopia', 'time travel', 'parallel universe', 'post-apocalyptic future'], test: /\b(dystopia\w*|time travel\w*|parallel (universe|world|realit)\w*|alternate (reality|universe)|post-apocalyp\w*)\b/i },
};
export function tagsOf(text, genres) {
  return Object.entries(THEMES).filter(([, t]) => (!t.genre || genres.includes(t.genre)) && t.test.test(text) && !t.not?.test(text)).map(([k]) => k);
}
