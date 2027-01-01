// Anular uma importação: enquanto se importa, anota-se o que foi criado e mudado; depois, em
// «Importar», cada importação recente pode ser desfeita, com o plano à vista antes de gravar.
// As anotações ficam neste browser, por conta, e só as das últimas importações.
// Usa do app.js, quando corre: STATE, DB, $, byId, offKey, openImport, closeModal, loadAll,
// rerender, showToast e unsavedChanges.
import { html } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { registarFalha, guardarLocal, lerLocal } from '../lib/avisos.js';
import { NOMES_CAMPOS, anotarNovo, anotarMudanca, trocarIds, planoAnular } from '../lib/importacoes.js';

const MAXIMO = 5;
const chave = () => offKey('importacoes');
function guardadas() {
  try { const l = JSON.parse(lerLocal(chave(), '[]')); return Array.isArray(l) ? l : []; }
  catch (e) { registarFalha('ler as importações', e); return []; }
}
// Se o browser não tiver espaço, esquece as mais antigas antes de desistir.
function escrever(lista) {
  do { if (guardarLocal(chave(), JSON.stringify(lista))) return true; lista = lista.slice(0, -1); } while (lista.length);
  return false;
}
const esquecer = id => escrever(guardadas().filter(x => x.id !== id));

// ── Durante a importação ───────────────────────────────────────────────────
// Grava como o DB, mas anota. Guarda a cada passo: se a página se fechar a meio, o que já
// entrou também se pode anular.
let aberta = null;
export function iniciarImportacao(fonte) {
  const imp = aberta = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), em: new Date().toISOString(), fonte, novos: [], mudados: [] };
  let anotada = true;
  const guardar = () => { anotada = escrever([imp, ...guardadas().filter(x => x.id !== imp.id)].slice(0, MAXIMO)); };
  return {
    async livro(d) {
      const r = await DB.addBook(d);
      // ISBN que já existia: não se criou um livro, somou-se um exemplar.
      if (r._merged) anotarMudanca(imp, { quantity: r.quantity - (d.quantity || 1) }, byId(r.id) || r);
      else anotarNovo(imp, 'books', byId(r.id) || r);
      guardar();
    },
    async desejo(d) { const r = await DB.addWish(d); anotarNovo(imp, 'wishlist', STATE.wish.find(w => w.id === r.id) || r); guardar(); },
    async completar(id, m) {
      const b = byId(id), antes = Object.fromEntries(Object.keys(m).map(k => [k, b[k]]));
      await DB.updateBook(id, m);
      anotarMudanca(imp, antes, byId(id)); guardar();
    },
    // Para juntar ao aviso final.
    fim() {
      aberta = null;
      if (!imp.novos.length && !imp.mudados.length) return '';
      return anotada ? ' · podes anular em «Importar»' : ' · sem espaço neste browser para a poder anular';
    },
  };
}
// Chamada pelo app.js quando a fila feita sem rede chega ao servidor.
function trocarIdsImportacoes(ids) {
  if (!Object.keys(ids).length) return;
  if (aberta) trocarIds(aberta, ids);
  const l = guardadas(); if (!l.length) return;
  l.forEach(x => trocarIds(x, ids)); escrever(l);
}

// ── Depois ─────────────────────────────────────────────────────────────────
const quando = iso => new Date(iso).toLocaleString('pt-PT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const conta = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
// Bloco para o topo da janela «Importar». Vazio se não houver nada para anular.
export function importacoesRecentes() {
  const l = guardadas(); if (!l.length) return '';
  return html`<div class="ext-plan"><h3 class="scan-label">Importações recentes</h3>
    ${l.map(x => html`<div class="ext-grp imp-rec"><span><strong>${x.fonte}</strong>, ${quando(x.em)}<br>
      ${[x.novos.length && conta(x.novos.length, 'novo', 'novos'), x.mudados.length && conta(x.mudados.length, 'alterado', 'alterados')].filter(Boolean).join(' · ')}</span>
      <button type="button" class="btn-lend" data-action="openUndoImport" data-id="${x.id}" aria-label="Anular a importação de ${x.fonte}, ${quando(x.em)}">Anular…</button></div>`)}
  </div>`;
}
const plano = imp => planoAnular(imp, { books: STATE.books, wishlist: STATE.wish, loans: STATE.loans, sessions: STATE.sessions });
const lista = (itens, nota) => html`<details class="ext-det"><summary>Ver a lista</summary><ul>${itens.slice(0, 60).map(x => html`<li>${x.reg.title}${x.reg.author ? ` — ${x.reg.author}` : ''}${nota ? html` <span class="ext-m">${nota(x)}</span>` : ''}</li>`)}${itens.length > 60 ? html`<li>… e mais ${itens.length - 60}</li>` : ''}</ul></details>`;
const nomes = campos => campos.map(k => NOMES_CAMPOS[k] || k).join(', ');

async function openUndoImport(id) {
  await loadAll();   // o que mudou noutro aparelho também conta
  const imp = guardadas().find(x => x.id === id); if (!imp) return;
  const { sair, mexidos, repor } = plano(imp);
  const livros = sair.filter(x => x.c === 'books'), desejos = sair.filter(x => x.c === 'wishlist');
  const voltam = repor.filter(x => Object.keys(x.dados).length), ficam = repor.filter(x => x.ficam.length);
  const nada = !sair.length && !mexidos.length && !voltam.length;
  if (nada) esquecer(id);
  $('modal-body').innerHTML = String(html`
    <h2 class="edit-head" id="undo-head" tabindex="-1">Anular importação</h2>
    <p class="split-intro">${imp.fonte}, ${quando(imp.em)}.${nada ? ' Já não há nada para anular.' : ''}</p>
    <div class="ext-plan">
      ${mexidos.length ? html`<div class="ext-grp"><fieldset class="ext-fs"><legend>Mexeste depois em <strong>${mexidos.length}</strong> dos que entraram</legend>
        <label class="ext-opt"><input type="radio" name="undo-mexidos" value="ficam" checked><span>${mexidos.length === 1 ? 'Fica como está' : 'Ficam como estão'}</span></label>
        <label class="ext-opt"><input type="radio" name="undo-mexidos" value="saem"><span>${mexidos.length === 1 ? 'Sai' : 'Saem'} também, e perde-se o que acrescentaste</span></label></fieldset>${lista(mexidos)}</div>` : ''}
      ${livros.length ? html`<div class="ext-grp"><p><strong>${conta(livros.length, 'livro novo sai', 'livros novos saem')}</strong> do catálogo.</p>${lista(livros)}</div>` : ''}
      ${desejos.length ? html`<div class="ext-grp"><p><strong>${conta(desejos.length, 'desejo sai', 'desejos saem')}</strong> da Wishlist.</p>${lista(desejos)}</div>` : ''}
      ${voltam.length ? html`<div class="ext-grp"><p><strong>${conta(voltam.length, 'livro que já tinhas volta', 'livros que já tinhas voltam')}</strong> ao que ${voltam.length === 1 ? 'era' : 'eram'}.</p>${lista(voltam, x => `(${nomes(Object.keys(x.dados))})`)}</div>` : ''}
      ${ficam.length ? html`<div class="ext-grp"><p>Em <strong>${conta(ficam.length, 'livro que já tinhas', 'livros que já tinhas')}</strong> mudaste depois alguns destes dados. Fica o que puseste.</p>${lista(ficam, x => `(${nomes(x.ficam)})`)}</div>` : ''}
    </div>
    <div class="edit-actions">
      ${nada ? '' : html`<button type="button" class="btn-edit" id="undo-go" data-action="undoImport" data-id="${id}">Anular</button>`}
      <button type="button" class="btn-lend" data-action="openImport">Voltar</button>
    </div>`);
  $('undo-head').focus();
}

async function undoImport(id) {
  const btn = $('undo-go'), imp = guardadas().find(x => x.id === id);
  if (!imp || !btn || btn.disabled) return;
  btn.disabled = true;
  const tirarMexidos = (document.querySelector('[name="undo-mexidos"]:checked') || {}).value === 'saem';
  const { sair, mexidos, repor } = plano(imp);
  const tarefas = [
    ...[...sair, ...(tirarMexidos ? mexidos : [])].map(x => ({ id: x.id, fazer: () => x.c === 'books' ? DB.deleteBook(x.id) : DB.deleteWish(x.id) })),
    ...repor.filter(x => Object.keys(x.dados).length).map(x => ({ id: x.id, fazer: () => DB.updateBook(x.id, x.dados) })),
  ];
  const falhou = new Set(); let feitos = 0;
  for (const t of tarefas) {
    try { await t.fazer(); } catch (e) { falhou.add(t.id); registarFalha('anular importação', e); }
    btn.textContent = `A anular… ${++feitos} de ${tarefas.length}`;
  }
  // Fica só o que falhou, para se poder tentar outra vez.
  if (falhou.size) {
    for (const k of ['novos', 'mudados']) imp[k] = imp[k].filter(x => falhou.has(x.id));
    escrever(guardadas().map(x => x.id === id ? imp : x));
  } else esquecer(id);
  unsavedChanges = true; await loadAll(); closeModal(); rerender();
  const ficaram = tirarMexidos ? 0 : mexidos.length;
  showToast(falhou.size ? `${conta(falhou.size, 'alteração falhou', 'alterações falharam')}: podes tentar outra vez em «Importar»`
    : `Importação anulada${ficaram ? ` · ${conta(ficaram, 'ficou', 'ficaram')} como ${ficaram === 1 ? 'estava' : 'estavam'}` : ''}`);
}

registar({
  openUndoImport: ({ id }) => openUndoImport(id),
  undoImport: ({ id }) => undoImport(id),
});
Object.assign(window, { trocarIdsImportacoes });
