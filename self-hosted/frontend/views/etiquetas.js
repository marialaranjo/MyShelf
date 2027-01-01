// Etiquetas: o campo dos formulários (editar, adicionar à mão, etiquetar vários), a linha na
// ficha e a lista de escolha que filtra o catálogo. As regras estão em lib/etiquetas.js.
// Usa do app.js, quando corre (nunca ao carregar): STATE e $.
import { html } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { chaveEtiqueta, limparEtiquetas, separarEtiquetas, etiquetasDosLivros } from '../lib/etiquetas.js';

const conhecidas = () => etiquetasDosLivros(STATE.books);
const SUGESTOES = 12;   // as mais usadas; as outras escrevem-se

// Campo de texto, com as etiquetas já usadas por baixo: um toque põe ou tira.
export function campoEtiquetas(prefixo, tags = [], rotulo = 'Etiquetas') {
  const atuais = limparEtiquetas(tags), chaves = new Set(atuais.map(chaveEtiqueta)), id = prefixo + '-etiquetas';
  const usadas = conhecidas().sort((a, b) => b.n - a.n).slice(0, SUGESTOES);
  return html`<div class="efield"><label for="${id}">${rotulo}</label><input id="${id}" type="text" autocomplete="off" autocapitalize="none" placeholder="Ex.: clínica, infantil" aria-describedby="${id}-dica" data-oninput="etiquetas" value="${atuais.join(', ')}">
        <p class="etq-dica" id="${id}-dica">Separa-as com vírgulas.</p>
        ${usadas.length ? html`<div class="etq-lista" role="group" aria-label="Etiquetas já usadas">${usadas.map(t => html`<button type="button" class="etq" data-action="alternarEtiqueta" data-id="${id}" data-arg="${t.nome}" aria-pressed="${chaves.has(t.chave)}">${t.nome}</button>`)}</div>` : ''}</div>`;
}
export const lerCampoEtiquetas = prefixo => separarEtiquetas($(prefixo + '-etiquetas')?.value, conhecidas().map(t => t.nome));

// Os botões mostram sempre o que está escrito no campo.
function marcarBotoes(campo) {
  const chaves = new Set(separarEtiquetas(campo.value).map(chaveEtiqueta));
  campo.closest('.efield').querySelectorAll('.etq').forEach(b => b.setAttribute('aria-pressed', chaves.has(chaveEtiqueta(b.dataset.arg))));
}
function alternarEtiqueta(id, nome) {
  const campo = $(id); if (!campo) return;
  const k = chaveEtiqueta(nome), atuais = separarEtiquetas(campo.value), sem = atuais.filter(t => chaveEtiqueta(t) !== k);
  campo.value = (sem.length < atuais.length ? sem : [...atuais, nome]).join(', ');
  marcarBotoes(campo);
}

// Na ficha: cada etiqueta é um botão que mostra todos os livros com ela.
export function etiquetasDaFicha(tags) {
  const lista = limparEtiquetas(tags); if (!lista.length) return '';
  return html`<div class="etq-lista etq-ficha" role="group" aria-label="Etiquetas">${lista.map(t => html`<button type="button" class="etq" data-action="verEtiqueta" data-arg="${chaveEtiqueta(t)}" title="Ver os livros com esta etiqueta">${t}</button>`)}</div>`;
}

// Nome do que está filtrado, para o título. '' se já nenhum livro a tiver.
export const nomeEtiqueta = chave => conhecidas().find(t => t.chave === chave)?.nome || '';
// Só aparece depois de o primeiro livro ter etiquetas. `colecao`: conta só os livros dessa coleção.
export function filtroEtiquetaHtml(chave, colecao) {
  const todas = conhecidas(); if (!todas.length) return '';
  const aqui = new Map((colecao === null ? todas : etiquetasDosLivros(STATE.books.filter(b => b.library === colecao))).map(t => [t.chave, t.n]));
  return html`<div class="cat-group"><label class="cat-label" for="cat-etiqueta">Etiqueta</label>
      <select id="cat-etiqueta" class="cat-select cat-local"><option value="">Todas</option>
      ${todas.filter(t => aqui.has(t.chave) || t.chave === chave).map(t => html`<option value="${t.chave}" ${t.chave === chave ? 'selected' : ''}>${t.nome} (${aqui.get(t.chave) || 0})</option>`)}</select></div>`;
}

registar({
  alternarEtiqueta: ({ id, arg }) => alternarEtiqueta(id, arg),
  'input:etiquetas': ({ el }) => marcarBotoes(el),
});
// Chamados pelo app.js (ficha e editar livro).
Object.assign(window, { campoEtiquetas, lerCampoEtiquetas, etiquetasDaFicha });
