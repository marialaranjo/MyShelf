// Sessão de leitura: cronómetro flutuante e painel de progresso.
// Módulo ES. Usa do app.js, quando corre (nunca ao carregar): DB, $, byId, openPanel,
// closeModal, askConfirm, showToast, afterSave, rerender, viewStale e unsavedChanges.
import { escHtml, escAttr, safeUrl } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { registarFalha } from '../lib/avisos.js';

const readingState={ active:false, paused:false, bookId:null, bookTitle:'', bookCover:'', color:'slate',
  pagesStart:0, pagesCurrent:0, pagesTotal:0, elapsed:0, timerHandle:null };

function fmtTime(ms){ const s=Math.floor(ms/1000),m=Math.floor(s/60),h=Math.floor(m/60);
  return h>0?`${h}:${String(m%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; }

async function handleReadingBtn(bookId){
  if(readingState.active&&readingState.bookId===bookId){ openReadingPanel(); return; }
  if(readingState.active){ if(!await askConfirm('Tens uma sessão activa noutro livro. Terminar e começar esta?',{ok:'Terminar e começar'})) return; await stopReadingSession(); if(readingState.active) return; }
  const b=byId(bookId); if(b) startReadingSession(b);
}
function startReadingSession(book){
  Object.assign(readingState,{ active:true, paused:false, bookId:book.id, bookTitle:book.title||'', bookCover:book.cover||'', color:book.color||'slate',
    pagesStart:parseInt(book.pagesRead||0)||0, pagesCurrent:parseInt(book.pagesRead||0)||0, pagesTotal:parseInt(book.pages||book.pagesTotal||0)||0, elapsed:0 });
  localStorage.setItem('readingState',JSON.stringify({bookId:readingState.bookId,bookTitle:readingState.bookTitle,bookCover:readingState.bookCover,color:readingState.color,pagesStart:readingState.pagesStart,pagesCurrent:readingState.pagesCurrent,pagesTotal:readingState.pagesTotal}));
  startReadingTimer(); updateFloat(); $('reading-float').classList.add('visible');
  showToast('Sessão iniciada — '+book.title);
}
function startReadingTimer(){
  if(readingState.timerHandle) clearInterval(readingState.timerHandle);
  let last=Date.now();
  readingState.timerHandle=setInterval(()=>{ if(readingState.paused){ last=Date.now(); return; } const now=Date.now(); readingState.elapsed+=now-last; last=now; updateFloat(); updatePanel(); },1000);
}
function pauseReadingSession(){
  readingState.paused=!readingState.paused;
  const btn=$('rf-pause'); if(btn){ btn.textContent=readingState.paused?'▶':'⏸'; btn.setAttribute('aria-label',readingState.paused?'Retomar':'Pausar'); }
  showToast(readingState.paused?'Sessão em pausa':'Sessão retomada');
}
async function stopReadingSession(){
  clearInterval(readingState.timerHandle);
  const id=readingState.bookId;
  if(id){
    const b=byId(id), fim=readingState.pagesCurrent, total=readingState.pagesTotal;
    const upd={ pagesRead:fim, pagesTotal:total||(b&&b.pagesTotal)||0 };
    const acabou=total&&fim>=total; if(acabou) upd.status='lido';
    // O livro primeiro: se a sessão falhar, repetir não a grava duas vezes.
    try{
      await DB.updateBook(id,upd);
      await DB.addSession({ book:id, date:new Date().toISOString(), duration:Math.round(readingState.elapsed), pagesStart:readingState.pagesStart, pagesEnd:fim, manual:false });
    }catch(e){ registarFalha('terminar a sessão de leitura',e); startReadingTimer(); return; }   // o aviso já foi mostrado; a sessão continua, para tentar outra vez
    if(acabou) showToast('Livro terminado. Fica marcado como lido.');
    unsavedChanges=true; afterSave(); viewStale=true;
  }
  Object.assign(readingState,{active:false,paused:false,bookId:null,elapsed:0});
  $('reading-float').classList.remove('visible'); localStorage.removeItem('readingState');
  if($('book-modal').classList.contains('open')) closeModal(); else if(viewStale){ viewStale=false; rerender(); }
  rerender();
}
function updateFloat(){
  const el=$('reading-float'); if(!el||!readingState.active) return;
  const tEl=$('rf-timer'); if(tEl) tEl.textContent=fmtTime(readingState.elapsed);
  const titleEl=$('rf-title'); if(titleEl) titleEl.textContent=readingState.bookTitle;
  const cov=$('rf-cover');
  if(cov&&!cov.dataset.set){ cov.className='reading-float-cover c-'+readingState.color; cov.innerHTML=readingState.bookCover?`<img src="${escAttr(safeUrl(readingState.bookCover))}" alt="" style="width:100%;height:100%;object-fit:cover">`:escHtml((readingState.bookTitle||'?')[0]); cov.dataset.set='1'; }
  const p=readingState.pagesTotal?Math.round(readingState.pagesCurrent/readingState.pagesTotal*100):0;
  const fill=$('rf-progress-fill'); if(fill) fill.style.width=p+'%';
  const pg=$('rf-pg-current'); if(pg) pg.textContent='pág. '+readingState.pagesCurrent;
  const pp=$('rf-pg-pct'); if(pp) pp.textContent=p+'%';
}
function openReadingPanel(){
  openPanel(`
    <div class="edit-head">Sessão de leitura</div>
    <p class="lend-book">${escHtml(readingState.bookTitle)}</p>
    <div class="session-stats">
      <div class="session-stat"><div class="session-stat-num" id="rs-time">00:00</div><div class="session-stat-label">Tempo</div></div>
      <div class="session-stat"><div class="session-stat-num" id="rs-pages">0</div><div class="session-stat-label">Páginas</div></div>
      <div class="session-stat"><div class="session-stat-num" id="rs-pace">—</div><div class="session-stat-label">Pág/hora</div></div>
    </div>
    <label class="scan-label">Página onde estou agora</label>
    <div class="pages-input-wrap">
      <button class="pages-btn" data-action="updateReadingPages" data-arg="-1" aria-label="Diminuir">−</button>
      <div><div class="pages-display" id="pages-display">${readingState.pagesCurrent}</div><div class="pages-total">de ${readingState.pagesTotal||'—'} páginas</div></div>
      <button class="pages-btn" data-action="updateReadingPages" data-arg="1" aria-label="Aumentar">+</button>
    </div>
    <div class="edit-actions" style="margin-top:14px">
      <button type="button" class="btn-edit" data-action="saveReadingProgress">Guardar progresso</button>
      <button type="button" class="btn-delete" data-action="stopReadingSession">Terminar sessão</button>
    </div>`);
  updatePanel();
}
function updatePanel(){
  if(!$('book-modal').classList.contains('open')||!$('rs-time')) return;
  $('rs-time').textContent=fmtTime(readingState.elapsed);
  const read=Math.max(0,readingState.pagesCurrent-readingState.pagesStart);
  $('rs-pages').textContent=read;
  const hours=readingState.elapsed/3600000;
  $('rs-pace').textContent=hours>0.01?Math.round(read/hours):'—';
}
function updateReadingPages(d){
  readingState.pagesCurrent=Math.max(0,Math.min(readingState.pagesTotal||9999,readingState.pagesCurrent+d));
  const el=$('pages-display'); if(el) el.textContent=readingState.pagesCurrent;
  updateFloat(); updatePanel();
}
async function saveReadingProgress(){
  if(!readingState.bookId) return;
  await DB.updateBook(readingState.bookId,{pagesRead:readingState.pagesCurrent,pagesTotal:readingState.pagesTotal});
  unsavedChanges=true; afterSave(); viewStale=true; closeModal(); showToast('Progresso guardado');
}
function restoreReadingSession(){
  const saved=localStorage.getItem('readingState'); if(!saved) return;
  try{ const s=JSON.parse(saved); if(s.bookId){ Object.assign(readingState,s,{active:true,paused:true,elapsed:0}); updateFloat(); $('reading-float').classList.add('visible'); } }catch(e){ registarFalha('retomar a sessão de leitura',e); }
}

registar({
  openReadingPanel: () => openReadingPanel(),
  pauseReadingSession: () => pauseReadingSession(),
  saveReadingProgress: () => saveReadingProgress(),
  stopReadingSession: () => stopReadingSession(),
  handleReadingBtn: ({ id }) => handleReadingBtn(id),
  updateReadingPages: ({ arg }) => updateReadingPages(+arg),
});
// Usados pelo app.js (ficha do livro e entrada na app) e pelos testes.
Object.assign(window, { readingState, openReadingPanel, restoreReadingSession });
