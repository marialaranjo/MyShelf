// Anular uma importação: o que cada uma criou e mudou, e o que se pode desfazer sem perder o
// que se escreveu depois. Funções puras (sem DOM, sem rede, sem estado, sem imports).
// Testadas pelo scripts/validate.js.
//
// Uma importação é { id, em, fonte, novos, mudados }:
//   novos   [{ c: 'books' | 'wishlist', id, m }]  — criados; m = marca de como ficaram
//   mudados [{ id, antes, depois }]               — livros que já existiam, só os campos mudados
export const NOMES_CAMPOS = { status: 'estado', rating: 'avaliação', finishedAt: 'data de leitura', pagesTotal: 'páginas', isbn: 'ISBN', publisher: 'editora', year: 'ano', quantity: 'exemplares' };

// O que uma pessoa pode mudar num registo. O resto (datas da base de dados, cor da capa,
// dados do Goodreads) muda sozinho ou volta a obter-se, e não conta como «mexido».
const CAMPOS = {
  books: ['title', 'author', 'isbn', 'publisher', 'year', 'edition', 'lang', 'library', 'location', 'type', 'status', 'rating', 'price', 'tags', 'notes', 'cover', 'pagesRead', 'pagesTotal', 'readingSessions', 'lent', 'lentTo', 'lentDate', 'goodreadsUrl', 'quantity', 'finishedAt'],
  wishlist: ['title', 'author', 'isbn', 'priority', 'url', 'notes', 'cover', 'status'],
};
// Vazio é vazio: a base de dados devolve '', 0, false, [] ou null onde a app não pôs nada.
const texto = v => { const s = v == null || v === false || v === 0 ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return s === '[]' || s === '{}' ? '' : s; };
const igual = (a, b) => texto(a) === texto(b);

// Marca curta (dois hash de 32 bits) do conteúdo de um registo: se mudar, alguém lhe mexeu.
export function marca(colecao, reg) {
  const s = CAMPOS[colecao].map(k => texto(reg[k])).join('\u0001');
  let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) + c | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export function anotarNovo(imp, c, reg) { imp.novos.push({ c, id: reg.id, m: marca(c, reg) }); }
// `antes` = os campos como estavam; `reg` = o livro como ficou. Um livro criado por esta mesma
// importação (repetido no ficheiro) continua a ser só um livro novo.
export function anotarMudanca(imp, antes, reg) {
  const novo = imp.novos.find(n => n.c === 'books' && n.id === reg.id);
  if (novo) { novo.m = marca('books', reg); return; }
  let x = imp.mudados.find(y => y.id === reg.id);
  if (!x) imp.mudados.push(x = { id: reg.id, antes: {}, depois: {} });
  for (const k of Object.keys(antes)) {
    if (!(k in x.antes)) x.antes[k] = antes[k] == null ? null : antes[k];
    x.depois[k] = reg[k] == null ? null : reg[k];
  }
}
// O que foi criado sem rede recebe outro id quando chega ao servidor.
export function trocarIds(imp, ids) {
  for (const x of [...imp.novos, ...imp.mudados]) if (ids[x.id]) x.id = ids[x.id];
}

// O que acontece ao anular, com os dados de agora:
//   sair    — novos em que ninguém mexeu;  mexidos — novos mudados, emprestados ou lidos depois
//   repor   — [{ id, reg, dados, ficam }]: dados a voltar atrás, e os campos mudados depois, que ficam
// O que entretanto foi apagado não aparece.
export function planoAnular(imp, { books, wishlist, loans = [], sessions = [] }) {
  const mapa = { books: new Map(books.map(b => [b.id, b])), wishlist: new Map(wishlist.map(w => [w.id, w])) };
  const usados = new Set([...loans, ...sessions].map(l => l.book));
  const plano = { sair: [], mexidos: [], repor: [] };
  for (const n of imp.novos) {
    const reg = mapa[n.c].get(n.id); if (!reg) continue;
    const mexido = marca(n.c, reg) !== n.m || (n.c === 'books' && usados.has(n.id));
    plano[mexido ? 'mexidos' : 'sair'].push({ c: n.c, id: n.id, reg });
  }
  for (const x of imp.mudados) {
    const reg = mapa.books.get(x.id); if (!reg) continue;
    const dados = {}, ficam = [];
    for (const k of Object.keys(x.antes)) {
      if (igual(reg[k], x.antes[k])) continue;                // já está como era
      if (igual(reg[k], x.depois[k])) dados[k] = x.antes[k]; else ficam.push(k);
    }
    if (Object.keys(dados).length || ficam.length) plano.repor.push({ id: x.id, reg, dados, ficam });
  }
  return plano;
}
