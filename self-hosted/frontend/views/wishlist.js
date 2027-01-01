// Wishlist: o ecrã (desejado → comprado → já na estante), a seleção de vários,
// editar, adicionar, colar uma lista e as capas em segundo plano.
// Módulo ES (PR 11 do plano, ecrã a ecrã). As ferramentas («Separar título e autor»,
// «Procurar duplicados») estão em wishlist-ferramentas.js; a vista Lista e os filtros, em
// wishlist-lista.js.
// Usa do app.js, quando corre (nunca ao carregar): STATE, DB, $, openSheet, closeModal,
// askConfirm, showToast, afterSave, colorFor, lookupISBN, searchByText, AUTH, showPage,
// currentView e unsavedChanges.
import { escHtml, escAttr, safeUrl, raw, html } from '../lib/html.js';
import { normTitle, sameTitle } from '../lib/texto.js';
import { iniciarImportacao } from './anular-importacao.js';
import { registar } from '../lib/acoes.js';
import { filtrarDesejos, autoresDosDesejos } from '../lib/desejos.js';
import { controlosWishHtml, listaWishHtml } from './wishlist-lista.js';
import { guardarLocal, lerLocal, registarFalha, temResposta, FontesError } from '../lib/avisos.js';

let wishTab      = 'desejado';
let wishView     = lerLocal('wishView','quadro');   // 'quadro' | 'lista'
let wishFiltros  = { prioridade:'', autor:'' };      // valem nos três separadores
let wishBulk=false, wishSel=new Set(), wishLastIdx=-1, wishBusy=false;   // seleção de vários desejos

function renderWishlist(){
  currentView='wishlist';
  const tabs=[{id:'desejado',label:'Desejados'},{id:'comprado',label:'Comprados'},{id:'adicionado',label:'Já na estante'}];
  const counts=tabs.reduce((m,t)=>{ m[t.id]=STATE.wish.filter(w=>(w.status||'desejado')===t.id).length; return m; },{});
  const subnav=`<div class="wish-subnav"><div class="seg" role="tablist">${
    tabs.map(t=>`<button role="tab" aria-selected="${wishTab===t.id}" data-action="setWishTab" data-id="${t.id}">${t.label}<span class="num">${counts[t.id]}</span></button>`).join('')
  }</div></div>`;
  // Se o autor escolhido já não existe em nenhum desejo (apagado ou corrigido), o filtro sai.
  if(wishFiltros.autor&&!autoresDosDesejos(STATE.wish).some(a=>a.chave===wishFiltros.autor)) wishFiltros.autor='';
  const noSeparador=STATE.wish.filter(w=>(w.status||'desejado')===wishTab), filtered=wishTabItems();
  const stateMeta={ desejado:{next:'comprado',nextLabel:'Marcar como comprado'}, comprado:{next:'adicionado',nextLabel:'Arrumar na estante'}, adicionado:{next:null,nextLabel:null} };
  const emLista=wishView==='lista'&&filtered.length>0;
  const cards=emLista?'':filtered.map((w,idx)=>{
    const color=colorFor(w);
    const capa=raw(wishCoverHtml(w,color));   // já escapado em wishCoverHtml
    if(wishBulk){
      const on=wishSel.has(w.id);
      return html`<label class="note note-wish wish-pick${on?' is-selected':''}" style="width:222px" data-wish-id="${w.id}">
        <input type="checkbox" class="wish-check" data-wish-sel="${w.id}" data-idx="${idx}" ${on?raw('checked'):''} aria-label="Selecionar ${w.title||'este desejo'}">
        ${capa}
        <div class="wish-title">${w.title||''}</div>
        <div class="wish-author">${w.author||''}</div>
      </label>`;
    }
    const m=stateMeta[wishTab];
    const advance=m.next
      ? html`<button class="wish-advance" type="button" data-action="advanceWish" data-id="${w.id}">${m.nextLabel}</button>`
      : html`<div class="wish-done">Já está na estante ✓</div>`;
    const prio=wishTab==='desejado'&&w.priority?html`<span class="prio prio-${w.priority}">Prioridade ${({alta:'alta',media:'média',baixa:'baixa'})[w.priority]||w.priority}</span>`:'';
    const url=safeUrl(w.url);
    const link=url?html`<a class="wish-store" href="${url}" target="_blank" rel="noopener noreferrer">Ver na livraria ↗</a>`:'';
    return html`<div class="note note-wish" style="width:222px" data-wish-id="${w.id}">
      ${prio}
      ${capa}
      <div class="wish-title">${w.title||''}</div>
      <div class="wish-author">${w.author||''}</div>
      <div class="wish-foot">${link}</div>
      ${wishTab==='desejado'?raw(compareLinksHtml(w)):''}
      ${advance}
      <button type="button" class="col-link wish-edit" data-action="openWishEdit" data-id="${w.id}" aria-label="Editar ${w.title||'este desejo'}">Editar</button>
      <button type="button" class="col-link col-del wish-del" data-action="deleteWish" data-id="${w.id}" aria-label="Apagar ${w.title||'este desejo'}">Apagar</button>
    </div>`;
  }).join('');
  const emptyTxt={ desejado:['Que livro andas a namorar?','Afixa-o aqui, para não te esqueceres dele.'], comprado:['Ainda nada a caminho.','Quando comprares um desejo, aparece aqui até chegar a casa.'], adicionado:['Ainda nenhum desejo chegou à estante.','Os livros que arrumares a partir da wishlist ficam registados aqui.'] }[wishTab];
  const vazioFiltro=!filtered.length&&noSeparador.length>0;
  const body=filtered.length?cards:vazioFiltro?'<div class="note wish-empty-note"><div class="note-title">Nada com estes filtros.</div><p>Nenhum desejo deste separador corresponde ao que escolheste.</p><button type="button" class="wish-advance" data-action="clearWishFilters">Limpar filtros</button></div>':`<div class="note wish-empty-note"><div class="note-title">${emptyTxt[0]}</div><p>${emptyTxt[1]}</p>${wishTab==='desejado'?'<button type="button" class="wish-advance" data-action="toggleWishForm">Adicionar desejo</button>':''}</div>`;
  const subs={ desejado:'Os próximos candidatos a entrar na estante.', comprado:'Já comprados, à espera de chegar à biblioteca.', adicionado:'Já entraram para a estante.' };
  const prioOpts=[['','Sem prioridade'],['alta','Alta'],['media','Média'],['baixa','Baixa']].map(([v,l])=>`<option value="${v}">${l}</option>`).join('');
  const addForm=`<div class="wish-add-form hidden" id="wish-add-form">
    <div class="manual-form">
      <div class="efield"><label for="wish-title">Título *</label><input id="wish-title" type="text" placeholder="Ex.: A Metamorfose" required></div>
      <div class="efield"><label for="wish-author">Autor</label><input id="wish-author" type="text" placeholder="Ex.: Franz Kafka"></div>
      <div class="efield-row">
        <div class="efield"><label for="wish-isbn">ISBN (opcional)</label><input id="wish-isbn" type="text" inputmode="numeric" placeholder="978…"></div>
        <div class="efield"><label for="wish-prio">Prioridade</label><select id="wish-prio">${prioOpts}</select></div>
      </div>
      <div class="efield"><label for="wish-url">Link da livraria (opcional)</label><input id="wish-url" type="url" placeholder="https://www.wook.pt/livro/…"></div>
      <div class="efield"><label for="wish-notes">Notas</label><textarea id="wish-notes" rows="2" placeholder="Porquê este livro?"></textarea></div>
      <div id="wish-add-status" class="isbn-status" role="status" aria-live="polite"></div>
      <button type="button" class="scan-connect" style="border-radius:var(--radius);width:100%;justify-content:center" data-action="saveNewWish">Adicionar à wishlist</button>
    </div>
  </div>`;
  $('main').innerHTML=`<section class="board-view">
    <div class="board-head">
      <div class="wish-head-row"><div><div class="board-kicker">Para um dia destes</div><h1 class="board-title">Wishlist</h1></div>
        <div class="wish-head-actions">${filtered.length||wishBulk?`<button type="button" class="bulk-toggle wish-bulk-toggle" data-action="toggleWishBulk" aria-pressed="${wishBulk}">${wishBulk?'Terminar seleção':'Selecionar vários'}</button>`:''}${noSeparador.length&&wishTab!=='adicionado'&&!wishBulk?'<button type="button" class="col-link" data-action="openWishSplit">Separar título e autor</button>':''}${STATE.wish.length>1&&!wishBulk?'<button type="button" class="col-link" data-action="openWishDups">Procurar duplicados</button>':''}<button type="button" class="col-link" data-action="toggleWishImport">Colar uma lista</button>
        <button type="button" class="wish-add-toggle" data-action="toggleWishForm">+ Adicionar</button></div>
      </div>
      <p class="board-sub">${subs[wishTab]}</p>
    </div>
    ${addForm}
    <div class="wish-import-wrap" id="wish-import-wrap">
      <label class="scan-label" for="wish-import-text">Cola um título por linha (opcionalmente «Título — Autor»)</label>
      <textarea id="wish-import-text" class="wish-import-area" rows="6" placeholder="A Metamorfose — Franz Kafka&#10;O Processo — Franz Kafka&#10;O Castelo"></textarea>
      <div id="wish-import-status" class="isbn-status" role="status" aria-live="polite" style="margin-top:8px"></div>
      <button type="button" id="wish-import-btn" class="scan-connect" style="border-radius:var(--radius);margin-top:10px;width:100%;justify-content:center" data-action="runWishImport">Importar para a wishlist</button>
    </div>
    ${subnav}${noSeparador.length?controlosWishHtml(noSeparador,{vista:wishView,...wishFiltros}):''}
    ${emLista?listaWishHtml(filtered,{selecao:wishBulk?wishSel:null,capaHtml:wishCoverHtml}):`<div class="board"><div class="pin-board">${body}</div></div>`}${wishBulk&&filtered.length?wishBulkBarHtml(filtered.length):''}</section>`;
  fillWishCovers();
}
function setWishTab(tab){ wishTab=tab; wishSel=new Set(); wishLastIdx=-1; renderWishlist(); }
function setWishView(v){
  wishView=v==='lista'?'lista':'quadro'; guardarLocal('wishView',wishView); renderWishlist();
  document.querySelector(`[data-action="setWishView"][data-arg="${wishView}"]`)?.focus();
}
// Mudar um filtro limpa a seleção: nunca se apaga nem se move um desejo que não está à vista.
function setWishFilter(qual,valor){
  wishFiltros[qual]=valor; wishSel=new Set(); wishLastIdx=-1; renderWishlist();
  $(qual==='autor'?'wish-f-autor':'wish-f-prio')?.focus();
}
function clearWishFilters(){ wishFiltros.autor=''; setWishFilter('prioridade',''); }
document.addEventListener('change',e=>{
  const id=e.target&&e.target.id;
  if(id==='wish-f-prio') setWishFilter('prioridade',e.target.value); else if(id==='wish-f-autor') setWishFilter('autor',e.target.value);
});

// ── Selecionar vários desejos ─────────────────────────────────────────────
// Carregar numa nota marca/desmarca; com Shift marca o intervalo desde a última.
function wishBulkBarHtml(total){
  const n=wishSel.size, dis=n&&!wishBusy?'':'disabled';
  const acoes={
    desejado:`<button type="button" data-action="wishBulkAdvance" ${dis}>Marcar como comprados</button>
      <select id="wish-bulk-prio" aria-label="Prioridade" ${dis}><option value="">Prioridade…</option><option value="alta">Alta</option><option value="media">Média</option><option value="baixa">Baixa</option><option value="-">Sem prioridade</option></select>
      <button type="button" data-action="wishBulkPrio" ${dis}>Aplicar</button>`,
    comprado:`<button type="button" data-action="wishBulkAdvance" ${dis}>Arrumar na estante</button>
      <button type="button" data-action="wishBulkBack" ${dis}>Voltar a desejados</button>`,
    adicionado:'',
  }[wishTab];
  return `<div class="bulk-bar" id="wish-bulk-bar" role="region" aria-label="Ações para os desejos selecionados">
    <span class="bulk-count" id="wish-bulk-count" role="status" aria-live="polite">${n} de ${total} selecionado${n===1?'':'s'}</span>
    <button type="button" data-action="wishSelectAll" ${wishBusy?'disabled':''}>Selecionar todos</button>
    <button type="button" data-action="wishSelectNone" ${n&&!wishBusy?'':'disabled'}>Limpar</button>
    ${acoes}
    <button type="button" class="danger" data-action="wishBulkDelete" ${dis}>Apagar</button>
  </div>`;
}
// Os desejos à vista: os do separador aberto que passam nos filtros.
function wishTabItems(){ return filtrarDesejos(STATE.wish.filter(w=>(w.status||'desejado')===wishTab),wishFiltros); }
function refreshWishBulk(){
  document.querySelectorAll('.wish-pick').forEach(el=>{
    const on=wishSel.has(el.dataset.wishId); el.classList.toggle('is-selected',on);
    const cb=el.querySelector('.wish-check'); if(cb) cb.checked=on;
  });
  const bar=$('wish-bulk-bar'); if(bar) bar.outerHTML=wishBulkBarHtml(wishTabItems().length);
}
function toggleWishBulk(){ wishBulk=!wishBulk; wishSel=new Set(); wishLastIdx=-1; renderWishlist(); }
function wishSelectAll(){ wishTabItems().forEach(w=>wishSel.add(w.id)); refreshWishBulk(); }
function wishSelectNone(){ wishSel=new Set(); wishLastIdx=-1; refreshWishBulk(); }
function wishPick(idx,checked,range){
  const items=wishTabItems();
  if(range&&wishLastIdx>=0&&wishLastIdx!==idx){
    const [a,b]=wishLastIdx<idx?[wishLastIdx,idx]:[idx,wishLastIdx];
    items.slice(a,b+1).forEach(w=>{ if(checked) wishSel.add(w.id); else wishSel.delete(w.id); });
  } else if(items[idx]){ if(checked) wishSel.add(items[idx].id); else wishSel.delete(items[idx].id); }
  wishLastIdx=idx; refreshWishBulk();
}
// Shift + clique numa nota: o browser não passa esse clique à caixa (seleciona
// texto), por isso o intervalo é tratado aqui.
document.addEventListener('click',e=>{
  const card=e.target.closest&&e.target.closest('.wish-pick'); if(!card||!e.shiftKey) return;
  e.preventDefault();
  const cb=card.querySelector('.wish-check'); if(!cb) return;
  wishPick(Number(cb.dataset.idx),true,true);
},true);
document.addEventListener('change',e=>{
  const cb=e.target.closest&&e.target.closest('.wish-check'); if(!cb) return;
  wishPick(Number(cb.dataset.idx),cb.checked,false);
});
// Corre uma ação sobre os selecionados, um de cada vez, com contagem visível.
async function runWishBulk(verbo,fn){
  const ids=[...wishSel]; if(!ids.length||wishBusy) return;
  wishBusy=true; refreshWishBulk();
  let feitos=0, falhas=0;
  for(const id of ids){
    const w=STATE.wish.find(x=>x.id===id);
    try{ if(w) await fn(w); feitos++; }catch(_){ falhas++; }
    const c=$('wish-bulk-count'); if(c) c.textContent=`${verbo}… ${feitos+falhas} de ${ids.length}`;
  }
  wishBusy=false; wishSel=new Set(); wishLastIdx=-1; unsavedChanges=true;
  afterSave(); renderWishlist();
  showToast(falhas?`${feitos} feitos, ${falhas} falharam`:`${feitos} ${feitos===1?'desejo atualizado':'desejos atualizados'}`);
}
async function wishBulkAdvance(){
  if(wishTab==='comprado'&&!await askConfirm(`Arrumar ${wishSel.size} ${wishSel.size===1?'livro':'livros'} na estante? Cada um passa a ser um livro do Catálogo.`,{ok:'Arrumar na estante'})) return;
  const libId=STATE.libs[0]?.id||'';
  await runWishBulk(wishTab==='comprado'?'A arrumar':'A marcar', async w=>{
    const next={desejado:'comprado',comprado:'adicionado'}[w.status||'desejado']; if(!next) return;
    if(next==='adicionado') await DB.addBook({ title:w.title, author:w.author||'', cover:w.cover||'', isbn:w.isbn||'', library:libId, status:'nao-lido', added:new Date().toISOString() });
    await DB.updateWish(w.id,{status:next});
  });
}
async function wishBulkBack(){ await runWishBulk('A mover', w=>DB.updateWish(w.id,{status:'desejado'})); }
async function wishBulkPrio(){
  const v=$('wish-bulk-prio')?.value; if(!v) return;
  await runWishBulk('A mudar', w=>DB.updateWish(w.id,{priority:v==='-'?'':v}));
}
async function wishBulkDelete(){
  const n=wishSel.size; if(!n) return;
  if(!await askConfirm(`Apagar ${n} ${n===1?'desejo':'desejos'} da wishlist? Não é possível desfazer.`,{ok:'Apagar',danger:true})) return;
  await runWishBulk('A apagar', w=>DB.deleteWish(w.id));
}

// Atalhos para comparar preços: abrem a pesquisa de cada loja (pelo ISBN, se houver;
// senão por título + autor). Nada é enviado a estas lojas a partir da app.
function compareLinksHtml(w){
  const isbn=(w.isbn||'').replace(/[^0-9X]/gi,'');
  const q=isbn||[w.title,(w.author||'').split(',')[0]].filter(Boolean).join(' ').trim();
  if(!q) return '';
  const e=encodeURIComponent(q), plus=e.replace(/%20/g,'+');
  const lojas=[
    ['Wook',`https://www.wook.pt/pesquisa?keyword=${plus}`],
    ['Bertrand',`https://www.bertrand.pt/pesquisa/${plus}`],
    ['Amazon',`https://www.amazon.es/s?k=${plus}&i=stripbooks`],
  ];
  const t=escAttr(w.title||'este livro');
  return `<div class="wish-compare"><span class="wish-compare-lbl">Comparar:</span>${lojas.map(([n,u])=>
    `<a href="${escAttr(u)}" target="_blank" rel="noopener noreferrer" aria-label="Procurar ${t} na ${n} (abre noutro separador)">${n}</a>`).join('')}</div>`;
}
function wishCoverHtml(w,color){
  const ini=escHtml((w.title||'?').trim().charAt(0).toUpperCase());
  // Se a imagem falhar, o tratamento global de erros remove o <img> e fica a inicial.
  const img=w.cover?`<img src="${escAttr(safeUrl(w.cover))}" alt="" loading="lazy">`:'';
  return `<span class="wish-cover c-${color||colorFor(w)}${w.cover?' has-photo':''}"><span aria-hidden="true">${ini}</span>${img}</span>`;
}
// Nunca lança. Quem quiser saber se alguma fonte falhou passa uma lista em `falhas`.
async function findCover({title,author,isbn},falhas=[]){
  const falhou=(fonte,e)=>{ falhas.push(...(e instanceof FontesError?e.fontes:[fonte])); registarFalha('capa: '+fonte,e); };
  if(isbn){ try{ const d=await lookupISBN(isbn); if(d&&d.cover) return d.cover; }catch(e){ falhou('a pesquisa por ISBN',e); } }
  if(!title) return '';
  const surname=normTitle((author||'').split(',')[0]).split(' ').pop()||'';
  // 1) Google Books (tem mais edições portuguesas) — só aceita se o título bater certo
  try{
    const q=`intitle:${title}${author?` inauthor:${author.split(',')[0]}`:''}`;
    const r=await fetch(`/api/google-books?q=${encodeURIComponent(q)}&maxResults=5`,{headers:AUTH.authHeader()});
    if(temResposta(r)){ const d=await r.json();
      const it=(d.items||[]).find(i=>i.volumeInfo&&i.volumeInfo.imageLinks&&sameTitle(i.volumeInfo.title,title));
      if(it) return it.volumeInfo.imageLinks.thumbnail.replace('http://','https://'); }
  }catch(e){ falhou('Google Books',e); }
  // 2) Open Library — título igual; ou, com autor indicado, o 1.º resultado desse autor
  //    (ex.: «Klara e o Sol» → capa de «Klara and the Sun»). Nunca um livro qualquer.
  try{
    const r=await searchByText((title+' '+(author||'')).trim());
    const hit=r.find(x=>x.cover&&sameTitle(x.title,title))
      ||(surname.length>2&&r[0]&&r[0].cover&&normTitle(r[0].author).includes(surname)?r[0]:null);
    if(hit) return hit.cover;
  }catch(e){ falhou('Open Library',e); }
  return '';
}
// Desejos sem capa: procura em segundo plano (uma vez por sessão, um de cada vez).
// Desejos importados antes desta versão guardaram o 1.º resultado da Open Library
// sem confirmar o título — esses são verificados uma vez e corrigidos se não baterem.
const wishCoverTried=new Set(); let wishCoverRunning=false;
function wishCoverChecked(){ try{ return new Set(JSON.parse(localStorage.getItem('wishCoverOk')||'[]')); }catch{ return new Set(); } }
function markWishCoverChecked(id){ const s=wishCoverChecked(); s.add(id); guardarLocal('wishCoverOk',JSON.stringify([...s].slice(-500))); }
async function fillWishCovers(){
  if(wishCoverRunning) return; wishCoverRunning=true;
  try{
    const ok=wishCoverChecked();
    const suspeita=w=>!w.isbn&&/covers\.openlibrary\.org\/b\/id\//.test(w.cover||'')&&!ok.has(w.id);
    const todo=STATE.wish.filter(w=>w.title&&!wishCoverTried.has(w.id)&&(!w.cover||suspeita(w))).slice(0,15);
    for(const w of todo){
      wishCoverTried.add(w.id);
      const verificar=!!w.cover;
      let cover=await findCover(w);
      if(!cover&&verificar){
        // Só apaga a capa antiga se a pesquisa respondeu (não foi falta de rede).
        const r=await searchByText(w.title).catch(e=>{ registarFalha('capa: confirmar',e); return []; });
        if(!r.length){ await new Promise(r=>setTimeout(r,250)); continue; }
      }
      if(verificar) markWishCoverChecked(w.id);
      if(cover!==(w.cover||'')){
        await DB.updateWish(w.id,{cover}); w.cover=cover;
        const el=document.querySelector(`[data-wish-id="${w.id}"] .wish-cover`);
        if(el) el.outerHTML=wishCoverHtml(w);
      }
      await new Promise(r=>setTimeout(r,250));
    }
  }finally{ wishCoverRunning=false; }
}
async function findWishCoverInForm(){
  const st=$('we-cover-status'), v=k=>($(k)?$(k).value:'').trim();
  if(st) st.textContent='A procurar…';
  const falhas=[], cover=await findCover({title:v('we-title'),author:v('we-author'),isbn:v('we-isbn').replace(/[^0-9X]/gi,'')},falhas);
  if(cover){ $('we-cover').value=cover; if(st) st.textContent='Capa encontrada. Guarda para ficar.'; }
  else if(st) st.textContent=(falhas.length?'Não encontrei capa: '+new FontesError(falhas).message:'Não encontrei capa.')+' Podes colar o link de uma imagem.';
}


// ── Editar um desejo (antes só dava para apagar) ──────────────────────────
function openWishEdit(id){
  const w=STATE.wish.find(x=>x.id===id); if(!w) return;
  const cur=(w.priority||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'');   // "média" antigo = "media"
  const prioOpts=[['','Sem prioridade'],['alta','Alta'],['media','Média'],['baixa','Baixa']]
    .map(([v,l])=>`<option value="${v}" ${cur===v?'selected':''}>${l}</option>`).join('');
  openSheet(`
    <div class="edit-head">Editar desejo</div>
    <form class="edit-form" data-onsubmit="saveWishEdit" data-id="${id}">
      <div class="efield"><label for="we-title">Título</label><input id="we-title" value="${escAttr(w.title||'')}" required></div>
      <div class="efield"><label for="we-author">Autor</label><input id="we-author" value="${escAttr(w.author||'')}"></div>
      <div class="efield-row">
        <div class="efield"><label for="we-isbn">ISBN</label><input id="we-isbn" inputmode="numeric" value="${escAttr(w.isbn||'')}"></div>
        <div class="efield"><label for="we-prio">Prioridade</label><select id="we-prio">${prioOpts}</select></div>
      </div>
      <div class="efield"><label for="we-cover">Capa (link da imagem)</label>
        <div class="we-cover-row"><input id="we-cover" type="url" value="${escAttr(w.cover||'')}" placeholder="https://…">
        <button type="button" class="btn-lend" data-action="findWishCoverInForm">Procurar capa</button></div>
        <p class="lx-hint" id="we-cover-status" role="status"></p></div>
      <div class="efield"><label for="we-url">Link da livraria</label><input id="we-url" type="url" value="${escAttr(w.url||'')}" placeholder="https://…"></div>
      <div class="efield"><label for="we-notes">Notas</label><textarea id="we-notes" rows="3">${escHtml(w.notes||'')}</textarea></div>
      ${(w.status||'desejado')==='desejado'?compareLinksHtml(w):''}
      <div class="edit-actions">
        <button type="submit" class="btn-edit">Guardar</button>
        <button type="button" class="btn-lend" data-action="closeModal">Cancelar</button>
        <button type="button" class="btn-delete" data-action="deleteWish" data-id="${id}">Apagar</button>
      </div>
    </form>`,'we-title');
}
async function saveWishEdit(e,id){
  if(e&&e.preventDefault) e.preventDefault();
  const v=k=>($(k)?$(k).value:'').trim();
  const title=v('we-title'); if(!title){ $('we-title')?.focus(); return; }
  await DB.updateWish(id,{ title, author:v('we-author'), isbn:v('we-isbn').replace(/[^0-9X]/gi,''),
    priority:v('we-prio'), url:v('we-url'), notes:v('we-notes'), cover:v('we-cover') });
  markWishCoverChecked(id);
  unsavedChanges=true; afterSave(); renderWishlist(); closeModal(); showToast('Desejo atualizado');   // desenhar antes de fechar: o foco volta ao desejo
}
function gotoWishImport(){
  const btn=Array.prototype.find.call(document.querySelectorAll('.nav-btn'),b=>/wishlist/i.test(b.textContent));
  setNav(btn,'wishlist'); toggleWishImport();
}
async function advanceWish(id){
  const w=STATE.wish.find(x=>x.id===id); if(!w) return;
  const flow={desejado:'comprado',comprado:'adicionado'};
  const next=flow[w.status||'desejado']; if(!next) return;
  const lugar=wishTabItems().findIndex(x=>x.id===id);
  if(next==='adicionado'){
    const libId=STATE.libs[0]?.id||'';
    try{ await DB.addBook({ title:w.title, author:w.author||'', cover:w.cover||'', library:libId, status:'nao-lido', added:new Date().toISOString() }); }
    catch(e){ registarFalha('desejo para a estante',e); return; }   // o livro não entrou: o desejo fica em «Comprados»
  }
  await DB.updateWish(id,{status:next}); unsavedChanges=true; afterSave();
  // No Quadro, o ecrã segue o desejo. Na Lista fica onde está, para tratar vários de seguida.
  if(wishView==='lista'){
    renderWishlist();
    const botoes=document.querySelectorAll('.wish-lista .wish-advance');   // o foco passa ao desejo seguinte
    botoes[Math.min(lugar,botoes.length-1)]?.focus({preventScroll:true});
    showToast(next==='comprado'?`«${w.title}» passou para «Comprados»`:`«${w.title}» está na estante`);
    return;
  }
  wishTab=next; renderWishlist();
}
async function deleteWish(id){
  const w=STATE.wish.find(x=>x.id===id);
  if(!await askConfirm(`Apagar «${w&&w.title?w.title:'este desejo'}» da wishlist?`,{ok:'Apagar',danger:true})) return;
  await DB.deleteWish(id); unsavedChanges=true; afterSave(); renderWishlist();
  if($('book-modal').classList.contains('open')) closeModal();   // apagado a partir de «Editar desejo»
}

// ── Formulário de adicionar à wishlist ────────────────────────────────────
function toggleWishForm(){
  const f=$('wish-add-form'); if(!f) return;
  f.classList.toggle('hidden');
  if(!f.classList.contains('hidden')){ const t=$('wish-title'); if(t) t.focus(); }
}
async function saveNewWish(){
  const title=($('wish-title')?.value||'').trim();
  if(!title){ const st=$('wish-add-status'); if(st){ st.className='isbn-status is-error'; st.textContent='O título é obrigatório.'; } $('wish-title')?.focus(); return; }
  const isbn=($('wish-isbn')?.value||'').replace(/[^0-9X]/gi,'');
  // Tentar buscar capa se tiver ISBN ou título+autor
  const cover=await findCover({title,author:($('wish-author')?.value||'').trim(),isbn});
  const wish={
    title,
    author:($('wish-author')?.value||'').trim(),
    isbn,
    priority:$('wish-prio')?.value||'',
    url:($('wish-url')?.value||'').trim(),
    notes:($('wish-notes')?.value||'').trim(),
    cover,
    status:'desejado',
    added:new Date().toISOString(),
  };
  await DB.addWish(wish);
  unsavedChanges=true; afterSave();
  // Reset
  ['wish-title','wish-author','wish-isbn','wish-url','wish-notes'].forEach(id=>{ const el=$(id); if(el) el.value=''; });
  const sel=$('wish-prio'); if(sel) sel.selectedIndex=0;
  const st=$('wish-add-status'); if(st){ st.className='isbn-status is-done'; st.textContent='Adicionado à wishlist ✓'; }
  saveToast('Adicionado à wishlist');
  renderWishlist();
  // Reabrir o formulário (o render reconstrói o DOM)
  const f2=$('wish-add-form'); if(f2) f2.classList.remove('hidden');
  $('wish-title')?.focus();
}

// ── Importação de wishlist por texto (um título por linha) ────────────────
function toggleWishImport(){
  const wrap=$('wish-import-wrap'); if(!wrap) return;
  wrap.classList.toggle('open');
  if(wrap.classList.contains('open')){ const ta=$('wish-import-text'); if(ta) ta.focus(); }
}
async function runWishImport(){
  const ta=$('wish-import-text'), st=$('wish-import-status');
  if(!ta||!st) return;
  const raw=(ta.value||'').trim();
  if(!raw){ st.className='isbn-status is-error'; st.textContent='Cola pelo menos um título.'; return; }
  const lines=raw.split('\n').map(l=>l.trim()).filter(Boolean);
  if(!lines.length){ st.className='isbn-status is-error'; st.textContent='Nenhum título válido encontrado.'; return; }
  const btn=$('wish-import-btn'); if(btn){ btn.disabled=true; btn.textContent='A importar…'; }
  st.className='isbn-status is-loading'; st.innerHTML=`<span class="isbn-spin"></span>A importar ${lines.length} item(ns)…`;
  const imp=iniciarImportacao('Lista da Wishlist'); let ok=0, fail=0;
  for(const line of lines){
    // Aceita "Título — Autor" ou "Título - Autor" ou só "Título".
    // O hífen só separa com espaços dos dois lados («Tornar-se» fica inteiro).
    const parts=line.split(/\s+-\s+|\s*[—–]\s*/);
    const title=parts[0]?.trim();
    const author=parts[1]?.trim()||'';
    if(!title){ fail++; continue; }
    const cover=await findCover({title,author});
    try{
      await imp.desejo({ title, author, cover, status:'desejado', added:new Date().toISOString() });
      ok++;
    }catch(_){ fail++; }
    // Throttle para não sobrecarregar
    await new Promise(r=>setTimeout(r,150));
    st.innerHTML=`<span class="isbn-spin"></span>Importados ${ok} de ${lines.length}…`;
  }
  const anular=imp.fim(); unsavedChanges=true; afterSave();
  if(btn){ btn.disabled=false; btn.textContent='Importar para wishlist'; }
  st.className='isbn-status is-done';
  st.textContent=`Importação concluída: ${ok} adicionado(s)${fail?', '+fail+' erro(s)':''}.`;
  ta.value='';
  if(currentView==='wishlist'){ renderWishlist(); showToast(`${ok} ${ok===1?'desejo afixado':'desejos afixados'} na wishlist${fail?` · ${fail} com erro`:''}${anular}`); }
}

registar({
  setWishTab: ({ id }) => setWishTab(id),
  setWishView: ({ arg }) => setWishView(arg),
  clearWishFilters: () => clearWishFilters(),
  toggleWishBulk: () => toggleWishBulk(),
  wishSelectAll: () => wishSelectAll(),
  wishSelectNone: () => wishSelectNone(),
  wishBulkAdvance: () => wishBulkAdvance(),
  wishBulkBack: () => wishBulkBack(),
  wishBulkPrio: () => wishBulkPrio(),
  wishBulkDelete: () => wishBulkDelete(),
  advanceWish: ({ id }) => advanceWish(id),
  deleteWish: ({ id }) => deleteWish(id),
  openWishEdit: ({ id }) => openWishEdit(id),
  findWishCoverInForm: () => findWishCoverInForm(),
  gotoWishImport: () => gotoWishImport(),
  toggleWishForm: () => toggleWishForm(),
  saveNewWish: () => saveNewWish(),
  toggleWishImport: () => toggleWishImport(),
  runWishImport: () => runWishImport(),
  'submit:saveWishEdit': ({ e, id }) => saveWishEdit(e, id),
});
// Chamadas pelo app.js (navegação) e pelos testes.
export { renderWishlist };
Object.assign(window, { renderWishlist, setWishTab, setWishView, openWishEdit, advanceWish, deleteWish, wishBulkDelete });
