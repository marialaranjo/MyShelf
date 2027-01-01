// Usar a app sem internet: a faixa «Sem ligação», o painel «Por enviar» e o envio da fila
// quando a rede volta. A fila e a cópia de leitura estão no app.js («OFFLINE»).
// Usa do app.js, quando corre: STATE, AUTH, PB, PBError, $, usePocketBase, lastSessionRefresh,
// currentView, unsavedChanges, isNetworkError, isTempId, newTempId, off*, outbox*, pendingCount,
// refreshSession, sessionExpired, checkAdmin, loadAll, rerender, openPanel, closeModal,
// askConfirm, showToast e trocarIdsImportacoes.
import { html } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { registarFalha } from '../lib/avisos.js';
import { CAMPO_NOME, agruparFila, chaveDaFila, tirarDaFila, trocarNaFila } from '../lib/fila.js';

const HORA = 60 * 60 * 1000;
let semLigacao = false;   // o último pedido não chegou ao servidor
let porLer = false;       // o que está no ecrã veio da cópia guardada
let aEnviar = false, aTentar = false;

const LISTA = { books: 'books', libraries: 'libs', wishlist: 'wish', loans: 'loans', reading_sessions: 'sessions' };
const registo = (coll, id) => (STATE[LISTA[coll]] || []).find(x => x.id === id) || offRead(offKey('cache_' + coll)).find(x => x.id === id);
const recusadas = () => offRead(offKey('refused'));
const grupos = ops => agruparFila(ops, registo);
const conta = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
// Emprestar um livro são duas gravações, mas para quem usa é uma alteração.
export const porEnviar = () => pendingCount() ? grupos(outboxRead()).length : 0;

// Ids provisórios de registos criados sem rede → ids que o servidor lhes deu (nesta visita).
const reais = new Map();
export const idReal = id => reais.get(id) || id;

// ── Faixa por baixo do cabeçalho ───────────────────────────────────────────
export function marcarLigacao(ok, daCopia = false) {
  if (daCopia) porLer = true;
  semLigacao = !ok; mostrarLigacao();
}
export function mostrarLigacao() {
  const faixa = $('rede-faixa'); if (!faixa) return;
  const n = porEnviar(), r = recusadas().length ? grupos(recusadas().map(x => x.op)).length : 0;
  const visivel = usePocketBase && !!AUTH.user && (semLigacao || n > 0 || r > 0);
  const partes = [
    semLigacao && 'Sem ligação',
    n ? conta(n, 'alteração por enviar', 'alterações por enviar') : semLigacao && 'estás a ver a cópia guardada neste aparelho',
    r && conta(r, 'alteração não aceite pelo servidor', 'alterações não aceites pelo servidor'),
  ].filter(Boolean);
  const texto = visivel ? partes.join(' · ') : '';
  faixa.hidden = !visivel;
  if ($('rede-texto').textContent !== texto) $('rede-texto').textContent = texto;
  $('rede-ver').hidden = !(n || r);
  if ($('pe-lista')) desenharPainel();
}

// ── Painel «Por enviar» ────────────────────────────────────────────────────
const quando = iso => iso ? new Date(iso).toLocaleString('pt-PT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
const linha = (g, botao) => html`<li class="ext-grp imp-rec"><span><strong>${g.titulo}</strong><br>${g.feito.join(' · ')}${g.em ? html`<br><span class="ext-m">${quando(g.em)}</span>` : ''}</span>${botao}</li>`;
function painelHtml() {
  const fila = grupos(outboxRead()), nao = grupos(recusadas().map(x => x.op));
  return html`
    <p class="split-intro">${aEnviar ? 'A enviar…' : !fila.length ? 'Não há nada por enviar.' : semLigacao
      ? 'Estão guardadas neste aparelho e são enviadas sozinhas quando a ligação voltar.' : 'Estão guardadas neste aparelho e são enviadas a seguir.'}</p>
    ${fila.length ? html`<ul class="ext-plan pe-ul">${fila.map(g => linha(g, html`<button type="button" class="btn-lend" data-action="descartarPorEnviar" data-arg="${g.chave}" aria-label="Descartar: ${g.titulo}" ${aEnviar ? 'disabled' : ''}>Descartar</button>`))}</ul>` : ''}
    ${nao.length ? html`<h3 class="scan-label">Não aceites pelo servidor</h3>
      <ul class="ext-plan pe-ul">${nao.map(g => linha(g, ''))}</ul>
      <div class="pe-nao"><button type="button" class="btn-lend" data-action="repetirRecusadas">Voltar a tentar estas</button>
        <button type="button" class="btn-lend" data-action="esquecerRecusadas">Esquecer</button></div>` : ''}
    <div class="edit-actions">
      ${fila.length ? html`<button type="button" class="btn-edit" id="pe-enviar" data-action="enviarAgora" ${aEnviar ? 'disabled' : ''}>Enviar agora</button>` : ''}
      <button type="button" class="btn-lend" data-action="closeModal">Fechar</button>
    </div>`;
}
function desenharPainel() {
  const caixa = $('pe-lista'), novo = String(painelHtml());
  if (caixa.dataset.html === novo) return;   // nada mudou: não mexe no foco
  const tinhaFoco = caixa.contains(document.activeElement);
  caixa.dataset.html = novo; caixa.innerHTML = novo;
  if (tinhaFoco) $('pe-head').focus();
}
function openPorEnviar() {
  openPanel('<h2 class="edit-head" id="pe-head" tabindex="-1">Por enviar</h2><div id="pe-lista"></div>');
  desenharPainel(); $('pe-head').focus();
}
async function descartar(chave) {
  const g = grupos(outboxRead()).find(x => x.chave === chave); if (!g || aEnviar) return;
  if (!await askConfirm(g.novo ? `«${g.titulo}» só existe neste aparelho. Se descartares, perde-se.` : `Descartar o que mudaste em «${g.titulo}»? Volta a ficar como está no servidor.`, { ok: 'Descartar', danger: true })) return;
  if (aEnviar) return showToast('Já está a ser enviada');
  outboxWrite(tirarDaFila(outboxRead(), chave, registo));
  await loadAll(); redesenhar(); mostrarLigacao();
}
async function enviarAgora() {
  await tentarLigar();
  if (semLigacao) showToast('Ainda não há ligação ao servidor');
}
async function repetirRecusadas() {
  outboxWrite(outboxRead().concat(recusadas().map(x => ({ ...x.op, n: newTempId() }))));
  offWrite(offKey('refused'), []); mostrarLigacao();
  await tentarLigar();
}
async function esquecerRecusadas() {
  if (!await askConfirm('Esquecer estas alterações? Não ficam guardadas em lado nenhum.', { ok: 'Esquecer', danger: true })) return;
  offWrite(offKey('refused'), []); mostrarLigacao();
}

// ── Voltar a ligar ─────────────────────────────────────────────────────────
// O ecrã «Adicionar» não se redesenha: perdia-se o que se estivesse a escrever.
function redesenhar() { if (currentView !== 'adicionar') rerender(); }
export async function tentarLigar() {
  if (!usePocketBase || !AUTH.user || aTentar) return;
  aTentar = true;
  try {
    const antiga = () => Date.now() - lastSessionRefresh > HORA;
    if (antiga()) {
      if (!await refreshSession()) { sessionExpired(); return; }
      if (antiga()) { marcarLigacao(false); return; }   // continua sem resposta
      checkAdmin();
    }
    if (porLer || semLigacao) { porLer = false; await loadAll(); redesenhar(); }
    await syncOfflineOutbox();
  } catch (e) { registarFalha('voltar a ligar', e); }
  finally { aTentar = false; mostrarLigacao(); }
}
window.addEventListener('online', tentarLigar);
window.addEventListener('offline', () => marcarLigacao(false));
const seFaltar = () => { if (document.visibilityState === 'visible' && (semLigacao || porLer || pendingCount())) tentarLigar(); };
document.addEventListener('visibilitychange', seFaltar);
setInterval(seFaltar, 60_000);   // o servidor pode voltar sem o aparelho ter perdido a rede

// ── Enviar a fila ──────────────────────────────────────────────────────────
// Uma operação de cada vez, sempre a primeira da fila guardada, que só sai de lá depois de o
// servidor responder: fechar a app a meio não repete nem perde, e o que se fizer entretanto
// entra no fim da fila.
export async function syncOfflineOutbox() {
  if (!usePocketBase || aEnviar || !AUTH.user || !lastSessionRefresh || !pendingCount()) return;
  aEnviar = true;
  const dono = offUid(), feitas = new Set(), enviados = new Set();
  let recusou = 0, ficou = 0;
  try {
    outboxWrite(outboxRead().map(o => o.n ? o : { n: newTempId(), ...o }));   // filas de versões antigas
    mostrarLigacao();
    for (let op; (op = outboxRead()[0]) && offUid() === dono;) {
      if (feitas.has(op.n)) break;   // o browser não deixou gravar a fila: não repete
      const chave = chaveDaFila(op, registo);
      let depois = resto => resto;
      try {
        if (op.type === 'add') {
          const r = await PB.create(op.coll, op.data);
          // Um empréstimo ou um livro feito sem rede pode apontar para este: passa a ter o id a sério.
          reais.set(op.tempId, r.id); trocarIdsImportacoes({ [op.tempId]: r.id });
          depois = resto => trocarNaFila(resto, v => v === op.tempId ? r.id : v);
          enviados.add(chave);
        } else {
          const dados = await resolverConflito(op, op.data || {});
          if (dados === null) ficou++;                       // ficou a versão do servidor
          else if (op.type === 'delete') { await PB.remove(op.coll, op.targetId); enviados.add(chave); }
          else {
            if (Object.keys(dados).length) {
              const r = await PB.update(op.coll, op.targetId, dados);
              // Outras alterações do mesmo registo partem desta versão (não são conflito).
              depois = resto => resto.map(o => o.coll === op.coll && o.targetId === op.targetId && o.base
                ? { ...o, base: { updated: r.updated, valores: Object.fromEntries(Object.entries(o.base.valores).map(([k, v]) => [k, k in r ? r[k] : v])) } } : o);
            }
            enviados.add(chave);
          }
        }
      } catch (e) {
        if (isNetworkError(e) || !AUTH.user) break;          // continua sem rede, ou a sessão acabou: tenta depois
        // Recusado pelo servidor, ou erro da app: repetir não resolve. Sai da fila, mas fica no painel.
        recusou++; registarFalha('alteração feita sem rede não aceite', e);
        const falhas = [op, ...(op.type === 'add' ? outboxRead().filter(o => o.data && o.data.book === op.tempId) : [])];
        offWrite(offKey('refused'), recusadas().concat(falhas.map(o => ({ op: o, erro: String(e && e.message || e), em: new Date().toISOString() }))).slice(-50));
        depois = resto => trocarNaFila(resto.filter(o => !falhas.some(f => f.n === o.n)), v => v === op.tempId ? '' : v);
      }
      feitas.add(op.n);
      outboxWrite(depois(outboxRead().filter(o => o.n !== op.n)));
      mostrarLigacao();
    }
  } finally { aEnviar = false; mostrarLigacao(); }
  const n = enviados.size;
  if (n) showToast(conta(n, 'alteração enviada', 'alterações enviadas') + ' para o servidor');
  else if (ficou) showToast('Ficou a versão do outro aparelho');
  if (recusou) showToast(recusou === 1 ? '1 alteração feita sem rede não foi aceite pelo servidor' : recusou + ' alterações feitas sem rede não foram aceites pelo servidor');
  if (n || ficou || recusou) { unsavedChanges = true; await loadAll(); redesenhar(); mostrarLigacao(); }
}
// Antes de enviar uma alteração feita sem rede, confirma que o registo no servidor
// não mudou entretanto. Devolve os dados a gravar, ou null se fica a versão do servidor.
// Campos mudados noutro aparelho que esta alteração não toca: não há conflito.
async function resolverConflito(op,data){
  if(!op.base||isTempId(op.targetId)) return data;     // fila antiga, ou registo criado sem rede
  let atual;
  try{ atual=await PB.get(op.coll,op.targetId); }
  catch(e){ if(e instanceof PBError&&e.status===404&&op.type==='delete') return {}; throw e; }   // já apagado: nada a fazer
  if(!atual.updated||atual.updated===op.base.updated) return data;
  const igual=(a,b)=>JSON.stringify(a==null?null:a)===JSON.stringify(b==null?null:b);
  const nome=atual.title||atual.name||'Este registo';
  if(op.type==='delete'){
    return await askConfirm(`«${nome}» foi alterado noutro aparelho enquanto estavas sem rede. Apagar mesmo assim?`,
      {ok:'Apagar',cancel:'Manter',danger:true})?{}:null;
  }
  const choque=Object.keys(data).filter(k=>!igual(atual[k],op.base.valores[k])&&!igual(atual[k],data[k]));
  if(!choque.length) return data;
  const mostrar=v=>v==null||String(v)===''?'(vazio)':typeof v==='boolean'?(v?'sim':'não'):`«${String(v).slice(0,80)}»`;
  const linhas=choque.map(k=>`${CAMPO_NOME[k]||k}: neste aparelho ${mostrar(data[k])}, no outro ${mostrar(atual[k])}`).join('\n');
  const minha=await askConfirm(`«${nome}» foi alterado noutro aparelho enquanto estavas sem rede.\n\n${linhas}\n\nQue versão fica?`,
    {ok:'Fica a deste aparelho',cancel:'Fica a do outro aparelho'});
  if(minha) return data;
  const resto={}; for(const k in data) if(!choque.includes(k)) resto[k]=data[k];   // o que não choca é enviado na mesma
  return Object.keys(resto).length?resto:null;
}

registar({
  openPorEnviar: () => openPorEnviar(),
  descartarPorEnviar: ({ arg }) => descartar(arg),
  enviarAgora: () => enviarAgora(),
  repetirRecusadas: () => repetirRecusadas(),
  esquecerRecusadas: () => esquecerRecusadas(),
});
Object.assign(window, { marcarLigacao, mostrarLigacao, porEnviar, idReal, tentarLigar, syncOfflineOutbox });
