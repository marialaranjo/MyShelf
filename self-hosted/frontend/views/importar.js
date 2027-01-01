// Importar e exportar: catálogo em CSV, cópia de segurança (JSON), lista de ISBNs
// e importação do Goodreads ou do Calibre (CSV), que mostra o plano e só grava
// depois de confirmares.
// Módulo ES (PR 11 do plano, ecrã a ecrã). Usa do app.js, quando corre (nunca ao
// carregar): STATE, DB, $, openPanel, closeModal, loadAll, lookupISBN, showToast,
// buildShelves, currentView e unsavedChanges.
import { escHtml } from '../lib/html.js';
import { parseCsv, isbnNorm } from '../lib/livros.js';
import { compactName, normTitle, titleSimilar } from '../lib/texto.js';
import { registar } from '../lib/acoes.js';
import { estadoDaChave, estadoAvanca, statusDoGoodreads } from '../lib/estados.js';
import { separarLocal } from '../lib/local.js';
import { limparEtiquetas } from '../lib/etiquetas.js';
import { NOMES_CAMPOS } from '../lib/importacoes.js';
import { iniciarImportacao, importacoesRecentes } from './anular-importacao.js';

function exportCSV(){
  const B=STATE.books;
  const cols=['Título','Autor','Estado','Avaliação','Páginas','Páginas lidas','Editora','ISBN','Língua','Biblioteca','Adicionado','Etiquetas','Estante','Prateleira'];
  const libName=id=>(STATE.libs.find(l=>l.id===id)||{}).name||'';
  const esc=v=>{ const s=String(v==null?'':v); return /[",\n;]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; };
  const rows=B.map(b=>[b.title,b.author,estadoDaChave(b._shelf).nome,b.rating||'',b.pages||'',b.pagesRead||'',b.publisher||'',b.isbn||'',b.lang||'',libName(b.library),b.dateAdded||'',limparEtiquetas(b.tags).join(', '),separarLocal(b.location).estante,separarLocal(b.location).prateleira].map(esc).join(','));
  const csv='\uFEFF'+cols.join(',')+'\n'+rows.join('\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='a-minha-estante-'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.appendChild(a); a.click(); a.remove();
  showToast('Estante exportada — '+B.length+' livros (CSV)');
}
async function saveJSON(){
  const [books,libs,wish,sessions]=await Promise.all([DB.getBooks(),DB.getLibs(),DB.getWish(),DB.getSessions()]);
  const data={version:3,exported:new Date().toISOString(),books,libs,wish,sessions};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='biblioteca_'+new Date().toISOString().slice(0,10)+'.json';
  a.click(); unsavedChanges=false; showToast('Cópia de segurança guardada');
}
function loadJSON(){ $('json-file-input').click(); }
async function handleJSONLoad(file){
  if(!file) return;
  try{
    if(file.size>20*1024*1024){ showToast('Ficheiro demasiado grande (max 20 MB)'); return; }
    const data=JSON.parse(await file.text());
    if(!data.books){ showToast('Ficheiro inválido'); return; }
    if(!await askConfirm(`Carregar ${data.books.length} livros? Os dados actuais (locais) serão substituídos.`,{ok:'Substituir',danger:true})) return;
    localStorage.setItem('books',JSON.stringify(data.books||[]));
    localStorage.setItem('libs',JSON.stringify(data.libs||[]));
    localStorage.setItem('wish',JSON.stringify(data.wish||[]));
    localStorage.setItem('sessions',JSON.stringify(data.sessions||[]));
    unsavedChanges=false; await refresh(); showToast('Dados restaurados');
  }catch(e){ showToast('Erro ao carregar: '+e.message); }
}
function openImport(){
  const libOpts=STATE.libs.map(l=>`<option value="${l.id}">${escHtml((l.icon?l.icon+' ':'')+l.name)}</option>`).join('');
  openPanel(`
    <div class="edit-head">Importar livros</div>
    ${importacoesRecentes()}
    <label class="scan-label" for="batch-isbns">Um ISBN por linha</label>
    <textarea id="batch-isbns" rows="6" placeholder="9789720040312&#10;9789722528237&#10;…" style="font-family:ui-monospace,monospace;font-size:.889rem;width:100%"></textarea>
    <label class="scan-label" for="batch-lib" style="margin-top:12px">Biblioteca de destino</label>
    <select id="batch-lib" style="width:100%">${libOpts||'<option value="">—</option>'}</select>
    <div id="batch-progress" style="display:none;margin-top:10px">
      <div class="progress-track"><div class="progress-bar" id="batch-bar" style="width:0%"></div></div>
      <p id="batch-status" class="isbn-status" aria-live="polite"></p>
    </div>
    <div class="edit-actions" style="margin-top:14px">
      <button type="button" class="btn-edit" data-action="runImport">Importar</button>
      <button type="button" class="btn-lend" data-action="closeModal">Fechar</button>
    </div>
    <div class="ext-import">
      <div class="edit-head ext-head">Importar do Goodreads ou do Calibre</div>
      <p class="split-intro"><strong>Goodreads:</strong> My Books → Import and export → <em>Export Library</em>. <strong>Calibre:</strong> Converter livros → <em>Criar um catálogo</em> → formato CSV. O Kobo entra pelo Calibre. Antes de gravar, mostro o que vai acontecer.</p>
      <label class="scan-label" for="ext-csv">Ficheiro CSV</label>
      <input type="file" id="ext-csv" accept=".csv,text/csv">
      <div id="ext-body" aria-live="polite"></div>
    </div>`);
}
async function runImport(){
  const txt=($('batch-isbns')||{}).value||'';
  const isbns=txt.split('\n').map(s=>s.trim().replace(/[^0-9X]/gi,'')).filter(s=>s.length>=10);
  if(!isbns.length){ showToast('Nenhum ISBN válido'); return; }
  const libId=($('batch-lib')||{}).value||'';
  const prog=$('batch-progress'), bar=$('batch-bar'), status=$('batch-status');
  if(prog) prog.style.display='block';
  const imp=iniciarImportacao('Lista de ISBNs'); let ok=0,err=0;
  for(let i=0;i<isbns.length;i++){
    try{ const data=await lookupISBN(isbns[i]);
      if(data){ await imp.livro({...data,library:libId,status:'nao-lido',added:new Date().toISOString()}); ok++; } else err++;
    }catch{ err++; }
    if(bar) bar.style.width=Math.round((i+1)/isbns.length*100)+'%';
    if(status) status.textContent=`${i+1}/${isbns.length} — OK: ${ok} · Erros: ${err}`;
    await new Promise(r=>setTimeout(r,300));
  }
  unsavedChanges=true; await loadAll(); closeModal(); showToast(`Importados: ${ok} · Erros: ${err}${imp.fim()}`);
}

// ═══════════════════════════════════════════════════════════════════════════
// IMPORTAR DO GOODREADS OU DO CALIBRE (CSV) — mostra o plano e só grava depois
// de confirmares. Nunca apaga nada e, nos livros que já tens, só acrescenta o
// que falta (o estado só avança: ver estadoAvanca, em lib/estados.js).
// ═══════════════════════════════════════════════════════════════════════════
// parseCsv e isbnNorm vêm de lib/livros.js; compactName, normTitle e titleSimilar de lib/texto.js.
const extData=s=>{ const m=String(s||'').match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); return m?new Date(`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}T12:00:00`).toISOString():''; };
const extAno=s=>(String(s||'').match(/\b(1[5-9]|20)\d{2}\b/)||[''])[0];
function extFromGoodreads(rows){
  return rows.map(r=>({
    title:r['Title']||'', author:r['Author']||'',
    isbn:isbnNorm(r['ISBN13'])||isbnNorm(r['ISBN']), publisher:r['Publisher']||'',
    year:extAno(r['Year Published']||r['Original Publication Year']),
    pages:parseInt(r['Number of Pages'],10)||0, rating:Math.min(5,parseInt(r['My Rating'],10)||0),
    status:statusDoGoodreads(r['Exclusive Shelf']), finishedAt:extData(r['Date Read']), added:extData(r['Date Added']),
  })).filter(x=>x.title);
}
function extFromCalibre(rows){
  return rows.map(r=>{
    const ids=Object.fromEntries(String(r.identifiers||'').split(',').map(p=>p.split(':')).filter(p=>p.length>=2).map(([k,...v])=>[k.trim(),v.join(':').trim()]));
    let rating=parseFloat(r.rating)||0; if(rating>5) rating=rating/2;
    return { title:r.title||'', author:String(r.authors||'').split(/\s*&\s*/).filter(Boolean).join(', '),
      isbn:isbnNorm(r.isbn)||isbnNorm(ids.isbn), publisher:r.publisher||'', year:extAno(r.pubdate),
      pages:0, rating:Math.round(rating), status:'nao-lido', finishedAt:'', added:extData(r.timestamp) };
  }).filter(x=>x.title);
}
const extApelido=a=>compactName(String(a||'').split(',')[0].trim().split(/\s+/).pop()||'');
function extMesmoLivro(a,b){
  const ia=isbnNorm(a.isbn), ib=isbnNorm(b.isbn);
  if(ia&&ib&&ia===ib) return true;          // ISBN diferente pode ser outra edição do mesmo livro: segue para título + autor
  if(!titleSimilar(a.title,b.title)) return false;
  const sa=extApelido(a.author), sb=extApelido(b.author);
  return sa&&sb ? sa===sb : normTitle(a.title)===normTitle(b.title);
}
function extMudancas(b,x){
  const m={};
  if(estadoAvanca(b.status,x.status)) m.status=x.status;
  if(!(+b.rating>0)&&x.rating>0) m.rating=x.rating;
  if(!b.finishedAt&&(m.status||b.status)==='lido'){
    if(x.finishedAt) m.finishedAt=x.finishedAt;
    else if(m.status) m.finishedAt='';     // lido, mas sem data: não conta como lido hoje
  }
  if(!(b.pages>0)&&x.pages>0) m.pagesTotal=x.pages;
  if(!b.isbn&&x.isbn) m.isbn=x.isbn;
  if(!b.publisher&&x.publisher) m.publisher=x.publisher;
  if(!b.year&&x.year) m.year=x.year;
  return m;
}
let EXT=null;
async function handleExtCsv(file){
  const body=$('ext-body'); if(!body||!file) return;
  if(file.size>10*1024*1024){ body.innerHTML='<p class="isbn-status is-error">O ficheiro é demasiado grande (máximo 10 MB).</p>'; return; }
  let rows; try{ rows=parseCsv(await file.text()); }catch(_){ rows=[]; }
  const cols=new Set(Object.keys(rows[0]||{}));
  let fonte='', itens=[];
  if(cols.has('Exclusive Shelf')&&cols.has('Title')){ fonte='Goodreads'; itens=extFromGoodreads(rows); }
  else if(cols.has('title')&&cols.has('authors')){ fonte='Calibre'; itens=extFromCalibre(rows); }
  if(!fonte){ body.innerHTML='<p class="isbn-status is-error">Não reconheço este ficheiro. Usa a exportação do Goodreads («Export Library») ou o catálogo CSV do Calibre.</p>'; EXT=null; return; }
  const novos=[], atualizar=[], iguais=[], querer=[], jaDesejo=[];
  for(const x of itens){
    const b=STATE.books.find(y=>extMesmoLivro(y,x));
    if(b){ const m=extMudancas(b,x); (Object.keys(m).length?atualizar:iguais).push({x,b,m}); continue; }
    if(x.status==='quero'){ (STATE.wish.some(w=>extMesmoLivro(w,x))?jaDesejo:querer).push({x}); continue; }
    novos.push({x});
  }
  EXT={fonte,novos,atualizar,iguais,querer,jaDesejo,busy:false};
  renderExtReview();
}
function renderExtReview(){
  const body=$('ext-body'); if(!body||!EXT) return;
  const E=EXT, n=k=>E[k].length;
  const lista=arr=>`<details class="ext-det"><summary>Ver a lista</summary><ul>${arr.slice(0,60).map(({x,m})=>`<li>${escHtml(x.title)}${x.author?` — ${escHtml(x.author)}`:''}${m?` <span class="ext-m">(${Object.keys(m).map(k=>NOMES_CAMPOS[k]).join(', ')})</span>`:''}</li>`).join('')}${arr.length>60?`<li>… e mais ${arr.length-60}</li>`:''}</ul></details>`;
  const libOpts=STATE.libs.map(l=>`<option value="${l.id}">${escHtml((l.icon?l.icon+' ':'')+l.name)}</option>`).join('');
  body.innerHTML=`<p class="split-progress" role="status">Ficheiro do <strong>${E.fonte}</strong>: ${n('novos')+n('atualizar')+n('iguais')+n('querer')+n('jaDesejo')} livros.</p>
    <div class="ext-plan">
      ${n('novos')?`<div class="ext-grp"><label class="ext-opt"><input type="checkbox" id="ext-novos" checked><span>Juntar <strong>${n('novos')}</strong> ${n('novos')===1?'livro novo':'livros novos'} à estante</span></label>
        <label class="scan-label" for="ext-lib">Coleção dos livros novos</label><select id="ext-lib">${libOpts||'<option value="">—</option>'}</select>${lista(E.novos)}</div>`:''}
      ${n('atualizar')?`<div class="ext-grp"><label class="ext-opt"><input type="checkbox" id="ext-atualizar" checked><span>Completar <strong>${n('atualizar')}</strong> que já tens (só o que falta; o estado só avança)</span></label>${lista(E.atualizar)}</div>`:''}
      ${n('querer')?`<div class="ext-grp"><fieldset class="ext-fs"><legend><strong>${n('querer')}</strong> em «Want to Read»</legend>
        <label class="ext-opt"><input type="radio" name="ext-querer" value="wish" checked><span>Pôr na Wishlist</span></label>
        <label class="ext-opt"><input type="radio" name="ext-querer" value="estante"><span>Pôr na estante, como «Para ler»</span></label>
        <label class="ext-opt"><input type="radio" name="ext-querer" value="nada"><span>Não importar</span></label></fieldset>${lista(E.querer)}</div>`:''}
      ${n('iguais')||n('jaDesejo')?`<p class="split-intro">Salto ${n('iguais')?`${n('iguais')} que já ${n('iguais')===1?'está igual':'estão iguais'} na estante`:''}${n('iguais')&&n('jaDesejo')?' e ':''}${n('jaDesejo')?`${n('jaDesejo')} que já ${n('jaDesejo')===1?'está':'estão'} na Wishlist`:''}.</p>`:''}
    </div>
    ${n('novos')+n('atualizar')+n('querer')?'<button type="button" class="btn-edit" id="ext-go" data-action="applyExtImport">Importar</button>':'<p class="split-intro">Não há nada para importar: já tens tudo.</p>'}`;
}
async function applyExtImport(){
  if(!EXT||EXT.busy) return; EXT.busy=true;
  const E=EXT, chk=id=>!!($(id)&&$(id).checked);
  const querer=(document.querySelector('input[name=ext-querer]:checked')||{}).value||'nada';
  const lib=($('ext-lib')||{}).value||'';
  const agora=new Date().toISOString();
  const novoLivro=(x,status)=>({ title:x.title, author:x.author, isbn:x.isbn, publisher:x.publisher, year:x.year,
    ...(x.pages?{pagesTotal:x.pages}:{}), ...(x.rating?{rating:x.rating}:{}), ...(status==='lido'&&x.finishedAt?{finishedAt:x.finishedAt}:{}),
    status, library:lib, added:x.added||agora });
  const tarefas=[], imp=iniciarImportacao(E.fonte);
  if(chk('ext-novos')) E.novos.forEach(({x})=>tarefas.push(()=>imp.livro(novoLivro(x,x.status))));
  if(chk('ext-atualizar')) E.atualizar.forEach(({b,m})=>tarefas.push(()=>imp.completar(b.id,m)));
  if(querer==='wish') E.querer.forEach(({x})=>tarefas.push(()=>imp.desejo({title:x.title,author:x.author,isbn:x.isbn,status:'desejado',added:x.added||agora})));
  if(querer==='estante') E.querer.forEach(({x})=>tarefas.push(()=>imp.livro(novoLivro(x,'nao-lido'))));
  if(!tarefas.length){ EXT.busy=false; showToast('Não escolheste nada para importar.'); return; }
  const btn=$('ext-go'); let ok=0, falhas=0;
  for(const t of tarefas){
    try{ await t(); ok++; }catch(_){ falhas++; }
    if(btn){ btn.disabled=true; btn.textContent=`A importar… ${ok+falhas} de ${tarefas.length}`; }
  }
  EXT=null; unsavedChanges=true; await loadAll(); closeModal(); if(currentView==='catalogo') buildShelves();
  showToast((falhas?`${ok} feitos, ${falhas} falharam`:`Importação feita: ${ok} ${ok===1?'alteração':'alterações'}`)+imp.fim());
}

registar({
  exportCSV: () => exportCSV(),
  saveJSON: () => saveJSON(),
  loadJSON: () => loadJSON(),
  openImport: () => openImport(),
  runImport: () => runImport(),
  applyExtImport: () => applyExtImport(),
});

// Os listeners de ficheiros do app.js e os testes chamam estas.
Object.assign(window, { handleJSONLoad, handleExtCsv, openImport });
