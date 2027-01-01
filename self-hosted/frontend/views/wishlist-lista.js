// Wishlist: a barra «Vista · Prioridade · Autor» e a vista Lista (uma linha por desejo).
// Só desenha: o que está escolhido vive em wishlist.js e as regras em lib/desejos.js.
import { html, raw, safeUrl } from '../lib/html.js';
import { PRIORIDADES, SEM, chavePrioridade, autoresDosDesejos, filtrarDesejos } from '../lib/desejos.js';

// `todos`: os desejos do separador aberto. Cada filtro conta só o que o outro deixa passar.
export function controlosWishHtml(todos, { vista, prioridade, autor }) {
  const nPrio = p => filtrarDesejos(todos, { prioridade: p, autor }).length;
  const autores = autoresDosDesejos(filtrarDesejos(todos, { prioridade }));
  if (autor && !autores.some(a => a.chave === autor)) {   // escolhido, mas sem desejos aqui: continua à vista
    autores.unshift({ chave: autor, nome: autoresDosDesejos(STATE.wish).find(a => a.chave === autor)?.nome || autor, n: 0 });
  }
  const n = filtrarDesejos(todos, { prioridade, autor }).length;
  return html`<div class="cat-controls wish-controls">
    <div class="cat-group wish-vista" role="group" aria-label="Vista"><span class="cat-label">Vista</span><div class="cat-seg">${[['quadro', 'Quadro'], ['lista', 'Lista']].map(([v, l]) => html`<button type="button" aria-pressed="${v === vista}" data-action="setWishView" data-arg="${v}">${l}</button>`)}</div></div>
    <div class="cat-group"><label class="cat-label" for="wish-f-prio">Prioridade</label>
      <select id="wish-f-prio" class="cat-select"><option value="">Todas</option>
      ${[...PRIORIDADES, [SEM, 'Sem prioridade']].map(([v, l]) => html`<option value="${v}" ${v === prioridade ? 'selected' : ''}>${l} (${nPrio(v)})</option>`)}</select></div>
    <div class="cat-group"><label class="cat-label" for="wish-f-autor">Autor</label>
      <select id="wish-f-autor" class="cat-select"><option value="">Todos</option>
      ${autores.map(a => html`<option value="${a.chave}" ${a.chave === autor ? 'selected' : ''}>${a.nome} (${a.n})</option>`)}</select></div>
    ${prioridade || autor ? html`<p class="wish-n"><span>${n} de ${todos.length} ${todos.length === 1 ? 'desejo' : 'desejos'}</span> <button type="button" class="col-link" data-action="clearWishFilters">Limpar filtros</button></p>` : ''}
  </div>`;
}

// `selecao`: Set com os ids escolhidos em «Selecionar vários», ou null fora desse modo.
// `capaHtml`: a função que desenha a capa (já escapada), partilhada com o Quadro.
export function listaWishHtml(itens, { selecao, capaHtml }) {
  const linhas = itens.map((w, idx) => {
    const nome = w.title || 'Sem título', p = chavePrioridade(w.priority), url = safeUrl(w.url);
    const dentro = html`${raw(capaHtml(w))}
      <span class="bl-main"><span class="bl-t">${nome}</span><span class="bl-a">${w.author || 'Autor desconhecido'}</span></span>
      ${p === SEM ? '' : html`<span class="prio prio-${p}"><span class="sr-only">Prioridade </span>${PRIORIDADES.find(([v]) => v === p)[1]}</span>`}`;
    if (selecao) {
      const on = selecao.has(w.id);
      return html`<li><label class="bl-row wish-pick${on ? ' is-selected' : ''}" data-wish-id="${w.id}">
        <input type="checkbox" class="wish-check" data-wish-sel="${w.id}" data-idx="${idx}" ${on ? 'checked' : ''} aria-label="Selecionar ${nome}">${dentro}</label></li>`;
    }
    const avancar = { desejado: ['Comprei', `Comprei «${nome}»`], comprado: ['Arrumar', `Arrumar «${nome}» na estante`] }[w.status || 'desejado'];
    return html`<li class="wl-item" data-wish-id="${w.id}">
      <button type="button" class="bl-row" data-action="openWishEdit" data-id="${w.id}"><span class="sr-only">Editar </span>${dentro}</button>
      ${url ? html`<a class="wish-store" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="Ver na livraria: ${nome} (abre noutro separador)">Ver na livraria ↗</a>` : ''}
      ${avancar ? html`<button type="button" class="wish-advance" data-action="advanceWish" data-id="${w.id}" aria-label="${avancar[1]}">${avancar[0]}</button>` : ''}
    </li>`;
  });
  return html`<ul class="book-list wish-lista">${linhas}</ul>`;
}
