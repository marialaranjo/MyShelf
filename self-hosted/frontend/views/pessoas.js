// Empréstimos por pessoa: o separador «Pessoas» do Resumo, a janela com o histórico de cada
// uma e os nomes sugeridos ao emprestar. As regras estão em lib/emprestimos.js.
// Usa do app.js, quando corre (nunca ao carregar): STATE, $, fmtDate e openSheet.
import { html } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { historicoPorPessoa, nomeConhecido } from '../lib/emprestimos.js';

const pessoas = () => historicoPorPessoa(STATE.loans, STATE.books, new Date().toISOString().slice(0, 10));
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export const contarPessoas = () => pessoas().length;

export function pessoasHtml() {
  const lista = pessoas();
  if (!lista.length) return html`<div class="board-empty">Ainda não emprestaste nenhum livro.</div>`;
  return html`<div class="note"><ul class="pes-lista">${lista.map(p => html`<li><button type="button" class="pes" data-action="verPessoa" data-arg="${p.chave}">
      <span class="pes-nome">${p.nome}</span>
      <span class="pes-num">${plural(p.itens.length, 'empréstimo', 'empréstimos')}${p.fora ? `, ${p.fora} por devolver` : ''}</span>
      ${p.atrasados ? html`<span class="loan-pill pill-late">${p.atrasados} em atraso</span>` : ''}
    </button></li>`)}</ul></div>`;
}

const data = iso => iso ? fmtDate(iso) : 'sem data';
function itemHtml(i) {
  const dias = plural(i.dias, 'dia', 'dias');
  const [cls, txt] = { atraso: ['pill-late', `${dias} de atraso`], fora: ['pill-on', 'Em curso'], devolvido: ['pill-back', i.dias ? `Devolvido ${dias} depois` : 'Devolvido'] }[i.estado];
  return html`<li class="pes-item">
      <div class="pes-livro">${i.livro ? i.livro.title || 'Sem título' : 'Livro já apagado da estante'}</div>
      ${i.livro?.author ? html`<div class="pes-autor">${i.livro.author}</div>` : ''}
      <div class="pes-datas">Saiu: ${data(i.saiu)}. ${i.estado === 'devolvido' ? `Voltou: ${data(i.voltou)}.` : `Devolução prevista: ${data(i.prevista)}.`}</div>
      <span class="loan-pill ${cls}">${txt}</span>
    </li>`;
}
function verPessoa(chave) {
  const p = pessoas().find(x => x.chave === chave); if (!p) return;
  const resumo = [plural(p.itens.length, 'empréstimo', 'empréstimos'), p.fora && `${p.fora} por devolver`, p.tarde && `${plural(p.tarde, 'devolvido', 'devolvidos')} depois da data`].filter(Boolean).join(' · ');
  openSheet(String(html`
    <h2 class="edit-head">${p.nome}</h2>
    <p class="lend-book">${resumo}</p>
    <ul class="pes-hist">${p.itens.map(itemHtml)}</ul>
    <div class="edit-actions"><button type="button" class="btn-edit" id="pes-fechar" data-action="closeModal">Fechar</button></div>`), 'pes-fechar');
}

// Ao emprestar: quem levou livros há menos tempo aparece por baixo do campo, e um toque escreve
// o nome. São botões, como nas etiquetas, e não um <datalist>: com ele, nos testes do
// iPhone (WebKit), o Enter deixava de enviar o formulário quando o nome já existia.
const SUGESTOES = 8;
function nomesSugeridos() {
  const nomes = pessoas().sort((a, b) => b.itens[0].saiu.localeCompare(a.itens[0].saiu)).slice(0, SUGESTOES).map(p => p.nome);
  return nomes.length ? html`<div class="etq-lista pes-sug" role="group" aria-label="Nomes já usados">${nomes.map(n => html`<button type="button" class="etq" data-action="escolherPessoa" data-arg="${n}">${n}</button>`)}</div>` : '';
}
function escolherPessoa(nome) { const campo = $('ln-who'); if (campo) { campo.value = nome; campo.focus(); } }
const nomeDaPessoa = nome => nomeConhecido(nome, pessoas());

registar({ verPessoa: ({ arg }) => verPessoa(arg), escolherPessoa: ({ arg }) => escolherPessoa(arg) });
// Chamados pelo app.js (formulário de emprestar).
Object.assign(window, { nomesSugeridos, nomeDaPessoa });
