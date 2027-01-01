// Localização de um livro dentro da coleção: estante e prateleira. Funções puras (sem
// DOM, sem rede, sem estado, sem imports). Testadas diretamente pelo scripts/validate.js.
//
// Guardam-se as duas num só campo de texto, o «location» que a base de dados já tinha
// («Sala · 2»), por isso não é preciso migração. Só a prateleira: «· 2».

export function juntarLocal(estante, prateleira) {
  const limpar = v => String(v || '').replace(/·/g, '-').replace(/\s+/g, ' ').trim();   // o «·» separa as duas partes
  const e = limpar(estante), p = limpar(prateleira);
  return p ? `${e} · ${p}`.trim() : e;
}
export function separarLocal(location) {
  const t = String(location || ''), i = t.indexOf('·');
  return i < 0 ? { estante: t.trim(), prateleira: '' } : { estante: t.slice(0, i).trim(), prateleira: t.slice(i + 1).trim() };
}
// Só um número ou uma letra não se percebe sozinho: «2» → «Prateleira 2». «Sala» fica «Sala».
const comNome = (nome, v) => /^(\d+|\p{L})$/u.test(v) ? `${nome} ${v}` : v;
export const nomeEstante = v => comNome('Estante', v);
export const nomePrateleira = v => comNome('Prateleira', v);
export function textoLocal(location) {
  const { estante, prateleira } = separarLocal(location);
  return [nomeEstante(estante), nomePrateleira(prateleira)].filter(Boolean).join(' · ');
}

// Para comparar: sem acentos, maiúsculas nem pontuação («Escritório» = «escritorio»).
export const chaveLocal = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Pesquisa: o texto tem de começar numa palavra («estante 1» encontra «Estante 1 · Prateleira 2»).
export function localCorresponde(location, pesquisa) {
  const q = chaveLocal(pesquisa);
  return !!q && (' ' + chaveLocal(textoLocal(location))).includes(' ' + q);
}

// Filtro. Um valor é [coleção], [coleção, estante] ou [coleção, estante, prateleira], em
// JSON e já com as chaves de comparação; SEM_LOCAL são os livros ainda por arrumar.
// A coleção faz parte do valor: a «Estante 1» de casa não é a do escritório.
export const SEM_LOCAL = 'sem';
export function noLocal(livro, valor) {
  if (!valor) return true;
  if (valor === SEM_LOCAL) return !livro.location;
  const [colecao, estante, prateleira] = JSON.parse(valor);
  const l = separarLocal(livro.location);
  return !!livro.location && (livro.library || '') === colecao && chaveLocal(l.estante) === estante
    && (prateleira === undefined || chaveLocal(l.prateleira) === prateleira);
}
// As estantes e prateleiras que existem nos livros dados, por ordem, com o número de livros:
// [{ colecao, valor, nome, n, prateleiras: [{ valor, nome, n }] }]
export function locaisDosLivros(livros) {
  const estantes = new Map();
  for (const b of livros) {
    if (!b.location) continue;
    const { estante, prateleira } = separarLocal(b.location), colecao = b.library || '';
    const valor = JSON.stringify([colecao, chaveLocal(estante)]);
    if (!estantes.has(valor)) estantes.set(valor, { colecao, valor, nome: nomeEstante(estante) || 'Sem estante', n: 0, prateleiras: new Map() });
    const e = estantes.get(valor); e.n++;
    if (!prateleira) continue;
    const vp = JSON.stringify([colecao, chaveLocal(estante), chaveLocal(prateleira)]);
    if (!e.prateleiras.has(vp)) e.prateleiras.set(vp, { valor: vp, nome: nomePrateleira(prateleira), n: 0 });
    e.prateleiras.get(vp).n++;
  }
  const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt', { sensitivity: 'base', numeric: true });
  return [...estantes.values()].map(e => ({ ...e, prateleiras: [...e.prateleiras.values()].sort(porNome) })).sort(porNome);
}
