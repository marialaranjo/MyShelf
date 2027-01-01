// Histórico de empréstimos por pessoa. Funções puras (sem DOM, sem rede, sem estado, sem
// imports). Testadas pelo scripts/validate.js.
//
// O histórico são os registos da coleção «loans» (um por empréstimo, também os devolvidos).
// Os livros emprestados antes de ela existir só têm lent/lentTo/lentDate: entram também.

// Para comparar: sem acentos, maiúsculas nem pontuação («INÊS» = «ines»). «Ana» e «Ana M.» são duas pessoas.
export const chavePessoa = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const diasEntre = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5) || 0;

// Um item por pessoa: { chave, nome, itens, fora, atrasados, tarde }. `hoje` é «aaaa-mm-dd».
//   itens: [{ livro, saiu, prevista, voltou, estado: 'fora'|'atraso'|'devolvido', dias }], do mais recente
//   para o mais antigo; `dias` são os de atraso (até hoje, ou até ao dia em que voltou).
//   tarde: quantos já devolveu depois da data.
// Primeiro quem tem livros em atraso, depois quem tem livros fora, depois por nome.
export function historicoPorPessoa(emprestimos, livros, hoje) {
  const porId = new Map(livros.map(b => [b.id, b]));
  const abertos = new Set(emprestimos.filter(l => !l.returned).map(l => l.book));
  const antigos = livros.filter(b => b.lent && !abertos.has(b.id)).map(b => ({ book: b.id, who: b.lentTo, lentDate: b.lentDate }));
  const pessoas = new Map();
  for (const l of [...emprestimos, ...antigos]) {
    const chave = chavePessoa(l.who); if (!chave) continue;
    const saiu = l.lentDate || '', prevista = l.dueDate || '', voltou = l.returned ? l.returnedDate || '' : '';
    const fim = l.returned ? voltou : hoje;
    let dias = prevista && fim ? Math.max(0, diasEntre(prevista, fim)) : 0;
    // Sem data prevista, conta como atrasado ao fim de 30 dias, como em «Ativos».
    if (!l.returned && !prevista && saiu) dias = Math.max(0, diasEntre(saiu, hoje) - 30);
    const estado = l.returned ? 'devolvido' : dias ? 'atraso' : 'fora';
    if (!pessoas.has(chave)) pessoas.set(chave, { chave, itens: [] });
    pessoas.get(chave).itens.push({ livro: porId.get(l.book) || null, quem: String(l.who).trim(), saiu, prevista, voltou, estado, dias });
  }
  const conta = (p, f) => p.itens.filter(f).length;
  return [...pessoas.values()].map(p => {
    p.itens.sort((a, b) => b.saiu.localeCompare(a.saiu));
    return { ...p, nome: p.itens[0].quem,   // como se escreveu da última vez
      fora: conta(p, i => i.estado !== 'devolvido'), atrasados: conta(p, i => i.estado === 'atraso'), tarde: conta(p, i => i.estado === 'devolvido' && i.dias) };
  }).sort((a, b) => b.atrasados - a.atrasados || b.fora - a.fora || a.nome.localeCompare(b.nome, 'pt', { sensitivity: 'base' }));
}

// Se a pessoa já existe, o nome fica escrito da mesma maneira, para «ines» e «Inês» não parecerem duas.
export const nomeConhecido = (nome, pessoas) => {
  const k = chavePessoa(nome);
  return pessoas.find(p => p.chave === k)?.nome || String(nome || '').trim();
};
