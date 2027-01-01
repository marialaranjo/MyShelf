// Fila do que se fez sem rede: como se mostra e o que acontece ao descartar uma parte.
// Funções puras (sem DOM, sem rede, sem estado, sem imports). Testadas pelo scripts/validate.js.
//
// Cada operação é { n, em, coll, type: 'add' | 'update' | 'delete', tempId | targetId, data, base }.
export const CAMPO_NOME = { title: 'Título', author: 'Autor', status: 'Estado', lent: 'Emprestado', lentTo: 'Emprestado a', notes: 'Notas', library: 'Biblioteca', location: 'Estante e prateleira', tags: 'Etiquetas', returned: 'Devolvido', priority: 'Prioridade', url: 'Link', pages: 'Páginas lidas' };
const OUTROS_NOMES = { rating: 'Avaliação', pagesTotal: 'Páginas', pagesRead: 'Páginas lidas', publisher: 'Editora', quantity: 'Exemplares', cover: 'Capa', isbn: 'ISBN', finishedAt: 'Data de leitura', readingSessions: 'Sessões de leitura', name: 'Nome', dueDate: 'Prazo' };
const NOVO = { books: 'Livro novo', wishlist: 'Desejo novo', libraries: 'Coleção nova' };
const TIPO = { books: 'Livro', wishlist: 'Desejo', libraries: 'Coleção', loans: 'Empréstimo', reading_sessions: 'Sessão de leitura' };
const idDe = op => op.tempId || op.targetId;

// Tudo o que mexe no mesmo livro (incluindo emprestar, devolver e ler) é uma só linha.
// `registo(coll, id)` devolve o registo como a app o conhece, ou undefined.
export function chaveDaFila(op, registo) {
  if (op.coll === 'loans' || op.coll === 'reading_sessions') {
    const livro = (op.data && op.data.book) || (registo(op.coll, idDe(op)) || {}).book;
    if (livro) return 'books:' + livro;
  }
  return `${op.coll}:${idDe(op)}`;
}

export function agruparFila(ops, registo) {
  const grupos = new Map();
  for (const op of ops) {
    const chave = chaveDaFila(op, registo);
    if (!grupos.has(chave)) grupos.set(chave, { chave, em: op.em || '', ops: [] });
    grupos.get(chave).ops.push(op);
  }
  return [...grupos.values()].map(g => {
    const corte = g.chave.indexOf(':'), coll = g.chave.slice(0, corte), id = g.chave.slice(corte + 1);
    const reg = registo(coll, id) || {}, feito = [], campos = new Set();
    const novo = g.ops.find(o => o.type === 'add' && o.coll === coll);
    const comEmprestimo = g.ops.some(o => o.coll === 'loans');
    for (const o of g.ops) {
      const d = o.data || {};
      if (o.coll === 'loans') feito.push(o.type === 'add' ? `Emprestado a ${d.who || '?'}` : d.returned ? 'Devolvido' : 'Empréstimo alterado');
      else if (o.coll === 'reading_sessions') feito.push(TIPO[o.coll]);
      else if (o.type === 'add') feito.push(NOVO[o.coll] || 'Novo');
      else if (o.type === 'delete') feito.push('Apagado');
      else for (const k of Object.keys(d)) if (!(comEmprestimo && /^lent/.test(k))) campos.add(CAMPO_NOME[k] || OUTROS_NOMES[k] || 'Outros dados');
    }
    if (campos.size) feito.push(`Mudou: ${[...campos].join(', ')}`);
    const mudado = g.ops.reduce((t, o) => (o.coll === coll && o.data && (o.data.title || o.data.name)) || t, '');
    return { ...g, coll, titulo: mudado || reg.title || reg.name || TIPO[coll] || 'Registo', feito: [...new Set(feito)], novo: !!novo };
  });
}

// Tira uma linha da fila. Se era uma coleção criada sem rede, o que apontava para ela fica sem coleção.
export function tirarDaFila(ops, chave, registo) {
  const saem = ops.filter(o => chaveDaFila(o, registo) === chave);
  const provisorios = new Set(saem.filter(o => o.type === 'add').map(o => o.tempId));
  return trocarNaFila(ops.filter(o => !saem.includes(o)), v => provisorios.has(v) ? '' : v);
}

// Aplica `troca` a cada valor de texto gravado (ids provisórios → ids do servidor).
export function trocarNaFila(ops, troca) {
  return ops.map(o => {
    const novo = { ...o };
    if (o.targetId) novo.targetId = troca(o.targetId);
    if (o.data) novo.data = Object.fromEntries(Object.entries(o.data).map(([k, v]) => [k, typeof v === 'string' ? troca(v) : v]));
    return novo;
  });
}
