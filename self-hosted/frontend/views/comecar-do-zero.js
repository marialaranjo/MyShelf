// «Começar do zero»: apaga tudo o que é desta conta (livros, Wishlist, empréstimos, coleções,
// link público e meta de leitura) e a cópia deste aparelho. A conta, o acesso e os dados das
// outras pessoas ficam: o servidor só deixa cada pessoa ler e apagar os seus registos.
// Fala diretamente com o servidor (PB) e não com o DB: sem rede, nada pode ir para a fila.
// Usa do app.js, quando corre: STATE, AUTH, PB, PBError, PB_URL, $, usePocketBase, offKey, outboxWrite,
// pendingCount, readingState, stopReadingSession, isNetworkError, apagarCapas, loadAll, openPanel, closeModal,
// closeAccountMenu, rerender, showToast e unsavedChanges.
import { html } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { registarFalha } from '../lib/avisos.js';
import { descreverCopia } from '../lib/copias.js';

// Por esta ordem: primeiro o que aponta para os livros. Uma coleção nova com dados de cada
// pessoa tem de entrar aqui.
const COLECOES = ['loans', 'reading_sessions', 'books', 'wishlist', 'libraries', 'shares'];
const NOMES = {
  books: ['livro', 'livros'], wishlist: ['desejo', 'desejos'], loans: ['empréstimo', 'empréstimos'],
  reading_sessions: ['sessão de leitura', 'sessões de leitura'],
  libraries: ['coleção', 'coleções'], shares: ['link público', 'links públicos'],
};
const PALAVRA = 'APAGAR';
let aApagar = false;

const conta = (n, [um, varios]) => `${n} ${n === 1 ? um : varios}`;
async function meus(coll) {
  try { return (await PB.getAll(coll)).filter(r => r.owner === AUTH.user.id); }
  catch (e) { if (e instanceof PBError && e.status === 404) return []; throw e; }   // o servidor ainda não tem esta coleção
}
async function lerTudo() {
  const listas = await Promise.all(COLECOES.map(meus));
  return Object.fromEntries(COLECOES.map((c, i) => [c, listas[i]]));
}
// Só quem administra a app pode saber a data; para os outros não aparece nada.
async function dataDaCopia() {
  try {
    const r = await fetch(`${PB_URL}/api/copia-seguranca`, { headers: AUTH.authHeader(), signal: AbortSignal.timeout(8000) });
    if (!r.ok) return '';
    const { ultima } = await r.json();
    return ultima ? html`Última cópia no servidor: <strong>${descreverCopia(ultima).texto}</strong>. Restaurá-la repõe os dados de todas as pessoas.` : html`<strong>Ainda não há nenhuma cópia no servidor.</strong>`;
  } catch (e) { registarFalha('data da última cópia', e); return ''; }
}
const erro = e => isNetworkError(e) ? 'Não há ligação ao servidor. Tenta outra vez quando houver.' : 'O servidor não respondeu como devia. Tenta outra vez.';

async function abrir() {
  closeAccountMenu();
  if (!usePocketBase || !AUTH.user) return showToast('Só funciona com a sessão iniciada');
  let dados, copia;
  try { [dados, copia] = await Promise.all([lerTudo(), dataDaCopia()]); }
  catch (e) { registarFalha('começar do zero', e); return showToast(erro(e)); }
  const ha = COLECOES.filter(c => dados[c].length), n = pendingCount(), libs = dados.libraries.length;
  openPanel(String(html`
    <h2 class="edit-head" id="zero-head" tabindex="-1">Começar do zero</h2>
    <p class="split-intro">${ha.length ? html`Vais apagar da tua conta: <strong>${ha.map(c => conta(dados[c].length, NOMES[c])).join(', ')}</strong>, com as notas, as leituras e a meta.` : 'A tua conta já não tem livros nem desejos. Podes limpar o que resta neste aparelho.'}
      O teu acesso e os dados das outras pessoas ficam.</p>
    ${n ? html`<p class="split-intro"><strong>O que está por enviar neste aparelho também se perde.</strong></p>` : ''}
    <p class="split-intro">Usas a app noutro aparelho? Abre-a lá antes, com internet, para não ficar nada por enviar.</p>
    <p class="split-intro"><strong>Não se pode desfazer na app.</strong> Antes, descarrego um ficheiro com tudo, para consulta.
      ${copia}</p>
    ${libs ? html`<label class="ext-opt"><input type="checkbox" id="zero-libs"><span>Manter ${libs === 1 ? 'a minha coleção, vazia' : `as minhas ${libs} coleções, vazias`}</span></label>` : ''}
    <label class="scan-label" for="zero-palavra" style="margin-top:12px">Para confirmar, escreve ${PALAVRA}</label>
    <input id="zero-palavra" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" style="width:100%;min-height:48px;padding:10px 12px;font-size:1rem;border-radius:12px" data-oninput="zeroPalavra">
    <p id="zero-status" class="isbn-status" role="status"></p>
    <div class="edit-actions">
      <button type="button" class="btn-delete" id="zero-go" data-action="zeroApagar" disabled>Apagar tudo</button>
      <button type="button" class="btn-lend" data-action="closeModal">Cancelar</button>
    </div>`));
  $('zero-head').focus();
}
const confirmado = () => ($('zero-palavra')?.value || '').trim().toUpperCase() === PALAVRA;

function descarregar(dados) {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 4, exported: new Date().toISOString(), books: dados.books, libs: dados.libraries, wish: dados.wishlist, loans: dados.loans, sessions: dados.reading_sessions, readingGoal: AUTH.user.readingGoal || 0 }, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `biblioteca_antes-de-apagar_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
// O que este browser guarda da conta: cópia de leitura, fila por enviar, importações, listas
// auxiliares. Ficam a sessão e as preferências (ambiente, verificações da administração).
async function limparAparelho() {
  const pre = offKey('');
  Object.keys(localStorage).filter(k => k.startsWith(pre)).forEach(k => localStorage.removeItem(k));
  ['readingState', 'readingGoal', 'wishCoverOk', 'books', 'libs', 'wish', 'loans', 'sessions'].forEach(k => localStorage.removeItem(k));
  await apagarCapas();
}
async function apagarMeta() {
  if (AUTH.user.readingGoal) AUTH.user = { ...AUTH.user, ...await PB.update('users', AUTH.user.id, { readingGoal: 0 }) };
}

async function apagar() {
  if (aApagar || !confirmado()) return;
  const manter = !!$('zero-libs')?.checked, alvo = COLECOES.filter(c => !(manter && c === 'libraries'));
  const estado = t => { const el = $('zero-status'); if (el) el.textContent = t; };
  aApagar = true; $('zero-go').disabled = true; estado('A preparar…');
  let feitos = 0;
  try {
    const dados = await lerTudo();          // o que está agora no servidor, e não o que o ecrã mostrava
    descarregar(dados);
    if (readingState.active) await stopReadingSession(false);
    outboxWrite([]);                        // nada do que estava por enviar volta a criar livros
    let falta = alvo.flatMap(c => dados[c].map(r => [c, r.id]));
    // Um envio que já ia a caminho pode chegar a meio: volta a ler até não sobrar nada.
    for (let volta = 0; falta.length && volta < 3; volta++) {
      const total = feitos + falta.length;
      for (const [c, id] of falta) { await PB.remove(c, id); estado(`A apagar… ${++feitos} de ${total}`); }
      const depois = await lerTudo();
      falta = alvo.flatMap(c => depois[c].map(r => [c, r.id]));
    }
    if (falta.length) throw new Error('ainda há registos no servidor');
    await apagarMeta();
    await limparAparelho();
  } catch (e) {
    registarFalha('começar do zero', e);
    aApagar = false; await loadAll(); rerender();
    estado(`${feitos ? `Ficou a meio: ${feitos === 1 ? 'saiu 1 registo' : `saíram ${feitos} registos`}. ` : 'Nada foi apagado no servidor. '}${erro(e)}`);
    if ($('zero-go')) $('zero-go').disabled = !confirmado();
    return;
  }
  aApagar = false; unsavedChanges = false;
  await loadAll(); closeModal(); rerender();
  showToast('A tua conta está a zero');
}

registar({
  openComecarDoZero: () => abrir(),
  zeroApagar: () => apagar(),
  'input:zeroPalavra': () => { $('zero-go').disabled = aApagar || !confirmado(); },
});
