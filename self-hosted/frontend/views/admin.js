// ADMINISTRAÇÃO (Fase 5) — só para quem está na coleção "admins".
// Mesmo que alguém force esta vista, a PocketBase recusa: as regras das
// coleções invites/users/admins é que protegem os dados, não o frontend.
// Cópias de segurança e registos ficam no painel /_/ (precisam de superutilizador);
// daqui só se vê a data da última cópia (pb_hooks/copias.pb.js).
// Módulo ES (PR 11 do plano, ecrã a ecrã). Usa do app.js, quando corre (nunca ao
// carregar): STATE, PB, AUTH, $, setNav, showToast, askConfirm, usePocketBase e currentView.
import { escHtml, html } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { guardarLocal, lerLocal } from '../lib/avisos.js';
import { descreverCopia } from '../lib/copias.js';

let isAdmin=false, adminSec='geral';
const ADMIN={ users:[], invites:[], admins:[], health:null, copia:null, err:'' };
async function checkAdmin(){
  isAdmin=false;
  if(usePocketBase&&AUTH.user&&AUTH.user.id){
    try{ const d=await PB.req('GET',`admins/records?perPage=1&filter=${encodeURIComponent(`user="${AUTH.user.id}"`)}`); isAdmin=(d.items||[]).length>0; }catch(_){ isAdmin=false; }
  } else if(!usePocketBase){
    isAdmin=true;   // modo de demonstração: mostra a área com dados de exemplo
  }
  const it=$('am-admin'); if(it) it.hidden=!isAdmin;
}
function openAdmin(){
  closeAccountMenu();
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
  const fb=document.querySelector('.filter-bar'); if(fb) fb.style.display='none';
  currentView='admin'; renderAdmin(); loadAdminData(); loadCopia(); window.scrollTo({top:0});
}
function setAdminSec(s){ adminSec=s; renderAdmin(); }
async function loadAdminData(){
  ADMIN.err='';
  if(!usePocketBase){
    ADMIN.users=[{id:'u1',email:'leitora@exemplo.pt',name:'Leitora',created:'2026-06-16'},{id:'u2',email:'convidado1@exemplo.pt',name:'Convidado 1',created:'2026-07-02'}];
    ADMIN.invites=[{id:'i1',email:'leitora@exemplo.pt',suspended:false},{id:'i2',email:'convidado1@exemplo.pt',suspended:false},{id:'i3',email:'convidado2@exemplo.pt',suspended:false,note:'Convite de 10/11'}];
    ADMIN.admins=[{user:'u1'}];
  } else {
    try{
      const [u,i,a]=await Promise.all([PB.getAll('users'),PB.getAll('invites'),PB.getAll('admins')]);
      ADMIN.users=u; ADMIN.invites=i; ADMIN.admins=a;
    }catch(e){ ADMIN.err='Não foi possível ler os utilizadores. A migração 1700000080 já foi aplicada no servidor?'; }
  }
  if(currentView==='admin') renderAdmin();
  if(!ADMIN.health) runHealth();
}
async function loadCopia(){
  ADMIN.copia=null; if(currentView==='admin') renderAdmin();
  if(!usePocketBase) ADMIN.copia={ultima:new Date(Date.now()-2*864e5).toISOString()};
  else {
    try{
      const r=await fetch(`${PB_URL}/api/copia-seguranca`,{headers:AUTH.authHeader(),signal:AbortSignal.timeout(8000)});
      if(!r.ok) throw new Error('HTTP '+r.status);
      ADMIN.copia=await r.json();
    }
    catch(e){ ADMIN.copia={falhou:true}; }   // não saber não é o mesmo que não haver cópias
  }
  if(currentView==='admin') renderAdmin();
}
function painelCopia(){
  const c=ADMIN.copia;
  let estado;
  if(!c) estado=html`<span class="adm-wait">A verificar…</span>`;
  else if(c.falhou) estado=html`<span class="adm-bad">Não foi possível saber a data</span>`;
  else {
    const {recente,texto}=descreverCopia(c.ultima);
    estado=recente?html`<span class="adm-ok">${texto}</span>`:html`<span class="adm-warn">${texto}</span><p class="adm-hint">Convém fazer uma cópia nova.</p>`;
  }
  return html`<div class="adm-panel"><div class="adm-panel-head"><h2>Cópia de segurança</h2><button type="button" class="adm-link" data-action="loadCopia">Ver de novo</button></div>
    <div class="adm-copia">${estado}</div>
    <p class="adm-hint">É a cópia mais recente guardada no servidor. Para fazer uma ou ligar as automáticas, abre o painel do PocketBase, em <strong>Settings → Backups</strong>. Guarda também uma cópia fora da NAS.</p></div>`;
}
async function runHealth(){
  const probe=async(url)=>{ const t=performance.now();
    try{ const r=await fetch(url,{headers:AUTH.authHeader(),signal:AbortSignal.timeout(8000)}); return {ok:r.ok,ms:Math.round(performance.now()-t),code:r.status}; }
    catch(e){ return {ok:false,ms:Math.round(performance.now()-t),code:0}; } };
  ADMIN.health={running:true}; if(currentView==='admin') renderAdmin();
  if(!usePocketBase){ ADMIN.health={pb:{ok:true,ms:12},gb:{ok:true,ms:240},porbase:{ok:true,ms:610},gr:{ok:true,ms:4100}}; }
  else {
    const isbn='9789720046123';
    const [pb,gb,porbase,gr]=await Promise.all([probe(`${PB_URL}/api/health`),probe(`/api/google-books?q=isbn:${isbn}`),probe(`/api/porbase?id=${isbn}`),probe('/api/goodreads/')]);
    ADMIN.health={pb,gb,porbase,gr};
  }
  if(currentView==='admin') renderAdmin();
}
const ADMIN_CHECKS=[
  {id:'gbkey', t:'Restringir a chave do Google Books', p:'Na Google Cloud, limita a chave à Books API (e, se puderes, ao IP do servidor). A chave fica só no .env (GOOGLE_BOOKS_KEY), nunca no código.'},
  {id:'panel', t:'Proteger o painel /_/', p:'Põe o /_/ e o /api/admins atrás do Cloudflare Access (ou restringe por IP). O PocketBase 0.22 não limita tentativas de password.'},
  {id:'pwauth',t:'Desligar o login por email e password', p:'No painel: Collections → users → Options. Se só usas Google, deixa apenas o OAuth2.'},
  {id:'backup',t:'Fazer uma cópia de segurança', p:'No painel: Settings → Backups. Guarda uma cópia fora do servidor.'},
  {id:'share', t:'Testar o link público da estante', p:'Abre o teu link /c/… numa janela privada e confirma que só mostra título, autor, capa, coleção e estado.'},
];
function checkDone(id){
  const k='adminCheck:'+id;
  if(!guardarLocal(k,lerLocal(k)?'':new Date().toISOString().slice(0,10))) showToast('Não foi guardado: este browser não deixa guardar dados');
  renderAdmin();
}
function adminState(email){
  const inv=ADMIN.invites.find(i=>(i.email||'').toLowerCase()===(email||'').toLowerCase());
  return inv;
}
async function sendInvite(){
  const inp=$('inv-email'); const email=(inp?.value||'').trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ showToast('Escreve um email válido'); inp?.focus(); return; }
  if(ADMIN.invites.some(i=>(i.email||'').toLowerCase()===email)){ showToast('Esse email já tem convite'); return; }
  if(usePocketBase){
    try{ await PB.create('invites',{email,note:`Convite de ${AUTH.user?.name||AUTH.user?.email||'admin'}`}); }
    catch(e){ showToast('Não foi possível criar o convite'); return; }
    await loadAdminData();
  } else { ADMIN.invites.push({id:'i'+Date.now(),email,suspended:false}); renderAdmin(); }
  showToast(`Convite criado. ${email} já pode entrar com Google.`);
}
async function toggleInvite(id){
  const inv=ADMIN.invites.find(i=>i.id===id); if(!inv) return;
  const suspended=!inv.suspended;
  if(suspended&&!await askConfirm(`Suspender ${inv.email}? Deixa de conseguir entrar, e uma sessão já aberta termina na próxima verificação da app (ao reabri-la ou ao voltar ao separador).`,{ok:'Suspender',danger:true})) return;
  if(usePocketBase){ try{ await PB.update('invites',id,{suspended}); }catch(e){ showToast('Não foi possível alterar'); return; } await loadAdminData(); }
  else { inv.suspended=suspended; renderAdmin(); }
  showToast(suspended?'Conta suspensa':'Conta reativada');
}
async function removeInvite(id){
  const inv=ADMIN.invites.find(i=>i.id===id); if(!inv) return;
  if(!await askConfirm(`Retirar o convite de ${inv.email}?`,{ok:'Retirar convite',danger:true})) return;
  if(usePocketBase){ try{ await PB.remove('invites',id); }catch(e){ showToast('Não foi possível retirar'); return; } await loadAdminData(); }
  else { ADMIN.invites=ADMIN.invites.filter(i=>i.id!==id); renderAdmin(); }
  showToast('Convite retirado');
}
function renderAdmin(){
  currentView='admin';
  const pend=ADMIN_CHECKS.filter(c=>{ try{ return !localStorage.getItem('adminCheck:'+c.id); }catch{ return true; } }).length;
  const secs=[['geral','Visão geral'],['pessoas','Pessoas e convites'],['verificacoes','Verificações']];
  const nav=secs.map(([k,l])=>`<button type="button" class="adm-tab" data-action="adminSec" data-arg="${k}" ${adminSec===k?'aria-current="true"':''}>${l}${k==='verificacoes'&&pend?` <span class="adm-badge">${pend}</span>`:''}</button>`).join('');
  const st=(o,okTxt)=>!o?'<span class="adm-wait">A verificar…</span>':o.ok?`<span class="adm-ok">${okTxt} · <span class="num">${o.ms}</span> ms</span>`:`<span class="adm-bad">Sem resposta${o.code?` (${o.code})`:''}</span>`;
  let body='';
  if(adminSec==='geral'){
    const H=ADMIN.health||{};
    const slow=H.gr&&H.gr.ok&&H.gr.ms>3000;
    body=`<div class="adm-panel"><div class="adm-panel-head"><h2>Estado dos serviços</h2><button type="button" class="adm-link" data-action="runHealth">Verificar de novo</button></div>
      <div class="adm-tiles">
        <div class="adm-tile"><div class="adm-k">PocketBase</div>${st(H.pb,'A responder')}</div>
        <div class="adm-tile"><div class="adm-k">Google Books</div>${st(H.gb,'A responder')}</div>
        <div class="adm-tile"><div class="adm-k">PORBASE</div>${st(H.porbase,'A responder')}</div>
        <div class="adm-tile"><div class="adm-k">Goodreads (BiblioReads)</div>${slow?`<span class="adm-warn">Lento · <span class="num">${H.gr.ms}</span> ms</span>`:st(H.gr,'A responder')}</div>
      </div></div>
      ${painelCopia()}
      <div class="adm-panel"><h2>Resumo</h2><ul class="adm-facts">
        <li><strong class="num">${ADMIN.users.length}</strong> ${ADMIN.users.length===1?'conta':'contas'} · <strong class="num">${ADMIN.invites.filter(i=>!i.suspended).length}</strong> convites ativos · <strong class="num">${ADMIN.invites.filter(i=>i.suspended).length}</strong> suspensos</li>
        <li><strong class="num">${STATE.books.length}</strong> livros na tua estante · <strong class="num">${STATE.libs.length}</strong> coleções</li>
        <li>Entrada: <strong>só por convite</strong>. Quem não tiver convite vê «Esta conta Google não foi convidada».</li>
      </ul></div>
      <div class="adm-panel"><h2>Painel do PocketBase</h2><p class="adm-hint">Cópias de segurança, registos e definições ficam no painel, com a conta de administrador do PocketBase.</p>
        <a class="adm-btn" href="/_/" target="_blank" rel="noopener">Abrir o painel</a></div>`;
  }
  if(adminSec==='pessoas'){
    const adminIds=new Set(ADMIN.admins.map(a=>a.user));
    const rows=ADMIN.invites.slice().sort((a,b)=>(a.email||'').localeCompare(b.email||'')).map(i=>{
      const u=ADMIN.users.find(x=>(x.email||'').toLowerCase()===(i.email||'').toLowerCase());
      const adm=u&&adminIds.has(u.id);
      const estado=adm?'<span class="adm-ok">Admin</span>':i.suspended?'<span class="adm-bad">Suspensa</span>':u?'<span class="adm-ok">Ativa</span>':'<span class="adm-warn">Convite por aceitar</span>';
      const acoes=adm?'':`${u?'':`<button type="button" class="adm-link" data-action="removeInvite" data-id="${i.id}">Retirar convite</button>`}<button type="button" class="adm-link" data-action="toggleInvite" data-id="${i.id}">${i.suspended?'Reativar':'Suspender'}</button>`;
      return `<tr><td><strong>${escHtml(u?.name||i.email.split('@')[0])}</strong><br><span class="adm-sub">${escHtml(i.email)}</span></td><td>${estado}</td><td class="num">${u?fmtDate(u.created):'—'}</td><td class="adm-actions">${acoes}</td></tr>`;
    }).join('');
    const orfas=ADMIN.users.filter(u=>!adminState(u.email)&&!adminIds.has(u.id));
    body=`<div class="adm-panel"><h2>Pessoas</h2><p class="adm-hint">Cada pessoa só vê a sua própria estante. Suspender impede novas entradas.</p>
      ${ADMIN.err?`<p class="adm-bad">${ADMIN.err}</p>`:''}
      <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th scope="col">Pessoa</th><th scope="col">Estado</th><th scope="col">Conta criada</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead><tbody>${rows||'<tr><td colspan="4">Ainda sem convites.</td></tr>'}</tbody></table></div>
      ${orfas.length?`<p class="adm-warn" style="margin-top:12px">${orfas.length} ${orfas.length===1?'conta não tem':'contas não têm'} convite e não ${orfas.length===1?'consegue':'conseguem'} voltar a entrar: ${orfas.map(u=>escHtml(u.email)).join(', ')}.</p>`:''}
      </div>
      <div class="adm-panel"><h2>Convidar alguém</h2>
        <form class="adm-form" data-onsubmit="sendInvite"><label for="inv-email">Email da conta Google</label>
        <div class="adm-row"><input id="inv-email" type="email" required placeholder="nome@gmail.com" autocomplete="off"><button type="submit" class="adm-btn">Criar convite</button></div>
        <p class="adm-hint">A pessoa entra neste site com esta conta Google. Não é enviado nenhum email: avisa-a tu.</p></form></div>`;
  }
  if(adminSec==='verificacoes'){
    body=`<div class="adm-panel"><h2>Verificações</h2><p class="adm-hint">Coisas que ficaram por fazer. Marca-as quando estiverem feitas (fica guardado neste browser).</p>
      <ul class="adm-checks">${ADMIN_CHECKS.map(c=>{ const done=lerLocal('adminCheck:'+c.id);
        return `<li class="${done?'is-done':''}"><span class="${done?'adm-ok':'adm-warn'}">${done?'Feito':'Por fazer'}</span><div><strong>${c.t}</strong><p>${c.p}</p>${done?`<p class="adm-sub">Marcado a ${fmtDate(done)}</p>`:''}</div>
        <button type="button" class="adm-link" data-action="checkDone" data-arg="${c.id}">${done?'Desmarcar':'Marcar como feito'}</button></li>`; }).join('')}</ul></div>`;
  }
  $('main').innerHTML=`<section class="adm"><div class="adm-head"><div class="board-kicker">Só tu vês esta área</div><h1 class="board-title">Administração</h1></div>
    <nav class="adm-nav" aria-label="Secções da administração">${nav}</nav>${body}</section>`;
}

registar({
  openAdmin: () => openAdmin(),
  adminSec: ({ arg }) => setAdminSec(arg),
  toggleInvite: ({ el }) => toggleInvite(el.dataset.id),
  removeInvite: ({ el }) => removeInvite(el.dataset.id),
  checkDone: ({ arg }) => checkDone(arg),
  runHealth: () => runHealth(),
  loadCopia: () => loadCopia(),
  'submit:sendInvite': ({ e }) => { e.preventDefault(); return sendInvite(); },
});

// O app.js (VIEWS e a entrada depois do login) e os testes chamam estas.
Object.assign(window, { renderAdmin, checkAdmin, openAdmin });
