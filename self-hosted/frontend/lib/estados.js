// Estados de leitura de um livro. Um só sítio para os nomes, as cores e a ordem, para que
// um estado novo apareça em todos os ecrãs. Funções puras (sem DOM, sem rede, sem imports).
// Testadas pelo scripts/validate.js.
//
// `chave` é a que a app usa (b._shelf, filtros); `status` é o que fica gravado no campo
// «status», que é texto livre: um estado novo não precisa de migração. `cor` é o fim das
// classes pip-, mb-, bl- e bar- do index.html.
export const ESTADOS = [
  { chave: 'a-ler', status: 'a-ler', nome: 'A ler', plural: 'A ler', cor: 'lendo' },
  { chave: 'lido', status: 'lido', nome: 'Lido', plural: 'Lidos', cor: 'lido' },
  { chave: 'para-ler', status: 'nao-lido', nome: 'Para ler', plural: 'Para ler', cor: 'para' },
  { chave: 'desisti', status: 'desisti', nome: 'Desisti', plural: 'Desisti', cor: 'desisti' },
];
// O que não se conhece (vazio, ou de uma versão mais nova) conta como «Para ler».
export const estadoDoStatus = status => ESTADOS.find(e => e.status === status) || ESTADOS[2];
export const estadoDaChave = chave => ESTADOS.find(e => e.chave === chave) || ESTADOS[2];

// Prateleira exclusiva do Goodreads → status. A de desistências («Did Not Finish») só
// passou a ser oficial há pouco; antes, cada pessoa criava a sua, com o nome que quisesse. 'quero' = «Want to Read».
export function statusDoGoodreads(prateleira) {
  const p = String(prateleira || '').toLowerCase().replace(/[^a-z]+/g, '-');
  if (/^(did-not-finish|didn-t-finish|dnf|abandon|gave-up|desisti)/.test(p)) return 'desisti';
  return { read: 'lido', 'currently-reading': 'a-ler', 'to-read': 'quero' }[p] || 'nao-lido';
}
// Ao importar, o estado só avança: para ler → a ler → lido ou desisti. Estes dois são
// decisões tuas: um ficheiro antigo não troca um pelo outro nem volta atrás.
const AVANCO = { 'a-ler': 1, lido: 2, desisti: 2 };
export const estadoAvanca = (atual, novo) => (AVANCO[novo] || 0) > (AVANCO[atual] || 0);
