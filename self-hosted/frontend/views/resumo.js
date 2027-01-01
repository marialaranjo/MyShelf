// Resumo: estatísticas, empréstimos (ativos e devolvidos), «Li hoje», calendário de
// capas, desafio anual e o link para partilhar a estante.
// Módulo ES (PR 11 do plano, ecrã a ecrã). Usa do app.js, quando corre (nunca ao
// carregar): STATE, DB, PB, AUTH, $, boardWrap, openModal, openSheet, closeModal,
// askConfirm, showToast, afterSave, colorFor, currentView e unsavedChanges.
import { escHtml, escAttr, html, safeUrl } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { ESTADOS } from '../lib/estados.js';
import { contarPessoas, pessoasHtml } from './pessoas.js';
import { diaLocal, juntarSessoes, lerPagina } from '../lib/sessoes.js';
import { guardarLocal, registarFalha } from '../lib/avisos.js';

let loanTab = 'ativos';


// Constrói os objectos de empréstimo para a vista (junta loans + livros)
function buildLoanViews(){
  const today=new Date().toISOString().slice(0,10);
  const views=[];
  STATE.loans.forEach(l=>{
    const b=byId(l.book)||{};
    let state='on';
    if(l.returned) state='back';
    else if(l.dueDate && l.dueDate<today) state='late';
    views.push({ _loanId:l.id, _bookId:l.book, title:b.title||'—', author:b.author||'', color:b.color||'slate',
      who:l.who||'—', out:fmtDate(l.lentDate), due:fmtDate(l.dueDate||''), state });
  });
  // livros marcados como emprestados sem registo aberto em loans (legado)
  STATE.books.filter(b=>b.lent).forEach(b=>{
    if(views.some(v=>v._bookId===b.id&&v.state!=='back')) return;
    const late=b.lentDate&&daysAgo(b.lentDate)>30;
    views.push({ _loanId:null, _bookId:b.id, title:b.title, author:b.author||'', color:b.color,
      who:b.lentTo||'—', out:fmtDate(b.lentDate), due:'', state:late?'late':'on' });
  });
  return views;
}
function loanCardHtml(l){
  const isBack=l.state==='back', isLate=l.state==='late';
  const stampLabel=isBack?'DEVOLVIDO':isLate?'EM ATRASO':'EMPRESTADO';
  const stampSub=isBack?'returned':isLate?'overdue':'on loan';
  const stampCls=isBack?'back':isLate?'late':'';
  const pillCls=isBack?'pill-back':isLate?'pill-late':'pill-on';
  const pillTxt=isBack?'Devolvido':isLate?'Atrasado':'Em curso';
  const action=isBack
    ? `<button class="loan-return" type="button" data-action="reopenLoan" data-id="${l._loanId||''}" data-id2="${l._bookId}">Emprestar de novo</button>`
    : `<span class="loan-acts">${l._loanId?`<button class="loan-extend" type="button" data-action="openLoanExtend" data-id="${l._loanId}">Prolongar</button>`:''}<button class="loan-return" type="button" data-action="returnLoan" data-id="${l._loanId||''}" data-id2="${l._bookId}">Marcar devolvido</button></span>`;
  return `<div class="loan-card${isBack?' returned':''}">
    <span class="loan-stamp ${stampCls}">${stampLabel}<small>${stampSub}</small></span>
    <div class="loan-cover c-${l.color}">${escHtml((l.title[0]||'?'))}</div>
    <div class="loan-body">
      <div class="loan-strip">Empréstimo</div>
      <div class="loan-title">${escHtml(l.title)}</div>
      <div class="loan-author">${escHtml(l.author)}</div>
      <div class="loan-meta"><div><b>Com</b>${escHtml(l.who)}</div><div><b>Saiu</b>${escHtml(l.out)}</div><div><b>Devolução</b>${escHtml(l.due||'—')}</div></div>
      <div class="loan-foot"><span class="loan-pill ${pillCls}">${pillTxt}</span>${action}</div>
    </div></div>`;
}
function setLoanTab(tab){ loanTab=tab; renderResumo(); }

// ── Prolongar um empréstimo (mudar a data de devolução) ────────────────────
function isoPlusDays(iso,n){ const d=new Date((iso||new Date().toISOString().slice(0,10))+'T12:00:00'); d.setDate(d.getDate()+n); return d.toISOString().slice(0,10); }
function openLoanExtend(loanId){
  const l=STATE.loans.find(x=>x.id===loanId); if(!l) return;
  const b=byId(l.book)||{};
  const today=new Date().toISOString().slice(0,10);
  const base=(l.dueDate&&l.dueDate>today)?l.dueDate:today;   // em atraso: conta a partir de hoje
  openSheet(`
    <div class="edit-head">Prolongar empréstimo</div>
    <p class="lend-book">&ldquo;${escHtml(b.title||'—')}&rdquo; &middot; com ${escHtml(l.who||'—')}</p>
    <form class="edit-form" data-onsubmit="saveLoanExtend" data-id="${loanId}">
      <div class="efield"><label for="lx-due">Nova data de devolução</label>
        <input id="lx-due" type="date" min="${today}" value="${isoPlusDays(base,14)}" required></div>
      <p class="lx-hint">Antes: ${l.dueDate?fmtDate(l.dueDate):'sem data'}. Sugestão: mais 14 dias.</p>
      <div class="edit-actions">
        <button type="submit" class="btn-edit">Guardar nova data</button>
        <button type="button" class="btn-lend" data-action="closeModal">Cancelar</button>
      </div>
    </form>`,'lx-due');
}
async function saveLoanExtend(e,loanId){
  if(e&&e.preventDefault) e.preventDefault();
  const due=($('lx-due')||{}).value||'';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(due)){ $('lx-due')?.focus(); return; }
  await DB.updateLoan(loanId,{dueDate:due});
  unsavedChanges=true; afterSave(); closeModal(); renderResumo(); showToast('Devolução passa para '+fmtDate(due));
}

// ── Aviso de empréstimos em atraso (Resumo + número no menu) ───────────────
function lateLoans(){ return buildLoanViews().filter(l=>l.state==='late'); }
function lateBannerHtml(){
  const late=lateLoans(); if(!late.length) return '';
  const today=new Date();
  const item=l=>{
    const loan=STATE.loans.find(x=>x.id===l._loanId);
    const due=loan&&loan.dueDate?new Date(loan.dueDate+'T12:00:00'):null;
    const dias=due?Math.max(1,Math.floor((today-due)/864e5)):null;
    return `<li><strong>${escHtml(l.title)}</strong> com ${escHtml(l.who)}${dias?` — ${dias} ${dias===1?'dia':'dias'} de atraso`:''}</li>`;
  };
  return `<div class="late-banner" role="status">
    <div class="late-banner-t">${late.length===1?'Há 1 livro por devolver':`Há ${late.length} livros por devolver`}</div>
    <ul>${late.slice(0,4).map(item).join('')}${late.length>4?`<li>e mais ${late.length-4}…</li>`:''}</ul>
    <p class="late-banner-s">Podes marcar como devolvido ou prolongar a data em «Fora de casa».</p>
  </div>`;
}
function refreshLateBadge(){
  const n=lateLoans().length;
  document.querySelectorAll('.nav-btn[data-arg="stats"]').forEach(btn=>{
    let dot=btn.querySelector('.nav-dot');
    if(!n){ if(dot) dot.remove(); btn.removeAttribute('aria-label'); return; }
    if(!dot){ dot=document.createElement('span'); dot.className='nav-dot'; dot.setAttribute('aria-hidden','true'); btn.appendChild(dot); }
    dot.textContent=n;
    btn.setAttribute('aria-label',`Resumo, ${n} ${n===1?'empréstimo em atraso':'empréstimos em atraso'}`);
  });
}
// Um empréstimo são duas gravações: o livro («emprestado a…») e o registo do empréstimo.
// Se o registo for recusado, o livro volta ao que estava: ou ficam as duas, ou nenhuma.
// O aviso ao utilizador já foi dado por quem grava (notSaved, no app.js).
async function emprestar(bookId,who,lentDate,dueDate){
  const b=byId(bookId)||{}, antes={lent:!!b.lent,lentTo:b.lentTo||'',lentDate:b.lentDate||''};
  try{ if(bookId) await DB.updateBook(bookId,{lent:true,lentTo:who,lentDate}); }
  catch(e){ registarFalha('emprestar: livro',e); return false; }
  try{ await DB.addLoan({book:bookId,who,lentDate,dueDate,returnedDate:'',returned:false}); return true; }
  catch(e){ registarFalha('emprestar: registo',e); }
  try{ if(bookId) await DB.updateBook(bookId,antes); }catch(e){ registarFalha('emprestar: repor o livro',e); }
  return false;
}
// Primeiro fecha-se o registo e só depois se liberta o livro: se algo for recusado, o livro
// continua «emprestado» e o botão «Devolver» serve para tentar outra vez.
async function devolver(bookId,loanId){
  const hoje=new Date().toISOString().slice(0,10), livre={lent:false,lentTo:'',lentDate:''};
  try{
    const registos=loanId?[]:(await DB.getLoans()).filter(l=>l.book===bookId);
    const open=loanId?{id:loanId}:registos.find(l=>!l.returned);
    if(open){ await DB.updateLoan(open.id,{returned:true,returnedDate:hoje}); if(bookId) await DB.updateBook(bookId,livre); return true; }
    // Emprestado antes de haver registos: sem isto, a devolução apagava quem o levou.
    const b=byId(bookId)||{}, antes={lent:!!b.lent,lentTo:b.lentTo||'',lentDate:b.lentDate||''};
    await DB.updateBook(bookId,livre);
    // Se uma tentativa anterior já fechou o registo, não se cria outro.
    if(antes.lentTo&&!registos.some(l=>l.who===antes.lentTo&&(l.lentDate||'')===antes.lentDate)) try{ await DB.addLoan({book:bookId,who:antes.lentTo,lentDate:antes.lentDate,dueDate:'',returnedDate:hoje,returned:true}); }
      catch(e){ await DB.updateBook(bookId,antes); throw e; }
    return true;
  }catch(e){ registarFalha('devolver',e); return false; }
}
async function returnLoan(loanId,bookId){
  if(!await devolver(bookId,loanId)){ renderResumo(); return; }
  unsavedChanges=true; afterSave(); renderResumo(); showToast('Devolução registada');
}
async function reopenLoan(loanId,bookId){
  let who=''; const l=STATE.loans.find(x=>x.id===loanId); if(l) who=l.who||'';
  const today=new Date().toISOString().slice(0,10);
  const due=new Date(Date.now()+30*864e5).toISOString().slice(0,10);
  if(!await emprestar(bookId,who,today,due)){ renderResumo(); return; }
  loanTab='ativos'; unsavedChanges=true; afterSave(); renderResumo(); showToast('Empréstimo reaberto');
}

// ═══════════════════════════════════════════════════════════════════════════
// RESUMO (Fase 4) — calendário de capas e desafio anual
// O calendário lê as sessões de leitura (STATE.sessions, ver lib/sessoes.js). Em cada dia mostra
// o livro com mais tempo de leitura. O desafio conta os livros com finishedAt
// no ano corrente; a meta é users.readingGoal (ou localStorage sem PocketBase).
// ═══════════════════════════════════════════════════════════════════════════
const MESES_PT=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
let calOffset=0;            // 0 = mês atual, -1 = mês anterior…
let goalEditing=false;
function calMove(n){ calOffset=Math.min(0,calOffset+n); renderResumo(); }
const sessoes=()=>juntarSessoes(STATE.books,STATE.sessions);
function readingByDay(){
  // { 'AAAA-M-D': { book, secs } } — fica o livro com mais tempo nesse dia
  const map={};
  sessoes().forEach(sx=>{
    const b=sx.livro, k=diaLocal(sx.date), secs=parseInt(sx.duration||0)||0;
    const acc=map[k]||(map[k]={best:null,bestSecs:-1,per:{}});
    acc.per[b.id]=(acc.per[b.id]||0)+secs;
    if(acc.per[b.id]>acc.bestSecs){ acc.best=b; acc.bestSecs=acc.per[b.id]; }
  });
  return map;
}
// «Li hoje»: marca o dia de hoje para um livro em «A ler», sem cronómetro. Fica uma sessão de
// 0 segundos com manual:true; nunca há duas para o mesmo livro no mesmo dia. A página é opcional:
// com um só livro, o dia fica logo marcado e a pergunta vem depois; com vários, vem com a escolha do livro.
let liHojeAberto=null;      // null | { livros:true } | { id } (já marcado: falta só a página)
const aLer=()=>STATE.books.filter(b=>b._shelf==='a-ler');
const sessaoDeHoje=id=>{ const hoje=diaLocal(new Date()); const l=sessoes().filter(s=>s.livro.id===id&&diaLocal(s.date)===hoje); return l.find(s=>s.manual&&s.id)||l[0]; };
function abrirLiHoje(o,foco){ liHojeAberto=o; renderResumo(); setTimeout(()=>document.querySelector(foco)?.focus(),0); }
async function liHoje(){
  const livros=aLer();
  if(!livros.length){ showToast('Não tens nenhum livro em «A ler». Marca um livro como «A ler» e volta aqui.'); return; }
  if(livros.length>1) return abrirLiHoje({livros:true},'.lihoje-form');
  const b=livros[0], ja=!!sessaoDeHoje(b.id);
  if(!ja&&!await registarHoje(b,0)) return;
  showToast(ja?`Já estava registado: hoje leste «${b.title||'este livro'}».`:`Registado: hoje leste «${b.title||'este livro'}».`);
  abrirLiHoje({id:b.id},'#lihoje-feito');
}
// Devolve false se não ficou gravado (o aviso já foi mostrado).
async function registarHoje(b,pagina){
  const s=sessaoDeHoje(b.id);
  try{
    if(!s) await DB.addSession({ book:b.id, date:new Date().toISOString(), duration:0, pagesStart:b.pagesRead||0, pagesEnd:pagina, manual:true });
    else if(pagina&&s.manual&&s.id) await DB.updateSession(s.id,{ pagesEnd:pagina });
    if(pagina) await DB.updateBook(b.id,{ pagesRead:pagina, ...(b.pages&&pagina>=b.pages?{status:'lido'}:{}) });
  }catch(e){ registarFalha('Li hoje',e); return false; }
  unsavedChanges=true; afterSave(); return true;
}
async function liHojeConfirm(){
  const b=byId(liHojeAberto&&liHojeAberto.id||$('lihoje-book')?.value), campo=$('lihoje-pag'); if(!b||!campo) return;
  const {pagina,erro}=campo.validity.badInput?lerPagina('?'):lerPagina(campo.value,b.pages);
  $('lihoje-erro').textContent=erro||''; campo.setAttribute('aria-invalid',String(!!erro));
  if(erro){ campo.focus(); return; }
  const ja=!!sessaoDeHoje(b.id), nome=b.title||'este livro';
  if((pagina||!ja)&&!await registarHoje(b,pagina)) return;
  abrirLiHoje(null,'.lihoje-btn');
  if(pagina&&b.pages&&pagina>=b.pages) showToast('Livro terminado. Fica marcado como lido.');
  else if(pagina) showToast(`Registado: «${nome}», página ${pagina}.`);
  else showToast(`${ja?'Já estava registado':'Registado'}: hoje leste «${nome}».`);
}
function liHojeHtml(map){
  if(calOffset!==0) return '';
  const livros=aLer(), feito=liHojeAberto&&liHojeAberto.id&&sessaoDeHoje(liHojeAberto.id)&&byId(liHojeAberto.id);
  if(feito||(liHojeAberto&&liHojeAberto.livros&&livros.length>1)){
    return html`<div class="lihoje lihoje-form" role="group" aria-label="Li hoje" tabindex="-1">${feito
      ? html`<p id="lihoje-feito" tabindex="-1">Hoje leste <strong>${feito.title||'este livro'}</strong>. Já está marcado.</p>`
      : html`<label for="lihoje-book">Que livro leste hoje?</label>
        <select id="lihoje-book">${livros.map(b=>html`<option value="${b.id}">${b.title||'Sem título'}${sessaoDeHoje(b.id)?' (já registado hoje)':''}</option>`)}</select>`}
      <label for="lihoje-pag">Em que página ficaste? <span class="lihoje-hint">(opcional)</span></label>
      <input id="lihoje-pag" type="number" inputmode="numeric" min="1" step="1" autocomplete="off" aria-describedby="lihoje-erro" data-enter="liHojeConfirm">
      <p id="lihoje-erro" class="lihoje-erro" role="alert"></p>
      <div class="lihoje-actions"><button type="button" class="lihoje-btn" data-action="liHojeConfirm">${feito?'Guardar página':'Registar'}</button>
      <button type="button" class="lihoje-cancel" data-action="liHojeCancel">${feito?'Agora não':'Cancelar'}</button></div></div>`;
  }
  const hoje=map[diaLocal(new Date())];
  return `<div class="lihoje"><button type="button" class="lihoje-btn" data-action="liHoje">Li hoje</button>
    <span class="lihoje-hint">${hoje?'Hoje já está marcado. Podes juntar outro livro ou a página.':'Marca o dia de hoje sem usar o cronómetro.'}</span></div>`;
}
function readingStreak(map){
  let n=0; const d=new Date();
  if(!map[diaLocal(d)]) d.setDate(d.getDate()-1);   // hoje ainda pode vir a ler
  while(map[diaLocal(d)]){ n++; d.setDate(d.getDate()-1); }
  return n;
}
function readingTimeOfDay(){
  const c={manhã:0,tarde:0,noite:0}; let tot=0;
  sessoes().forEach(sx=>{
    const h=new Date(sx.date).getHours();
    c[h>=6&&h<13?'manhã':h>=13&&h<19?'tarde':'noite']++; tot++;
  });
  if(tot<5) return '';
  const [k]=Object.entries(c).sort((a,b)=>b[1]-a[1])[0];
  return {manhã:'Lês sobretudo de manhã',tarde:'Lês sobretudo à tarde',noite:'Lês sobretudo à noite'}[k];
}
function getGoal(){
  const u=AUTH.user; const g=u&&parseInt(u.readingGoal||0);
  if(g) return g;
  try{ return parseInt(localStorage.getItem('readingGoal')||0)||0; }catch{ return 0; }
}
function editGoal(){ goalEditing=true; renderResumo(); setTimeout(()=>$('goal-input')?.focus(),0); }
async function saveGoal(){
  const v=Math.max(0,Math.min(1000,parseInt($('goal-input')?.value||0)||0));
  const u=AUTH.user;
  if(usePocketBase&&u&&u.id){
    try{
      const r=await fetch(`${PB_URL}/api/collections/users/records/${u.id}`,{method:'PATCH',headers:{'Content-Type':'application/json',...AUTH.authHeader()},body:JSON.stringify({readingGoal:v}),signal:AbortSignal.timeout(8000)});
      if(!r.ok) throw new Error('HTTP '+r.status);
      AUTH.user=Object.assign({},u,{readingGoal:v});
    }catch(e){ registarFalha('meta de leitura',e); showToast('A meta não foi guardada: o servidor não a recebeu. Tenta outra vez.'); return; }
  }
  if(!guardarLocal('readingGoal',String(v))&&!(usePocketBase&&u&&u.id)){ showToast('A meta não foi guardada: este browser não deixa guardar dados'); return; }
  goalEditing=false; renderResumo(); showToast(v?`Meta de ${v} livros guardada`:'Meta removida');
}
function calendarNoteHtml(map){
  const now=new Date(); const ref=new Date(now.getFullYear(),now.getMonth()+calOffset,1);
  const y=ref.getFullYear(), m=ref.getMonth(), days=new Date(y,m+1,0).getDate(), lead=(ref.getDay()+6)%7;
  const DOW=['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'];
  let cells=DOW.map(d=>`<div class="cal-dow" aria-hidden="true">${d.charAt(0)}</div>`).join('')+Array.from({length:lead},()=>'<div class="cal-blank" aria-hidden="true"></div>').join('');
  let lidos=0;
  for(let d=1;d<=days;d++){
    const k=`${y}-${m}-${d}`, hit=map[k], today=calOffset===0&&d===now.getDate();
    if(hit&&hit.best){
      lidos++; const b=hit.best;
      const img=b.cover?`<img src="${escAttr(safeUrl(b.cover))}" alt="" loading="lazy">`:`<span class="cal-ini">${escHtml((b.title||'?').trim().charAt(0).toUpperCase())}</span>`;
      cells+=`<div class="cal-day is-read c-${b.color||'navy'}${today?' is-today':''}" role="img" aria-label="${d} de ${MESES_PT[m]}: leste ${escAttr(b.title||'')}" title="${escAttr(b.title||'')}">${img}<span class="cal-n">${d}</span></div>`;
    } else {
      cells+=`<div class="cal-day${today?' is-today':''}" role="img" aria-label="${d} de ${MESES_PT[m]}: sem leitura registada"><span class="cal-n">${d}</span></div>`;
    }
  }
  const mes=MESES_PT[m].charAt(0).toUpperCase()+MESES_PT[m].slice(1);
  return `<div class="note note-cal">
    <div class="cal-head"><div class="note-title">${mes} de ${y}</div>
      <div class="cal-nav"><button type="button" class="cal-btn" data-action="calPrev" aria-label="Mês anterior">‹</button>
      <button type="button" class="cal-btn" data-action="calNext" aria-label="Mês seguinte" ${calOffset===0?'disabled':''}>›</button></div></div>
    <div class="cal-grid">${cells}</div>
    <p class="cal-legend"><strong class="num">${lidos}</strong> ${lidos===1?'dia':'dias'} com leitura. Cada capa é o livro que mais leste nesse dia.</p>
    ${Object.keys(map).length?'':'<p class="cal-legend">Usa o cronómetro de leitura na ficha de um livro, ou o botão «Li hoje», e os dias começam a aparecer aqui.</p>'}
    ${liHojeHtml(map)}
  </div>`;
}
function goalNoteHtml(map){
  const y=new Date().getFullYear(), goal=getGoal();
  const doneBooks=STATE.books.filter(b=>b._shelf==='lido'&&b.finishedAt&&new Date(b.finishedAt).getFullYear()===y);
  const semData=STATE.books.filter(b=>b._shelf==='lido'&&!b.finishedAt).length;
  const done=doneBooks.length, streak=readingStreak(map), quando=readingTimeOfDay();
  const thick=[...doneBooks].sort((a,b)=>(b.pages||0)-(a.pages||0))[0];
  const editor=`<form class="goal-form" data-onsubmit="saveGoal">
      <label for="goal-input">Quantos livros queres ler em ${y}?</label>
      <div class="goal-row"><input id="goal-input" type="number" min="0" max="1000" inputmode="numeric" value="${goal||''}" placeholder="Ex.: 24">
      <button type="button" class="goal-save" data-action="saveGoal">Guardar</button></div></form>`;
  const slots=goal?Array.from({length:Math.min(goal,60)},(_,i)=>{
      const b=doneBooks[i]; const h=60+((i*37)%35);
      return b?`<i class="c-${b.color||'navy'}" style="height:${h}%"></i>`:`<i class="goal-empty" style="height:${h}%"></i>`;
    }).join(''):'';
  return `<div class="note note-goal"><div class="note-title">Desafio ${y}</div>
    ${goal&&!goalEditing?`<p class="goal-num"><span class="nm-num">${done}</span> de ${goal} livros
        <button type="button" class="goal-edit" data-action="editGoal">Mudar meta</button></p>
      <div class="goal-shelf" role="img" aria-label="${done} de ${goal} livros lidos em ${y}">${slots}</div>`
      :(goalEditing||!goal?editor:'')}
    ${!goal&&!goalEditing?'':''}
    <ul class="goal-facts">
      ${goal?'':`<li>Já terminaste <strong class="num">${done}</strong> ${done===1?'livro':'livros'} em ${y}.</li>`}
      ${thick?`<li>O mais grosso: <strong>${escHtml(thick.title||'')}</strong>, <span class="num">${thick.pages}</span> páginas</li>`:''}
      ${streak?`<li>Sequência atual: <strong class="num">${streak} ${streak===1?'dia':'dias'}</strong> seguidos a ler</li>`:''}
      ${quando?`<li>${quando}</li>`:''}
      ${semData?`<li class="goal-note">${semData} ${semData===1?'livro lido não tem':'livros lidos não têm'} data de fim (terminados antes desta versão) e não ${semData===1?'conta':'contam'} para o desafio.</li>`:''}
    </ul></div>`;
}
function renderResumo(){
  currentView='stats';
  const B=STATE.books;
  const bars=ESTADOS.map(s=>[s.plural,B.filter(b=>b._shelf===s.chave).length,'bar-'+s.cor]);
  const lidos=B.filter(b=>b._shelf==='lido').length;
  const total=B.length;
  const pags=B.reduce((s,b)=>s+(b._shelf==='lido'?(b.pages||0):(b.pagesRead||0)),0);
  const rated=B.filter(b=>b.rating>0);
  const media=rated.length?(rated.reduce((s,b)=>s+b.rating,0)/rated.length):0;
  const byA={}; B.forEach(b=>{ if(b.author) byA[b.author]=(byA[b.author]||0)+1; });
  const topA=Object.entries(byA).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const dist=[0,0,0,0,0]; rated.forEach(b=>dist[5-b.rating]++);
  const maxBar=Math.max(1,...bars.map(x=>x[1])), maxRt=Math.max(1,...dist);
  const dayMap=readingByDay();
  // Duas pilhas: no computador largo ficam lado a lado; no resto, os papéis seguem uns atrás dos outros.
  const statsNotes=`<div class="pin-stack">${calendarNoteHtml(dayMap)}${goalNoteHtml(dayMap)}</div><div class="pin-stack">`+`
    <div class="note"><div class="note-k">Resumo</div>
      <div class="note-metrics">
        <div><div class="nm-num">${lidos}</div><div class="nm-cap">Lidos</div></div>
        <div><div class="nm-num">${pags.toLocaleString('pt-PT')}</div><div class="nm-cap">Páginas</div></div>
        <div><div class="nm-num">${media.toFixed(1)}<span>/5</span></div><div class="nm-cap">Média</div></div>
        <div><div class="nm-num">${total}</div><div class="nm-cap">Total</div></div>
      </div></div>
    <div class="note"><div class="note-title">Por estado</div>
      ${bars.map(([l,n,c])=>`<div class="bar-row"><span class="bar-lbl">${l}</span><div class="bar-track"><div class="bar-fill ${c}" style="width:${Math.round(n/maxBar*100)}%"></div></div><span class="bar-val">${n}</span></div>`).join('')}</div>
    <div class="note"><div class="note-title">Avaliações que dei</div>
      ${dist.map((n,i)=>`<div class="rt-row"><span class="rt-star">${'★'.repeat(5-i)}</span><div class="rt-track"><div class="rt-fill" style="width:${Math.round(n/maxRt*100)}%"></div></div><span class="rt-n">${n}</span></div>`).join('')}</div>
    <div class="note"><div class="note-title">Autores presentes</div>
      ${topA.length?topA.map(([a,n])=>`<div class="author-row"><span class="author-name">${escHtml(a)}</span><span class="author-count">${n} ${n>1?'livros':'livro'}</span></div>`).join(''):'<div class="col-empty">Sem autores ainda</div>'}</div>`
    +(usePocketBase?shareCardHtml():'');

  const allLoans=buildLoanViews();
  const activeLoans=allLoans.filter(l=>l.state!=='back');
  const backLoans=allLoans.filter(l=>l.state==='back');
  const shown=loanTab==='devolvidos'?backLoans:activeLoans;
  const nPessoas=contarPessoas();
  const loanCards=loanTab==='pessoas'?pessoasHtml():shown.length?shown.map(loanCardHtml).join('')
    :`<div class="board-empty">${loanTab==='devolvidos'?'Ainda não devolveste nenhum livro.':'Sem livros emprestados de momento.'}</div>`;
  const separadores=[['ativos','Ativos',activeLoans.length],['devolvidos','Devolvidos',backLoans.length],['pessoas','Pessoas',nPessoas]];
  const loanToggle=html`<div class="loan-subnav"><div class="seg" role="tablist">
    ${separadores.map(([id,nome,n])=>html`<button role="tab" aria-selected="${loanTab===id}" data-action="setLoanTab" data-arg="${id}">${nome} <span class="num">${n}</span></button>`)}
  </div></div>`;
  const loanCount=loanTab==='pessoas'?nPessoas+(nPessoas===1?' pessoa':' pessoas'):shown.length+(shown.length===1?' livro':' livros');
  const loansBlock=loanToggle+`<div class="board"><div class="loan-grid">${loanCards}</div></div>`;

  $('main').innerHTML=`
    <section class="board-view">
      <div class="board-head"><div class="board-kicker">A minha leitura</div><h1 class="board-title">Resumo</h1>
        <p class="board-sub">Um retrato da tua leitura, mês a mês, e dos livros que andam fora de casa.</p></div>
      ${lateBannerHtml()}
      <div class="split-board">
        <div class="split-col"><div class="split-col-head"><div class="split-col-title">Estatísticas</div><div class="split-col-count">${total} livros</div></div>
          <div class="board"><div class="pin-board">${statsNotes}</div></div></div></div>
        <div class="split-col"><div class="split-col-head"><div class="split-col-title">Fora de casa</div><div class="split-col-count">${loanCount}</div></div>
          ${loansBlock}</div>
      </div></section>`;
}

// ── Link público de partilha da coleção ─────────────────────────────────────
function shareCardHtml(){
  const s=STATE.share;
  if(s){
    const url=`${location.origin}/c/${s.token}`;
    return `<div class="note" id="share-note"><div class="note-title">Partilhar a minha coleção</div>
      <p class="share-desc">Quem tiver este link vê título, autor, capa, coleção e estado — sem notas nem preços.</p>
      <div class="share-link-row">
        <input type="text" readonly value="${escAttr(url)}" id="share-link-input" aria-label="Link de partilha">
        <button type="button" data-action="copyShareLink">Copiar</button>
      </div>
      <button type="button" class="share-revoke" data-action="revokeShareLink" data-id="${s.id}">Desativar link</button>
    </div>`;
  }
  return `<div class="note" id="share-note"><div class="note-title">Partilhar a minha coleção</div>
    <p class="share-desc">Cria um link para mostrares a tua estante a quem quiseres — só título, autor, capa, coleção e estado.</p>
    <button type="button" data-action="createShareLink">Criar link</button>
  </div>`;
}
async function createShareLink(){
  await DB.createShare(); await loadAll(); renderResumo(); showToast('Link criado');
}
async function revokeShareLink(id){
  if(!await askConfirm('Desativar o link? Quem o tiver deixa de conseguir ver a tua coleção.',{ok:'Desativar link',danger:true})) return;
  await DB.deleteShare(id); await loadAll(); renderResumo(); showToast('Link desativado');
}
function copyShareLink(){
  const input=$('share-link-input'); if(!input) return;
  input.select();
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(input.value).then(()=>showToast('Link copiado')).catch(()=>showToast('Seleciona e copia manualmente'));
  }else showToast('Seleciona e copia manualmente');
}

registar({
  copyShareLink: () => copyShareLink(),
  createShareLink: () => createShareLink(),
  openLoanExtend: ({ id }) => openLoanExtend(id),
  revokeShareLink: ({ id }) => revokeShareLink(id),
  setLoanTab: ({ arg }) => setLoanTab(arg),
  calPrev: () => calMove(-1),
  calNext: () => calMove(1),
  liHoje: () => liHoje(),
  liHojeConfirm: () => liHojeConfirm(),
  liHojeCancel: () => abrirLiHoje(null,'.lihoje-btn'),
  editGoal: () => editGoal(),
  saveGoal: () => saveGoal(),
  reopenLoan: ({ id, id2 }) => reopenLoan(id, id2),
  returnLoan: ({ id, id2 }) => returnLoan(id, id2),
  'submit:saveLoanExtend': ({ e, id }) => saveLoanExtend(e, id),
  'submit:saveGoal': ({ e }) => { e.preventDefault(); return saveGoal(); },
});
// Chamadas pelo app.js (navegação e gravações) e pelos testes.
Object.assign(window, { emprestar, devolver, renderResumo, refreshLateBadge, setLoanTab });
