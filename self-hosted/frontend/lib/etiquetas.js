// Etiquetas dos livros: temas que atravessam as coleções («clínica», «infantil»). Funções
// puras (sem DOM, sem rede, sem estado, sem imports). Testadas pelo scripts/validate.js.
//
// Guardam-se como lista no campo «tags», que a base de dados já tinha: não é preciso migração.
// Nos formulários escrevem-se separadas por vírgulas.

// Para comparar: sem acentos, maiúsculas nem pontuação («Clínica» = «clinica»).
export const chaveEtiqueta = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();
// Limpa uma lista: sem vazias nem repetidas. Se a etiqueta já existe em `conhecidas`, fica
// escrita da mesma maneira, para «Clinica» e «clínica» não serem duas.
export function limparEtiquetas(lista, conhecidas = []) {
  const escrita = new Map(conhecidas.map(t => [chaveEtiqueta(t), t])), vistas = new Map();
  for (const t of Array.isArray(lista) ? lista : []) {
    const nome = String(t == null ? '' : t).replace(/^[\s#]+/, '').replace(/\s+/g, ' ').slice(0, 40).trim(), k = chaveEtiqueta(nome);
    if (k && !vistas.has(k)) vistas.set(k, escrita.get(k) || nome);
  }
  return [...vistas.values()];
}
export const separarEtiquetas = (texto, conhecidas) => limparEtiquetas(String(texto || '').split(/[,;\n]/), conhecidas);
export const temEtiqueta = (livro, chave) => limparEtiquetas(livro.tags).some(t => chaveEtiqueta(t) === chave);
// Pesquisa: o texto tem de começar numa palavra da etiqueta («inf» encontra «infantil»).
export function etiquetaCorresponde(tags, pesquisa) {
  const q = chaveEtiqueta(pesquisa);
  return !!q && limparEtiquetas(tags).some(t => (' ' + chaveEtiqueta(t)).includes(' ' + q));
}
// As etiquetas que existem nos livros dados, por ordem alfabética: [{ chave, nome, n }]
export function etiquetasDosLivros(livros) {
  const m = new Map();
  for (const b of livros) for (const nome of limparEtiquetas(b.tags)) {
    const chave = chaveEtiqueta(nome);
    if (m.has(chave)) m.get(chave).n++; else m.set(chave, { chave, nome, n: 1 });
  }
  return [...m.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt', { sensitivity: 'base', numeric: true }));
}
