// Estante e prateleira: os dois campos dos formulários (editar, adicionar à mão, mover
// vários) e a lista de escolha que filtra o catálogo. As regras estão em lib/local.js.
// Usa do app.js, quando corre (nunca ao carregar): STATE e $.
import { html } from '../lib/html.js';
import { juntarLocal, separarLocal, locaisDosLivros, textoLocal, SEM_LOCAL } from '../lib/local.js';

// Campos «Estante» e «Prateleira», com sugestões do que já foi escrito noutros livros.
export function camposLocal(prefixo, location = '') {
  const atual = separarLocal(location);
  const sugestoes = parte => [...new Set(STATE.books.map(b => separarLocal(b.location)[parte]).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt', { numeric: true })).map(v => html`<option value="${v}"></option>`);
  return html`<div class="efield-row">
        <div class="efield"><label for="${prefixo}-estante">Estante</label><input id="${prefixo}-estante" type="text" list="${prefixo}-estantes" maxlength="60" autocomplete="off" placeholder="Ex.: 1 ou Sala" value="${atual.estante}"><datalist id="${prefixo}-estantes">${sugestoes('estante')}</datalist></div>
        <div class="efield"><label for="${prefixo}-prateleira">Prateleira</label><input id="${prefixo}-prateleira" type="text" list="${prefixo}-prateleiras" maxlength="60" autocomplete="off" placeholder="Ex.: 2" value="${atual.prateleira}"><datalist id="${prefixo}-prateleiras">${sugestoes('prateleira')}</datalist></div>
      </div>`;
}
export const lerCamposLocal = prefixo => juntarLocal($(prefixo + '-estante')?.value, $(prefixo + '-prateleira')?.value);

const nomeColecao = id => { const l = STATE.libs.find(x => x.id === id); return l ? (l.icon ? l.icon + ' ' : '') + l.name : 'Sem coleção'; };
// Escolhas do filtro. `colecao`: só as dessa coleção (há um filtro de coleção ligado).
const escolhas = colecao => locaisDosLivros(colecao === null ? STATE.books : STATE.books.filter(b => b.library === colecao));
// Nome do que está filtrado, para o título. '' se essa estante já não existir.
export function nomeFiltroLocal(valor, colecao) {
  if (valor === SEM_LOCAL) return STATE.books.some(b => b.location) ? 'Por arrumar' : '';
  for (const e of escolhas(colecao)) {
    const nome = (colecao === null ? nomeColecao(e.colecao) + ' · ' : '') + e.nome;
    if (e.valor === valor) return nome;
    const p = e.prateleiras.find(x => x.valor === valor);
    if (p) return `${nome} · ${p.nome}`;
  }
  return '';
}
// Só aparece depois de o primeiro livro ter estante ou prateleira.
export function filtroLocalHtml(valor, colecao) {
  if (!STATE.books.some(b => b.location)) return '';
  const opcao = (v, texto) => html`<option value="${v}" ${v === valor ? 'selected' : ''}>${texto}</option>`;
  const grupos = new Map();
  for (const e of escolhas(colecao)) {
    if (!grupos.has(e.colecao)) grupos.set(e.colecao, []);
    grupos.get(e.colecao).push(opcao(e.valor, `${e.nome} (${e.n})`), ...e.prateleiras.map(p => opcao(p.valor, `${e.nome} · ${p.nome} (${p.n})`)));
  }
  return html`<div class="cat-group"><label class="cat-label" for="cat-local">Onde está</label>
      <select id="cat-local" class="cat-select cat-local">${opcao('', 'Em todo o lado')}${opcao(SEM_LOCAL, 'Por arrumar')}
      ${[...grupos].map(([id, ops]) => html`<optgroup label="${nomeColecao(id)}">${ops}</optgroup>`)}</select></div>`;
}
// Chamados pelo app.js (ficha e editar livro).
Object.assign(window, { camposLocal, lerCamposLocal, textoLocal });
