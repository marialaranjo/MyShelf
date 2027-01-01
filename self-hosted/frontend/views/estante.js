// Estante (catálogo): vistas Estante, Lista e Quadro, ordenar, filtrar e selecionar vários.
// Módulo ES (PR 11 do plano, ecrã a ecrã). Usa do app.js, quando corre (nunca ao
// carregar): STATE, DB, $, openModal, showToast, askConfirm, afterSave, colorFor, pct,
// currentView, unsavedChanges e os outros ajudantes gerais.
import { escHtml, escAttr, safeUrl, html } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { guardarLocal as lsSet, lerLocal as lsGet, registarFalha } from '../lib/avisos.js';
import { localCorresponde, noLocal, textoLocal } from '../lib/local.js';
import { etiquetaCorresponde, temEtiqueta, limparEtiquetas, chaveEtiqueta, etiquetasDosLivros } from '../lib/etiquetas.js';
import { ESTADOS, estadoDaChave } from '../lib/estados.js';
import { campoEtiquetas, lerCampoEtiquetas, filtroEtiquetaHtml, nomeEtiqueta } from './etiquetas.js';
import { camposLocal, lerCamposLocal, filtroLocalHtml, nomeFiltroLocal } from './localizacao.js';

let activeFilter = '';
let localFilter = '';   // estante ou prateleira escolhida em «Onde está» (ver noLocal, em lib/local.js)
let etiquetaFilter = '';   // chave da etiqueta escolhida (ver chaveEtiqueta, em lib/etiquetas.js)
let bulkMode = false;
let bulkSelected = new Set();

// ── Catálogo: capas em cortiça (vista «Quadro») e prateleiras ──────────────
function coverFace(b){
  const t=escHtml(b.title||''); const a=escHtml(b.author||'');
  const initial=escHtml((b.title||'?').trim().charAt(0).toUpperCase());
  const src=b.cover||'';
  const img=src?`<img class="cover-photo" src="${escAttr(safeUrl(src))}" alt="Capa de ${escAttr(b.title||'')}" loading="lazy">`:'';
  return `<div class="cover-face c-${b.color}">
      <div class="cover-fallback">
        <div class="cf-top"><span class="cf-mono">${initial}</span></div>
        <div class="cf-strip"><span class="cf-t">${t}</span><span class="cf-a">${a}</span></div>
      </div>${img}
    </div>`;
}
function bookItemHtml(b){
  const pipCls='pip-'+estadoDaChave(b._shelf).cor;
  const progress=b._shelf==='a-ler'&&b.pagesRead?`<div class="cover-progress" style="width:${pct(b)}%"></div>`:'';
  const lent=b.lent?'<span class="cover-lent" title="Emprestado" aria-hidden="true"></span>':'';
  const qty=(b.quantity&&b.quantity>1)?`<span class="cover-qty" title="${b.quantity} exemplares" aria-label="${b.quantity} exemplares">×${b.quantity}</span>`:'';
  const pending=b._pending?'<span class="cover-pending" title="Por sincronizar (sem rede)" aria-label="Por sincronizar">⏳</span>':'';
  if(bulkMode){
    const checked=bulkSelected.has(b.id);
    return `<div class="cover-pin${checked?' cover-selected':''}" data-action="toggleBulkSelect" data-id="${b.id}" role="button" tabindex="0" aria-pressed="${checked}"
      aria-label="${escAttr(b.title||'')}, ${escAttr(b.author||'')}" title="${escAttr((b.title||'')+' — '+(b.author||''))}">
      <span class="cover-tack" aria-hidden="true"></span>
      ${coverFace(b)}
      <span class="cover-pip ${pipCls}" aria-hidden="true"></span>${progress}${lent}${qty}${pending}
      <span class="cover-check" aria-hidden="true">${checked?'✓':''}</span>
    </div>`;
  }
  return `<div class="cover-pin" data-action="openModal" data-id="${b.id}" role="button" tabindex="0"
    aria-label="${escAttr(b.title||'')}, ${escAttr(b.author||'')}" title="${escAttr((b.title||'')+' — '+(b.author||''))}">
    <span class="cover-tack" aria-hidden="true"></span>
    ${coverFace(b)}
    <span class="cover-pip ${pipCls}" aria-hidden="true"></span>${progress}${lent}${qty}${pending}
  </div>`;
}
function buildShelf(books,label,idx,active){
  const cells=books.length?books.map(bookItemHtml).join(''):`<div class="cork-empty">Nenhum livro nesta prateleira</div>`;
  const cls=['cork-section']; if(active) cls.push('is-active');
  const n=books.length;
  return `<section class="${cls.join(' ')}" style="animation-delay:${idx*0.08}s">
    <div class="board cork-wall">
      <div class="cork-tag"><h2 class="cork-tag-name">${label}</h2><span class="cork-tag-count">${n} ${n===1?'livro':'livros'}</span></div>
      <div class="cork-grid">${cells}</div>
    </div>
  </section>`;
}
function buildShelves(){
  currentView='catalogo';
  const q=($('search-input')?.value||'').toLowerCase();
  let all=STATE.books;
  if(q) all=all.filter(b=>(b.title||'').toLowerCase().includes(q)||(b.author||'').toLowerCase().includes(q)||(b.isbn||'').toLowerCase().includes(q)||localCorresponde(b.location,q)||etiquetaCorresponde(b.tags,q));

  // Determinar conjunto + título conforme o filtro activo
  let filtered=all, title='Todos';
  if(activeFilter && activeFilter.indexOf('col:')===0){
    const libId=activeFilter.slice(4);
    const lib=STATE.libs.find(l=>l.id===libId);
    title=lib?((lib.icon?lib.icon+' ':'')+lib.name):'Coleção';
    filtered=all.filter(b=>b.library===libId);
  } else if(activeFilter){
    title=estadoDaChave(activeFilter).plural;
    filtered=all.filter(b=>b._shelf===activeFilter);
  }

  // Junta-se ao filtro de cima. Se a estante escolhida já não existe (ou é de outra coleção), sai.
  const colecao=activeFilter.indexOf('col:')===0?activeFilter.slice(4):null;
  const nomeLocal=localFilter?nomeFiltroLocal(localFilter,colecao):'';
  if(!nomeLocal) localFilter='';
  else { filtered=filtered.filter(b=>noLocal(b,localFilter)); title=title==='Todos'?nomeLocal:`${title} · ${nomeLocal}`; }
  // A etiqueta atravessa as coleções: mantém-se ao mudar de coleção. Só sai se já nenhum livro a tiver.
  const nomeEtq=etiquetaFilter?nomeEtiqueta(etiquetaFilter):'';
  if(!nomeEtq) etiquetaFilter='';
  else { filtered=filtered.filter(b=>temEtiqueta(b,etiquetaFilter)); title=title==='Todos'?nomeEtq:`${title} · ${nomeEtq}`; }

  filtered=sortBooks(filtered);
  // Cabeçalho ÚNICO em todos os casos (incluindo "Todos")
  let html=`<div class="shelf-context"><h2 class="shelf-title">${escHtml(title)} <span class="shelf-count">· ${filtered.length} ${filtered.length===1?'livro':'livros'}</span></h2>
    <button type="button" class="bulk-toggle" data-action="toggleBulkMode">${bulkMode?'Cancelar seleção':'Selecionar'}</button>${catalogControls(colecao)}</div>`;
  if(!filtered.length){
    html+=`<div class="shelf-empty"><p class="shelf-empty-t">Esta prateleira ainda espera pelo primeiro livro.</p>
      <p>${activeFilter||localFilter||etiquetaFilter||q?'Nenhum livro corresponde a este filtro ou pesquisa.':'Adiciona o primeiro em «Adicionar».'}</p></div>`;
  } else if(catalogView==='estante'){
    html+=buildBookcase(filtered);
  } else if(catalogView==='lista'){
    html+=buildBookList(filtered);
  } else {
    html+=buildShelf(filtered,title,0,true);
  }
  if(bulkMode) html+=bulkBarHtml();

  $('main').innerHTML='<h1 class="sr-only">A minha estante</h1>'+html;
  estanteAtiva();
  document.querySelectorAll('.cover-pin').forEach(el=>{
    el.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); el.click(); } });
  });
}
// ═══════════════════════════════════════════════════════════════════════════
// ESTANTE (Fase 3) — lombadas em prateleiras, com decoração por ambiente.
// A vista "Quadro" (cortiça, acima) continua disponível como alternativa.
// ═══════════════════════════════════════════════════════════════════════════
let catalogView = lsGet('catalogView','estante');   // 'estante' | 'lista' | 'quadro'
let shelfSort   = lsGet('shelfSort','nenhuma');     // ver SORT_OPTS ('altura' = mais páginas primeiro)
const SORT_OPTS=[['nenhuma','Sem ordem'],['titulo','Título (A–Z)'],['autor','Autor (apelido)'],['altura','Páginas (mais primeiro)'],['recentes','Adicionados há menos tempo'],['estado','Estado (a ler primeiro)'],['cor','Cor']];
const COVER_HEX={navy:'#1c3358',sage:'#364f38',terra:'#7a3010',gold:'#6a4c10',burg:'#5a1522',slate:'#283848',moss:'#2e4a22',rust:'#6e2810',plum:'#401650',olive:'#3e4412',teal:'#143e46',brown:'#4a2e10',indigo:'#1e204a',rose:'#5e1828',forest:'#1a3a1a',wine:'#4a0e1c',steel:'#1e2a36'};
function hexHue(hex){
  const r=parseInt(hex.slice(1,3),16)/255,g=parseInt(hex.slice(3,5),16)/255,b=parseInt(hex.slice(5,7),16)/255;
  const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn; if(!d) return 0;
  const h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4; return (h*60+360)%360;
}
function sortBooks(list){
  const surname=a=>(a||'').trim().split(/\s+/).pop()||'';
  if(shelfSort==='cor')    return [...list].sort((x,y)=>hexHue(COVER_HEX[x.color]||'#000')-hexHue(COVER_HEX[y.color]||'#000'));
  if(shelfSort==='altura') return [...list].sort((x,y)=>(y.pages||0)-(x.pages||0));
  if(shelfSort==='autor')  return [...list].sort((x,y)=>surname(x.author).localeCompare(surname(y.author),'pt'));
  const byTitle=(x,y)=>(x.title||'').localeCompare(y.title||'','pt',{sensitivity:'base',numeric:true});
  if(shelfSort==='titulo') return [...list].sort(byTitle);
  if(shelfSort==='recentes'){   // data de adição (added) ou de criação no servidor; sem data vão para o fim
    const when=b=>Date.parse(b.added||b.created||'')||0;
    return [...list].sort((x,y)=>when(y)-when(x)||byTitle(x,y));
  }
  if(shelfSort==='estado'){
    const ord={'a-ler':0,'para-ler':1,'lido':2,'desisti':3};
    return [...list].sort((x,y)=>(ord[x._shelf]??1)-(ord[y._shelf]??1)||byTitle(x,y));
  }
  return list;
}
function setCatalogView(v){ catalogView=['quadro','lista'].includes(v)?v:'estante'; lsSet('catalogView',catalogView); buildShelves(); }
function setShelfSort(v){ shelfSort=SORT_OPTS.some(([k])=>k===v)?v:'nenhuma'; lsSet('shelfSort',shelfSort); buildShelves(); setTimeout(()=>$('cat-sort')?.focus(),0); }
// Vista Lista: uma linha por livro (mini-capa, título, autor, coleção, estado). Lê-se depressa e serve para ecrãs pequenos.
function buildBookList(books){
  const libName=id=>{ const l=STATE.libs.find(x=>x.id===id); return l?l.name:''; };
  const rows=books.map(b=>{
    const sel=bulkMode&&bulkSelected.has(b.id);
    const act=bulkMode?'toggleBulkSelect':'openModal';
    const st=estadoDaChave(b._shelf);
    const mini=b.cover?`<img src="${escAttr(safeUrl(b.cover))}" alt="" loading="lazy">`:escHtml((b.title||'?').trim().charAt(0).toUpperCase());
    const extra=[libName(b.library),textoLocal(b.location),limparEtiquetas(b.tags).join(', '),b.lent?'emprestado':'',b._pending?'por sincronizar':''].filter(Boolean).map(escHtml).join(' · ');
    return `<li><button type="button" class="bl-row${sel?' is-selected':''}" data-action="${act}" data-id="${b.id}" ${bulkMode?`aria-pressed="${sel}"`:''}>
      <span class="bl-mini c-${b.color||'navy'}" aria-hidden="true">${mini}</span>
      <span class="bl-main"><span class="bl-t">${escHtml(b.title||'Sem título')}${b.quantity>1?` <span class="bl-qty num">· ×${b.quantity}</span>`:''}</span>
        <span class="bl-a">${escHtml(b.author||'Autor desconhecido')}${extra?` · ${extra}`:''}</span></span>
      <span class="bl-st bl-${st.cor}">${st.nome}</span>${sel?'<span class="bl-check" aria-hidden="true">✓</span>':''}
    </button></li>`;
  }).join('');
  return `<div class="book-list-wrap"><ul class="book-list">${rows}</ul></div>`;
}
function shelfAria(b){
  return `${b.title||'Sem título'}, ${b.author||'autor desconhecido'} — ${estadoDaChave(b._shelf).nome}`
    +(b.location?`, ${textoLocal(b.location)}`:'')+(b.quantity>1?`, ${b.quantity} exemplares`:'')+(b.lent?', emprestado':'')+(b._pending?', por sincronizar':'');
}
function spineHtml(b){
  const p=Math.min((b.pages||300)/1000,1);                     // sem nº de páginas → altura média
  const h=Math.round(176+p*68), w=Math.round(48+p*28);
  const sel=bulkMode&&bulkSelected.has(b.id);
  const act=bulkMode?'toggleBulkSelect':'openModal';
  const pip='pip-'+estadoDaChave(b._shelf).cor;
  return `<div class="slot"><button type="button" class="spine c-${b.color||'navy'}${sel?' is-selected':''}" style="--h:${h};--w:${w}" tabindex="-1"
      data-action="${act}" data-id="${b.id}" ${bulkMode?`aria-pressed="${sel}"`:''} aria-label="${escAttr(shelfAria(b))}" title="${escAttr((b.title||'')+' — '+(b.author||''))}">
    ${b._shelf==='a-ler'?'<span class="spine-ribbon" aria-hidden="true"></span>':''}
    <span class="spine-band" aria-hidden="true"></span>
    <span class="spine-lbl" aria-hidden="true"><span>${escHtml(b.title||'Sem título')}</span></span>
    <span class="spine-pip ${pip}" aria-hidden="true"></span>
    ${b.quantity>1?`<span class="spine-badge spine-qty" aria-hidden="true">×${b.quantity}</span>`:''}
    ${b._pending?'<span class="spine-badge spine-pending" aria-hidden="true">⏳</span>':''}
    ${b.lent?'<span class="spine-lent" aria-hidden="true"></span>':''}
    ${sel?'<span class="spine-check" aria-hidden="true">✓</span>':''}
  </button></div>`;
}
function faceoutHtml(b){
  const act=bulkMode?'toggleBulkSelect':'openModal';
  const sel=bulkMode&&bulkSelected.has(b.id);
  return `<div class="slot"><button type="button" class="faceout${sel?' is-selected':''}" tabindex="-1" data-action="${act}" data-id="${b.id}"
      ${bulkMode?`aria-pressed="${sel}"`:''} aria-label="${escAttr(shelfAria(b))}" title="${escAttr((b.title||'')+' — '+(b.author||''))}">
    ${coverFace(b)}${b._pending?'<span class="spine-badge spine-pending" aria-hidden="true">⏳</span>':''}${sel?'<span class="spine-check" aria-hidden="true">✓</span>':''}
  </button></div>`;
}
const SHELF_DECOR=[
  `<svg class="deco" width="58" height="96" viewBox="0 0 58 96" aria-hidden="true"><path d="M29 60C20 40 6 38 4 22c10 2 20 12 25 30 3-22 10-40 24-48 0 18-10 34-22 52 6-12 16-18 26-18-4 12-14 18-28 22z" fill="#4f7a4a"/><path d="M12 60h34l-5 34H17z" fill="#b5653a"/><path d="M10 58h38v6H10z" fill="#9a5230"/></svg>`,
  `<svg class="deco" width="40" height="92" viewBox="0 0 40 92" aria-hidden="true"><ellipse cx="20" cy="18" rx="10" ry="16" fill="#ffcf73" opacity=".35"/><path d="M20 6c4 6 5 10 0 16-5-6-4-10 0-16z" fill="#ffb84d"/><rect x="11" y="24" width="18" height="60" rx="2" fill="#f4ead6"/><rect x="5" y="84" width="30" height="6" rx="2" fill="#a07a3a"/></svg>`,
  `<svg class="deco" width="74" height="78" viewBox="0 0 74 78" aria-hidden="true"><path d="M14 78c-8 0-10-10-4-16 2-14 8-24 18-28l-2-14 8 8h10l8-8-2 14c6 4 10 12 10 22 0 8-4 14-10 16 8-2 14 2 14 6H14z" fill="#2b221c"/><circle cx="36" cy="34" r="2" fill="#e8c35a"/><circle cx="46" cy="34" r="2" fill="#e8c35a"/></svg>`,
  `<svg class="deco" width="30" height="86" viewBox="0 0 30 86" aria-hidden="true"><path d="M2 86V30C2 12 28 12 28 30v56z" fill="#a8843f"/><path d="M6 86V34c0-12 18-12 18 0v52z" fill="#c9a24f"/></svg>`,
  `<svg class="deco" width="96" height="66" viewBox="0 0 96 66" aria-hidden="true"><rect x="4" y="44" width="88" height="20" rx="2" fill="#6b3030"/><rect x="10" y="26" width="76" height="18" rx="2" fill="#2f4f5e"/><rect x="2" y="10" width="84" height="16" rx="2" fill="#94591f"/><rect x="12" y="49" width="40" height="9" fill="#f6efdc"/><rect x="18" y="30" width="34" height="9" fill="#f6efdc"/><rect x="8" y="14" width="38" height="8" fill="#f6efdc"/></svg>`,
];
function buildBookcase(books){
  let html='',di=0;
  books.forEach((b,i)=>{
    if(i>0&&i%7===0){ html+=`<div class="slot slot-decor">${SHELF_DECOR[di%SHELF_DECOR.length]}</div>`; di++; }
    html+=(shelfSort==='nenhuma'&&!bulkMode&&i%9===4)?faceoutHtml(b):spineHtml(b);
  });
  html+=`<div class="slot slot-decor">${SHELF_DECOR[(di+1)%SHELF_DECOR.length]}</div>`;
  const rotulo='Estante com '+books.length+(books.length===1?' livro':' livros');
  const lights=Array.from({length:18},(_,i)=>`<span style="left:${3+i*5.4}%;top:${12+Math.sin(i/17*Math.PI)*6}px;animation-delay:${(i%5)*.6}s"></span>`).join('');
  return `<div class="room"><div class="room-lights" aria-hidden="true">${lights}</div>
    <div class="bookcase" role="group" aria-label="${escAttr(rotulo)}" aria-describedby="estante-teclas">
      <p id="estante-teclas" class="sr-only">Usa as setas para passar de livro em livro e de prateleira em prateleira; Início e Fim vão ao princípio e ao fim da prateleira.</p>
      <div class="shelf-row">${html}</div></div>
    <div class="room-floor" aria-hidden="true"></div></div>`;
}
function catalogControls(colecao){
  const seg=(items,cur,act)=>items.map(([v,l])=>`<button type="button" aria-pressed="${v===cur}" data-action="${act}" data-arg="${v}">${l}</button>`).join('');
  // No telemóvel ficam recolhidos atrás de «Ordenar e vista» (no computador estão sempre abertos)
  const wide=window.matchMedia&&matchMedia('(min-width:701px)').matches;
  const sortLabel=(SORT_OPTS.find(([k])=>k===shelfSort)||SORT_OPTS[0])[1];
  const resumo=`${{estante:'Estante',lista:'Lista',quadro:'Quadro'}[catalogView]||'Estante'} · ${sortLabel}`;
  const filtros=String(filtroLocalHtml(localFilter,colecao))+String(filtroEtiquetaHtml(etiquetaFilter,colecao));
  return `<details class="cat-more" ${wide||catMoreOpen?'open':''}>
    <summary>${escHtml(filtros?'Filtrar e ordenar':'Ordenar e vista')} <span class="cat-more-now">${resumo}</span></summary>
    <div class="cat-controls">
    <div class="cat-group" role="group" aria-label="Vista"><span class="cat-label">Vista</span><div class="cat-seg">${seg([['estante','Estante'],['lista','Lista'],['quadro','Quadro']],catalogView,'setCatalogView')}</div></div>
    ${filtros}<div class="cat-group"><label class="cat-label" for="cat-sort">Ordenar</label>
      <select id="cat-sort" class="cat-select">${SORT_OPTS.map(([v,l])=>`<option value="${v}"${v===shelfSort?' selected':''}>${l}</option>`).join('')}</select></div>
  </div></details>`;
}
let catMoreOpen=false;   // lembra se ficou aberto no telemóvel enquanto se muda a ordem
document.addEventListener('toggle',e=>{ if(e.target.classList&&e.target.classList.contains('cat-more')) catMoreOpen=e.target.open; },true);
function bulkBarHtml(){
  const n=bulkSelected.size;
  return `<div class="bulk-bar" id="bulk-bar">
    <span class="bulk-count">${n} selecionado${n===1?'':'s'}</span>
    <select id="bulk-status" aria-label="Mudar o estado dos selecionados" ${n?'':'disabled'}>
      <option value="">Mudar estado…</option>
      ${String(html`${ESTADOS.map(s=>html`<option value="${s.status}">${s.nome}</option>`)}`)}
    </select>
    <button type="button" data-action="applyBulkStatus" ${n?'':'disabled'}>Aplicar</button>
    <button type="button" data-action="openBulkMove" ${n?'':'disabled'}>Mover para…</button>
    ${String(html`<button type="button" data-action="openBulkTags" ${n?'':'disabled'}>Etiquetar…</button>`)}
    <button type="button" class="danger" data-action="applyBulkDelete" ${n?'':'disabled'}>Apagar</button>
  </div>`;
}
function toggleBulkMode(){
  bulkMode=!bulkMode; bulkSelected=new Set();
  buildShelves();
}
function toggleBulkSelect(id){
  if(bulkSelected.has(id)) bulkSelected.delete(id); else bulkSelected.add(id);
  buildShelves();
}
async function applyBulkStatus(){
  const status=$('bulk-status')?.value; if(!status||!bulkSelected.size) return;
  for(const id of bulkSelected) await DB.updateBook(id,{status});
  unsavedChanges=true; bulkMode=false; bulkSelected=new Set(); afterSave(); buildShelves();
  showToast('Estado atualizado');
}
// «Mover para…»: coleção, estante e prateleira de uma vez. Mudar só a coleção deixava nos
// livros a estante da casa antiga. O que os livros escolhidos já têm em comum vem preenchido.
function openBulkMove(){
  const livros=STATE.books.filter(b=>bulkSelected.has(b.id)); if(!livros.length) return;
  const comum=campo=>livros.every(b=>(b[campo]||'')===(livros[0][campo]||''))?livros[0][campo]||'':null;
  const lib=comum('library'), n=livros.length;
  openSheet(String(html`
    <div class="edit-head">Mover ${n} ${n===1?'livro':'livros'}</div>
    <form class="edit-form" data-onsubmit="saveBulkMove">
      <div class="efield"><label for="mv-lib">Coleção</label><select id="mv-lib">
        ${lib===null?html`<option value="manter">Manter a coleção de cada um</option>`:''}<option value="">Sem coleção</option>
        ${STATE.libs.map(l=>html`<option value="${l.id}" ${l.id===lib?'selected':''}>${(l.icon?l.icon+' ':'')+l.name}</option>`)}</select></div>
      ${camposLocal('mv',comum('location')||'')}
      <p class="lx-hint">${n===1?'O livro fica':'Os livros ficam todos'} nesta estante e prateleira. Em branco, ${n===1?'fica':'ficam'} por arrumar.</p>
      <div class="edit-actions">
        <button type="submit" class="btn-edit">Mover</button>
        <button type="button" class="btn-lend" data-action="closeModal">Cancelar</button>
      </div>
    </form>`),'mv-lib');
}
async function saveBulkMove(e){
  e.preventDefault();
  const library=$('mv-lib').value, location=lerCamposLocal('mv');
  const dados=library==='manter'?{location}:{library,location};
  const total=bulkSelected.size;
  const falhas=await gravarSelecionados(e.target,()=>dados,'mover livro');
  showToast(falhas?`${falhas} de ${total} não ${falhas===1?'foi movido':'foram movidos'}: continuam selecionados`:total===1?'Livro movido':`${total} livros movidos`);
}
// Grava os livros selecionados, um a um, a partir de uma janela. dadosDe(livro) → o que muda,
// ou null se não muda nada. Devolve quantos falharam.
async function gravarSelecionados(form,dadosDe,oque){
  form.querySelector('[type="submit"]').disabled=true;   // um segundo toque não repete
  for(const id of [...bulkSelected]){
    const b=STATE.books.find(x=>x.id===id), dados=b&&dadosDe(b);
    try{ if(dados) await DB.updateBook(id,dados); bulkSelected.delete(id); }
    catch(err){ registarFalha(oque,err); }
  }
  const falhas=bulkSelected.size;   // os que falharam continuam selecionados, para tentar outra vez
  unsavedChanges=true; if(!falhas) bulkMode=false;
  afterSave(); closeModal(); buildShelves();
  return falhas;
}
// «Etiquetar…»: junta etiquetas às que cada livro já tem, ou tira as que se escolherem.
function openBulkTags(){
  const livros=STATE.books.filter(b=>bulkSelected.has(b.id)); if(!livros.length) return;
  const n=livros.length, tem=etiquetasDosLivros(livros);
  openSheet(String(html`
    <div class="edit-head">Etiquetar ${n} ${n===1?'livro':'livros'}</div>
    <form class="edit-form" data-onsubmit="saveBulkTags">
      ${campoEtiquetas('bt',[],'Juntar etiquetas')}
      ${tem.length?html`<fieldset class="etq-tirar"><legend>Tirar etiquetas</legend>${tem.map(t=>html`<label class="ext-opt"><input type="checkbox" name="bt-tirar" value="${t.chave}"><span>${t.nome}${n>1?` (${t.n} de ${n})`:''}</span></label>`)}</fieldset>`:''}
      <div class="edit-actions">
        <button type="submit" class="btn-edit">Guardar</button>
        <button type="button" class="btn-lend" data-action="closeModal">Cancelar</button>
      </div>
    </form>`),'bt-etiquetas');
}
async function saveBulkTags(e){
  e.preventDefault();
  const juntar=lerCampoEtiquetas('bt'), tirar=new Set([...e.target.querySelectorAll('[name="bt-tirar"]:checked')].map(x=>x.value));
  if(!juntar.length&&!tirar.size){ showToast('Escreve ou escolhe uma etiqueta'); $('bt-etiquetas').focus(); return; }
  const total=bulkSelected.size;
  const falhas=await gravarSelecionados(e.target,b=>{
    const antes=limparEtiquetas(b.tags), tags=limparEtiquetas([...antes.filter(t=>!tirar.has(chaveEtiqueta(t))),...juntar]);
    return tags.join()===antes.join()?null:{tags};
  },'etiquetar livro');
  showToast(falhas?`${falhas} de ${total} não ${falhas===1?'foi alterado':'foram alterados'}: continuam selecionados`:'Etiquetas atualizadas');
}
async function applyBulkDelete(){
  if(!bulkSelected.size) return;
  if(!await askConfirm(`Apagar ${bulkSelected.size} livro(s)? Não é possível desfazer.`,{ok:'Apagar',danger:true})) return;
  for(const id of bulkSelected) await DB.deleteBook(id);
  unsavedChanges=true; bulkMode=false; bulkSelected=new Set(); afterSave(); buildShelves();
  showToast('Livros apagados');
}
function setFilter(btn,status){
  if(currentView!=='catalogo'){   // vindo das Coleções («Ver na estante»)
    document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
    const cat=document.querySelector('.nav-btn'); if(cat) cat.classList.add('active');
    currentView='catalogo'; const fb=document.querySelector('.filter-bar'); if(fb) fb.style.display='';
    window.scrollTo({top:0});
  }
  activeFilter=status;
  renderFilterChips();
  buildShelves();
}
document.addEventListener('change',e=>{
  const id=e.target&&e.target.id;
  if(id==='cat-local') localFilter=e.target.value; else if(id==='cat-etiqueta') etiquetaFilter=e.target.value; else return;
  buildShelves(); setTimeout(()=>$(id)?.focus(),0);
});
// Reconstrói a barra de filtros: estados + uma chip por coleção
function renderFilterChips(){
  const bar=document.querySelector('.filter-bar'); if(!bar) return;
  const status=[['','Todos'],...ESTADOS.map(s=>[s.chave,s.plural])];
  let html=status.map(([k,l])=>`<button class="fchip${activeFilter===k?' active':''}" data-action="setFilter" data-arg="${k}">${l}</button>`).join('');
  if(STATE.libs.length){
    html+=`<span class="fchip-sep" aria-hidden="true"></span>`;
    html+=STATE.libs.map(l=>{
      const key='col:'+l.id;
      return `<button class="fchip fchip-col${activeFilter===key?' active':''}" data-action="setFilter" data-arg="${key}">${escHtml((l.icon?l.icon+' ':'')+l.name)}</button>`;
    }).join('');
  }
  bar.innerHTML=html;
}

// ── Teclado na estante ───────────────────────────────────────────────────────
// A estante é uma só paragem de Tab (antes era uma por livro: mais de 150). Lá
// dentro, as setas ← → passam de livro em livro, ↑ ↓ passam para o livro mais
// próximo na prateleira de cima ou de baixo (as prateleiras são as linhas que o
// ecrã forma), Início/Fim vão ao princípio e ao fim da prateleira, e Ctrl+Início/Fim
// ao primeiro e ao último livro. Enter ou Espaço abrem o livro, como antes.
let livroAtivo=null;   // id do livro que recebe o Tab; lembra-se entre redesenhos
const livrosDaEstante=()=>[...document.querySelectorAll('.bookcase .spine, .bookcase .faceout')];
function estanteAtiva(){
  const livros=livrosDaEstante(); if(!livros.length) return;
  const alvo=livros.find(l=>l.dataset.id===livroAtivo)||livros[0];
  livros.forEach(l=>l.tabIndex=l===alvo?0:-1);
}
function focarLivro(l){
  if(!l) return;
  livrosDaEstante().forEach(x=>{ if(x!==l) x.tabIndex=-1; });
  l.tabIndex=0; livroAtivo=l.dataset.id; l.focus();
}
// Prateleira = livros cujo lugar (.slot) está à mesma altura. Mede-se o lugar e não o
// livro, porque o livro com foco sobe um pouco.
function prateleiras(livros){
  const linhas=[];
  for(const l of livros){
    const r=l.parentElement.getBoundingClientRect(), fundo=Math.round(r.bottom), meio=r.left+r.width/2;
    const linha=linhas.find(x=>Math.abs(x.fundo-fundo)<12);
    (linha||(linhas.push({fundo,livros:[]}),linhas[linhas.length-1])).livros.push({l,meio});
  }
  return linhas.sort((a,b)=>a.fundo-b.fundo);
}
document.addEventListener('keydown',e=>{
  const l=e.target.closest&&e.target.closest('.bookcase .spine, .bookcase .faceout'); if(!l) return;
  const livros=livrosDaEstante(), i=livros.indexOf(l);
  let alvo=null;
  if(e.key==='ArrowRight') alvo=livros[i+1];
  else if(e.key==='ArrowLeft') alvo=livros[i-1];
  else if(e.ctrlKey&&e.key==='Home') alvo=livros[0];
  else if(e.ctrlKey&&e.key==='End') alvo=livros[livros.length-1];
  else if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
    const linhas=prateleiras(livros), n=linhas.findIndex(x=>x.livros.some(y=>y.l===l)), linha=linhas[n];
    if(e.key==='Home') alvo=linha.livros[0].l;
    else if(e.key==='End') alvo=linha.livros[linha.livros.length-1].l;
    else {
      const outra=linhas[n+(e.key==='ArrowUp'?-1:1)];
      if(outra){ const meio=linha.livros.find(y=>y.l===l).meio; alvo=outra.livros.reduce((a,b)=>Math.abs(b.meio-meio)<Math.abs(a.meio-meio)?b:a).l; }
    }
  } else return;
  e.preventDefault();
  if(alvo) focarLivro(alvo);
});
// Um clique (ou o foco vindo de outro lado) também passa a ser o livro ativo.
document.addEventListener('focusin',e=>{
  const l=e.target.closest&&e.target.closest('.bookcase .spine, .bookcase .faceout');
  if(l&&l.tabIndex!==0) focarLivro(l);
});

// «A ler» no menu e no resumo: mostra a estante já filtrada.
function filtrarEstante(f){ activeFilter=f; renderFilterChips(); buildShelves(); }
// Tocar numa etiqueta da ficha: todos os livros com ela, em todas as coleções.
function verEtiqueta(chave){
  closeModal();
  const s=$('search-input'); if(s) s.value='';
  etiquetaFilter=chave; localFilter=''; bulkMode=false; bulkSelected=new Set();
  setFilter(null,'');
  window.scrollTo({top:0});
  const t=document.querySelector('.shelf-title'); if(t){ t.tabIndex=-1; t.focus({preventScroll:true}); }
}

registar({
  openBulkTags: () => openBulkTags(),
  'submit:saveBulkTags': ({ e }) => saveBulkTags(e),
  verEtiqueta: ({ arg }) => verEtiqueta(arg),
  applyBulkDelete: () => applyBulkDelete(),
  openBulkMove: () => openBulkMove(),
  'submit:saveBulkMove': ({ e }) => saveBulkMove(e),
  applyBulkStatus: () => applyBulkStatus(),
  setCatalogView: ({ arg }) => setCatalogView(arg),
  setShelfSort: ({ arg }) => setShelfSort(arg),
  toggleBulkMode: () => toggleBulkMode(),
  toggleBulkSelect: ({ id }) => toggleBulkSelect(id),
  setFilter: ({ el, arg }) => setFilter(el, arg || ''),
});
// Chamadas pelo app.js (navegação, gravações, ordenar) e pelos testes.
Object.assign(window, { buildShelves, renderFilterChips, setShelfSort, setCatalogView, filtrarEstante });
