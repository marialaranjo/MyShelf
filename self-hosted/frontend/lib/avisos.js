// Erros que não podem passar em silêncio. Regra: um catch nunca fica vazio.
//  · o que muda o resultado para quem usa a app diz-se no ecrã;
//  · o que não muda (uma preferência, uma fonte que falhou mas outra respondeu) fica na consola.
export function registarFalha(onde, e) { console.warn(`[${onde}]`, e); }

// Grava neste browser (preferências e listas auxiliares). Devolve false se o browser recusar
// (armazenamento cheio ou bloqueado).
export function guardarLocal(chave, valor) {
  try { localStorage.setItem(chave, valor); return true; }
  catch (e) { registarFalha('guardar neste browser: ' + chave, e); return false; }
}
export function lerLocal(chave, omissao = '') {
  try { return localStorage.getItem(chave) || omissao; }
  catch (e) { registarFalha('ler deste browser: ' + chave, e); return omissao; }
}

// Pesquisa sem resultado em que alguma fonte não respondeu: não é o mesmo que «não existe».
export class FontesError extends Error {
  constructor(fontes) {
    const nomes = [...new Set(fontes)];
    super(`${nomes.join(' e ').replace(/ e (?=.* e )/g, ', ')} ${nomes.length === 1 ? 'não respondeu' : 'não responderam'}. Confirma a ligação e tenta outra vez.`);
    this.name = 'FontesError'; this.fontes = nomes;
  }
}
// true = há resposta para ler; false = a fonte respondeu que não tem (404). Outro código
// (quota esgotada, servidor em baixo) é uma falha da fonte, não uma resposta.
export function temResposta(r) {
  if (r.ok) return true;
  if (r.status === 404) return false;
  throw new Error('HTTP ' + r.status);
}
