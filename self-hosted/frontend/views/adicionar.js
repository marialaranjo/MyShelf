// Adicionar: pesquisa por ISBN e por título/autor, entrada manual e os leitores de
// códigos (USB/teclado, Bluetooth e câmara do telemóvel).
// Módulo ES (PR 11 do plano, ecrã a ecrã). Usa do app.js, quando corre (nunca ao
// carregar): STATE, DB, $, lookupISBN, searchByText, afterSave, saveToast,
// showToast, CAMERA_SCAN_SUPPORTED, ZXING_SRC e unsavedChanges.
import { escHtml, escAttr, safeUrl } from '../lib/html.js';
import { registar } from '../lib/acoes.js';
import { registarFalha } from '../lib/avisos.js';
import { camposLocal, lerCamposLocal } from './localizacao.js';
import { campoEtiquetas, lerCampoEtiquetas } from './etiquetas.js';

let pendingBook=null;   // livro encontrado à espera de confirmação
let sessionAdded=[];

function renderAdd(){
  currentView='adicionar';
  $('main').innerHTML=`
  <section class="scan-view">
    <div class="view-head" style="margin-bottom:22px"><div class="view-kicker">Nova entrada</div><h1 class="view-title">Um livro novo para a estante</h1><p class="view-sub">Pelo código de barras, por pesquisa ou à mão.</p></div>

    <div class="scan-card">
      <div class="scan-card-head">
        <svg viewBox="0 0 24 24"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10h3l3 3v3a1 1 0 0 1-1 1h-5"/><line x1="6" y1="9" x2="6" y2="15"/><line x1="9" y1="9" x2="9" y2="15"/><line x1="12" y1="9" x2="12" y2="15"/></svg>
        Scanner por cabo (USB)<span class="sub">Liga e dispara</span>
      </div>
      <div class="scan-card-body">
        <div class="scan-zone" id="scan-zone-usb" tabindex="0" role="button" data-action="focusScan">
          <div class="scan-barcode">${'<i></i>'.repeat(15)}</div>
          <div class="scan-status" id="scan-usb-status">Pronto para scan</div>
          <div class="scan-hint">Clica aqui e aproxima o leitor de um código de barras</div>
        </div>
        <input type="text" id="scan-input" aria-label="ISBN scanner" autocomplete="off"
          style="position:absolute;left:-9999px;opacity:0;width:1px;height:1px">
      </div>
    </div>

    <div class="scan-card">
      <div class="scan-card-head">
        <svg viewBox="0 0 24 24"><path d="M6.5 6.5 17 17l-5 5V2l5 5L6.5 17.5"/></svg>
        Scanner Bluetooth<span class="sub" id="bt-state">Desligado</span>
      </div>
      <div class="scan-card-body"><button type="button" class="scan-connect" id="bt-btn" data-action="toggleBt">Ligar</button></div>
    </div>

    <div class="scan-card">
      <div class="scan-card-head">
        <svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
        Adicionar manualmente
      </div>
      <div class="scan-card-body">
        <div class="seg" role="tablist">
          <button role="tab" aria-selected="true" data-action="setAddMode" data-arg="isbn">ISBN</button>
          <button role="tab" aria-selected="false" data-action="setAddMode" data-arg="titulo">Pesquisa</button>
          <button role="tab" aria-selected="false" data-action="setAddMode" data-arg="manual">Manual</button>
        </div>
        <div id="add-mode-isbn">
          <label class="scan-label" for="add-isbn">ISBN ou código de barras</label>
          <div class="search-row">
            <input id="add-isbn" type="text" inputmode="numeric" placeholder="9789722…" aria-describedby="isbn-status" data-oninput="resetIsbnSearch" data-enter="searchIsbn">
            <button type="button" id="isbn-btn" class="scan-connect" style="border-radius:var(--radius)" data-action="searchIsbn">Pesquisar</button>
          </div>
          <div id="isbn-status" class="isbn-status" role="status" aria-live="polite"></div>
          <button type="button" id="cam-scan-btn" class="scan-connect" style="border-radius:var(--radius);margin-top:10px" ${CAMERA_SCAN_SUPPORTED?'':'hidden'} data-action="openCameraScan">📷 Ler com a câmara</button>
        </div>
        <div id="add-mode-titulo" hidden>
          <label class="scan-label" for="add-title">Título</label>
          <input id="add-title" class="add-line" type="text" placeholder="Ex.: Os Maias" data-oninput="resetTituloSearch" data-enter="searchTitulo">
          <label class="scan-label" for="add-author" style="margin-top:13px">Autor</label>
          <div class="search-row">
            <input id="add-author" type="text" placeholder="Ex.: Eça de Queirós" aria-describedby="titulo-status" data-oninput="resetTituloSearch" data-enter="searchTitulo">
            <button type="button" id="titulo-btn" class="scan-connect" style="border-radius:var(--radius)" data-action="searchTitulo">Procurar</button>
          </div>
          <div id="titulo-status" class="isbn-status" role="status" aria-live="polite"></div>
        </div>
        <div id="add-mode-manual" hidden>
          <div class="manual-form">
            <div class="efield"><label for="man-title">Título *</label><input id="man-title" type="text" placeholder="Ex.: Introdução à Psicologia Clínica" required></div>
            <div class="efield"><label for="man-author">Autor</label><input id="man-author" type="text" placeholder="Ex.: Julian Leff"></div>
            <div class="efield-row">
              <div class="efield"><label for="man-isbn">ISBN (opcional)</label><input id="man-isbn" type="text" inputmode="numeric" placeholder="978…"></div>
              <div class="efield"><label for="man-year">Ano</label><input id="man-year" type="text" inputmode="numeric" placeholder="2024" maxlength="4"></div>
            </div>
            <div class="efield"><label for="man-publisher">Editora</label><input id="man-publisher" type="text" placeholder="Ex.: Climepsi Editores"></div>
            <div class="efield"><label for="man-lib">Coleção</label><select id="man-lib"><option value="">Sem coleção</option></select></div>
            <div id="man-local"></div>
            <div id="man-tags"></div>
            <div class="efield">
              <label>Quantidade</label>
              <div class="qty-row">
                <button type="button" class="qty-btn" data-action="manualQtyDec" aria-label="Diminuir quantidade">−</button>
                <span class="qty-val" id="man-qty">1</span>
                <button type="button" class="qty-btn" data-action="manualQtyInc" aria-label="Aumentar quantidade">+</button>
              </div>
            </div>
            <div class="efield">
              <label for="man-cover">URL da capa (opcional)</label>
              <div class="manual-cover-row">
                <div class="manual-cover-preview" id="man-cover-preview">📚</div>
                <div style="flex:1"><input id="man-cover" type="url" placeholder="https://… (cola o endereço da imagem)" data-oninput="previewManualCover"></div>
              </div>
            </div>
            <div class="efield"><label for="man-notes">Notas</label><textarea id="man-notes" rows="2" placeholder="Notas pessoais sobre este livro…"></textarea></div>
            <div id="man-status" class="isbn-status" role="status" aria-live="polite"></div>
            <button type="button" class="scan-connect" style="border-radius:var(--radius);width:100%;justify-content:center" data-action="confirmManualAdd">Arrumar na estante</button>
          </div>
        </div>
      </div>
    </div>

    <p class="io-moved">Exportar, importar e cópias de segurança estão agora no menu da tua conta, no canto superior direito. Para colar uma lista de desejos, vai à <button type="button" class="col-link" data-action="gotoWishImport">Wishlist</button></p>
  </section>`;
}
function focusScan(){ const i=$('scan-input'); if(i){ i.focus(); const s=$('scan-usb-status'); if(s) s.textContent='Pronto para scan'; } }

// alternar ISBN / Título+Autor
function setAddMode(btn,mode){
  btn.parentElement.querySelectorAll('button').forEach(x=>x.setAttribute('aria-selected','false'));
  btn.setAttribute('aria-selected','true');
  const panels=['isbn','titulo','manual'];
  panels.forEach(p=>{ const el=$('add-mode-'+p); if(el) el.hidden=(p!==mode); });
  const focusMap={isbn:'add-isbn',titulo:'add-title',manual:'man-title'};
  const f=$(focusMap[mode]); if(f) f.focus();
  // Preencher o dropdown de coleções no formulário manual
  if(mode==='manual'){
    const local=$('man-local'); if(local&&!local.firstChild) local.innerHTML=String(camposLocal('man'));
    const tags=$('man-tags'); if(tags&&!tags.firstChild) tags.innerHTML=String(campoEtiquetas('man'));
    const sel=$('man-lib');
    if(sel && STATE.libs.length){
      sel.innerHTML='<option value="">Sem coleção</option>'+STATE.libs.map(l=>
        `<option value="${l.id}">${escHtml((l.icon?l.icon+' ':'')+l.name)}</option>`
      ).join('');
    }
  }
}

// ── ISBN: pesquisa real (lookupISBN) ───────────────────────────────────────
function resetIsbnSearch(){
  const s=$('isbn-status'); if(s){ s.className='isbn-status'; s.innerHTML=''; }
  const b=$('isbn-btn'); if(b){ b.disabled=false; b.textContent='Pesquisar'; }
  pendingBook=null;
}
async function searchIsbn(){
  const input=$('add-isbn'), status=$('isbn-status'), btn=$('isbn-btn');
  if(!input||!status||!btn) return;
  const raw=(input.value||'').replace(/[^0-9X]/gi,'');
  if(raw.length<10){ status.className='isbn-status is-error'; status.textContent='Introduz um ISBN válido (10 ou 13 dígitos).'; input.focus(); return; }
  btn.disabled=true; btn.textContent='A procurar…';
  status.className='isbn-status is-loading'; status.innerHTML='<span class="isbn-spin"></span>A procurar o livro…';
  let data=null, falha='';
  try{ data=await lookupISBN(raw); }catch(e){ registarFalha('pesquisa por ISBN',e); falha='Não encontrei o livro: '+e.message; }
  btn.disabled=false; btn.textContent='Pesquisar';
  if(!data){ status.className='isbn-status is-error'; status.textContent=falha||'Livro não encontrado nas bases de dados.'; return; }
  pendingBook=data; showFound(status,data);
}
function showFound(statusEl,data){
  const initial=escHtml((data.title||'?').charAt(0).toUpperCase());
  const cover=data.cover?`<img src="${escAttr(safeUrl(data.cover))}" alt="" style="width:100%;height:100%;object-fit:cover">`:initial;
  statusEl.className='isbn-status';
  statusEl.innerHTML=`<div class="isbn-found">
    <span class="isbn-cover" aria-hidden="true">${cover}</span>
    <div class="isbn-found-body">
      <div class="isbn-found-title">${escHtml(data.title||'Livro encontrado')}</div>
      <div class="isbn-found-meta">${escHtml(data.author||'')}${data.goodreadsData?' · enriquecido Goodreads':''}</div>
    </div>
    <button type="button" class="isbn-add" data-action="confirmAdd">Adicionar à estante</button>
  </div>`;
}
async function confirmAdd(){
  if(!pendingBook) return;
  const libId=STATE.libs[0]?.id||'';
  const book=await DB.addBook({...pendingBook,library:libId,status:'nao-lido',added:new Date().toISOString()});
  unsavedChanges=true; afterSave();
  const input=$('add-isbn'); if(input){ input.value=''; }
  const status=$('isbn-status'); if(status){ status.className='isbn-status is-done'; status.textContent='Adicionado à estante ✓ — pronto para o próximo.'; }
  pendingBook=null; saveToast('Livro adicionado',book&&book._merged);
  if(input) input.focus();   // volta o cursor à barra do ISBN para o próximo número
}

// ── Título/Autor: pesquisa real (searchByText) ─────────────────────────────
let tituloResults=[];
function resetTituloSearch(){
  const s=$('titulo-status'); if(s){ s.className='isbn-status'; s.innerHTML=''; }
  const b=$('titulo-btn'); if(b){ b.disabled=false; b.textContent='Procurar'; }
}
async function searchTitulo(){
  const ti=$('add-title'), au=$('add-author'), status=$('titulo-status'), btn=$('titulo-btn');
  if(!ti||!au||!status||!btn) return;
  const t=(ti.value||'').trim(), a=(au.value||'').trim();
  if(t.length<2){ status.className='isbn-status is-error'; status.textContent='Escreve o título do livro.'; ti.focus(); return; }
  btn.disabled=true; btn.textContent='A procurar…';
  status.className='isbn-status is-loading'; status.innerHTML='<span class="isbn-spin"></span>A procurar nas bases de dados…';
  let falha=''; tituloResults=[];
  try{ tituloResults=await searchByText([t,a].filter(Boolean).join(' ')); }catch(e){ registarFalha('pesquisa por título',e); falha='Sem resultados: '+e.message; }
  btn.disabled=false; btn.textContent='Procurar';
  if(!tituloResults.length){ status.className='isbn-status is-error'; status.textContent=falha||'Sem resultados.'; return; }
  status.className='isbn-status';
  status.innerHTML=tituloResults.map((r,i)=>{
    const initial=escHtml((r.title||'?').charAt(0).toUpperCase());
    const cover=r.cover?`<img src="${escAttr(safeUrl(r.cover))}" alt="" style="width:100%;height:100%;object-fit:cover">`:initial;
    return `<div class="isbn-found" style="margin-bottom:6px">
      <span class="isbn-cover" aria-hidden="true">${cover}</span>
      <div class="isbn-found-body"><div class="isbn-found-title">${escHtml(r.title)}</div><div class="isbn-found-meta">${escHtml(r.author||'')}${r.year?' · '+r.year:''}</div></div>
      <button type="button" class="isbn-add" data-action="confirmTituloAdd" data-idx="${i}">Adicionar</button></div>`;
  }).join('');
}
async function confirmTituloAdd(i){
  const r=tituloResults[i]; if(!r) return;
  const status=$('titulo-status');
  if(biblioReadsDisponivel&&r.title){
    try{ const url=await pesquisarGoodreadsPorISBN(`${r.title} ${r.author||''}`.trim());
      if(url){ const e=await enriquecerComGoodreads(url); r.goodreadsUrl=url; r.goodreadsData=e; r.goodreadsEnrichedAt=e.enriquecidoEm;
        if(!r.cover&&e.capa) r.cover=e.capa; if(!r.pagesTotal&&e.paginas) r.pagesTotal=e.paginas; } }catch(e){ registarFalha('Goodreads',e); }   // o livro entra na mesma, sem estes extras
  }
  const libId=STATE.libs[0]?.id||'';
  const book=await DB.addBook({...r,library:libId,status:'nao-lido',added:new Date().toISOString()});
  unsavedChanges=true; afterSave();
  const ti=$('add-title'), au=$('add-author');
  if(ti) ti.value=''; if(au) au.value='';
  if(status){ status.className='isbn-status is-done'; status.textContent='Adicionado à estante ✓ — pronto para o próximo.'; }
  saveToast('Livro adicionado',book&&book._merged);
}

// ═══════════════════════════════════════════════════════════════════════════
// ENTRADA MANUAL (sem API) — formulário livre
// ═══════════════════════════════════════════════════════════════════════════
let manualQty=1;
function manualQtyInc(){ manualQty++; const el=$('man-qty'); if(el) el.textContent=manualQty; }
function manualQtyDec(){ if(manualQty>1) manualQty--; const el=$('man-qty'); if(el) el.textContent=manualQty; }
function previewManualCover(){
  const input=$('man-cover'), box=$('man-cover-preview');
  if(!input||!box) return;
  const url=(input.value||'').trim();
  if(url){
    box.textContent='';
    const img=document.createElement('img');
    img.src=safeUrl(url); img.alt='Pré-visualização da capa';
    img.addEventListener('error',()=>{ box.textContent='❌'; },{once:true});
    box.appendChild(img);
  } else box.textContent='📚';
}
async function confirmManualAdd(){
  const title=($('man-title')?.value||'').trim();
  if(!title){ const st=$('man-status'); if(st){ st.className='isbn-status is-error'; st.textContent='O título é obrigatório.'; } $('man-title')?.focus(); return; }
  const book={
    title,
    author:($('man-author')?.value||'').trim(),
    isbn:($('man-isbn')?.value||'').replace(/[^0-9X]/gi,''),
    publisher:($('man-publisher')?.value||'').trim(),
    year:($('man-year')?.value||'').trim(),
    library:$('man-lib')?.value||'', location:lerCamposLocal('man'), tags:lerCampoEtiquetas('man'),
    cover:($('man-cover')?.value||'').trim(),
    notes:($('man-notes')?.value||'').trim(),
    quantity:manualQty,
    status:'nao-lido',
    added:new Date().toISOString(),
  };
  const saved=await DB.addBook(book);
  unsavedChanges=true; afterSave();
  // Reset do formulário
  ['man-title','man-author','man-isbn','man-year','man-publisher','man-cover','man-notes'].forEach(id=>{ const el=$(id); if(el) el.value=''; });
  const tags=$('man-tags'); if(tags) tags.innerHTML=String(campoEtiquetas('man'));   // ao contrário da estante, mudam de livro para livro
  manualQty=1; const qv=$('man-qty'); if(qv) qv.textContent='1';
  const box=$('man-cover-preview'); if(box) box.textContent='📚';
  const st=$('man-status'); if(st){ st.className='isbn-status is-done'; st.textContent='Adicionado à estante ✓ — pronto para o próximo.'; }
  saveToast('Livro adicionado',saved&&saved._merged);
  $('man-title')?.focus();
}

// ═══════════════════════════════════════════════════════════════════════════
// SCANNER — USB (Web Serial / leitor-teclado) + Bluetooth
// ═══════════════════════════════════════════════════════════════════════════
let btPort=null, btReader=null, btBuffer='';

async function procScan(raw){
  const isbn=raw.replace(/[^0-9X]/gi,'').slice(0,13);
  if(isbn.length<10) return;
  const st=$('scan-usb-status');
  const dup=STATE.books.find(b=>b.isbn===isbn);
  // Já está no catálogo: não precisa de nova pesquisa, só de somar 1 exemplar
  // (addBook trata a fusão — não reaproveitar dup como dados, para não repetir
  // a quantidade já existente).
  if(st) st.textContent=dup?'Já tens este — a somar exemplar…':'A procurar…';
  let data=dup?{isbn}:null, falha='';
  if(!dup) try{ data=await lookupISBN(isbn); }catch(e){ registarFalha('leitor',e); falha=`${isbn} não foi adicionado: ${e.message}`; showToast(falha); }
  if(!data){ if(st) st.textContent=falha||'Não encontrado'; setTimeout(()=>{ if(st) st.textContent='Pronto para scan'; },1800); return; }
  const libId=STATE.libs[0]?.id||'';
  const book=await DB.addBook({...data,isbn,library:libId,status:'nao-lido',added:new Date().toISOString()});
  sessionAdded.unshift(book); unsavedChanges=true; afterSave();
  if(st) st.textContent=(book&&book._merged?'Quantidade aumentada ✓ — ':'Adicionado ✓ — ')+((dup&&dup.title)||data.title||isbn);
  saveToast('Livro adicionado',book&&book._merged);
  setTimeout(()=>{ if(st) st.textContent='Pronto para scan'; },1800);
}
function toggleBt(btn){ if(btPort) disconnectBT(); else connectBT(btn); }
async function connectBT(btn){
  if(!navigator.serial){ showToast('Web Serial não suportado neste browser'); return; }
  try{
    btPort=await navigator.serial.requestPort();
    await btPort.open({baudRate:9600});
    btReader=btPort.readable.getReader();
    const s=$('bt-state'); if(s) s.textContent='Ligado';
    if(btn){ btn.textContent='Desligar'; btn.classList.add('on'); }
    readBT();
  }catch(e){ btPort=null; showToast('Erro BT: '+e.message); }
}
async function readBT(){
  const dec=new TextDecoder(), reader=btReader;
  try{
    while(true){
      const {value,done}=await reader.read(); if(done) break;
      btBuffer+=dec.decode(value);
      if(btBuffer.includes('\n')||btBuffer.includes('\r')){ const isbn=btBuffer.replace(/\s/g,''); btBuffer=''; if(isbn) procScan(isbn); }
    }
  }catch(e){
    registarFalha('leitor Bluetooth',e);
    if(btReader!==reader) return;   // já tinha sido desligado no botão
    await disconnectBT(); showToast('O leitor Bluetooth desligou-se. Carrega em «Ligar» para voltar a usá-lo.');
  }
}
async function disconnectBT(){
  const reader=btReader, port=btPort; btReader=null; btPort=null; btBuffer='';
  try{ if(reader) await reader.cancel(); }catch(e){ registarFalha('leitor Bluetooth: parar',e); }
  // Sem libertar o leitor, o browser recusa fechar a porta (e o leitor não voltava a ligar).
  try{ if(reader) reader.releaseLock(); if(port) await port.close(); }catch(e){ registarFalha('leitor Bluetooth: fechar',e); }
  const s=$('bt-state'); if(s) s.textContent='Desligado';
  const b=$('bt-btn'); if(b){ b.textContent='Ligar'; b.classList.remove('on'); }
}

// ── Scanner por câmara do telemóvel (BarcodeDetector nativo) ───────────────
let camStream=null, camRAF=null;
async function openCameraScan(){
  if(!CAMERA_SCAN_SUPPORTED){ showToast('Câmara não suportada neste browser'); return; }
  const overlay=$('cam-scan'), video=$('cam-video'), status=$('cam-scan-status');
  if(!overlay||!video) return;
  try{ camStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}); }
  catch(e){ showToast('Sem acesso à câmara: '+e.message); return; }
  video.srcObject=camStream;
  overlay.classList.add('open');
  if(status) status.textContent='Aponta a câmara ao código de barras';
  let detector;
  try{ detector=await leitorDeCodigos(); }
  catch(e){ console.warn('[câmara] leitor de códigos:',e); closeCameraScan(); showToast('Não foi possível preparar o leitor de códigos'); return; }
  try{ await video.play(); }catch(_){ /* autoplay já trata; no iPhone, play() depois do toque */ }
  let ultimo=0;
  const tick=async(t)=>{
    if(!camStream) return; // fechada entretanto
    if(t-ultimo>=(detector.nativo?0:150)){            // o ZXing é mais lento: ~7 tentativas por segundo
      ultimo=t;
      try{
        const codes=await detector.detect(video);
        if(codes.length){ const isbn=codes[0].rawValue; closeCameraScan(); procScan(isbn); return; }
      }catch(e){ console.warn('[câmara] leitura:',e); }
    }
    camRAF=requestAnimationFrame(tick);
  };
  camRAF=requestAnimationFrame(tick);
}
// O BarcodeDetector do browser, se souber ler EAN-13; senão, o ZXing (carregado uma vez).
async function leitorDeCodigos(){
  if('BarcodeDetector' in window){
    try{ if((await BarcodeDetector.getSupportedFormats()).includes('ean_13')) return Object.assign(new BarcodeDetector({formats:['ean_13']}),{nativo:true}); }
    catch(e){ console.warn('[câmara] BarcodeDetector:',e); }
  }
  if(!window.ZXing) await new Promise((ok,falha)=>{
    const s=document.createElement('script'); s.src=ZXING_SRC; s.onload=ok; s.onerror=()=>falha(new Error('não carregou '+ZXING_SRC));
    document.head.appendChild(s);
  });
  const hints=new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS,[ZXing.BarcodeFormat.EAN_13]],[ZXing.DecodeHintType.TRY_HARDER,true]]);
  const reader=new ZXing.MultiFormatOneDReader(hints), canvas=document.createElement('canvas');
  return { nativo:false, async detect(fonte){ return lerEan13(reader,canvas,fonte); } };
}
// Lê um EAN-13 de um vídeo, imagem ou canvas com o ZXing. Devolve [{rawValue}] ou [].
function lerEan13(reader,canvas,fonte){
  const w=fonte.videoWidth||fonte.naturalWidth||fonte.width, h=fonte.videoHeight||fonte.naturalHeight||fonte.height;
  if(!w||!h) return [];
  const k=Math.min(1,960/w);                          // reduz imagens grandes: mais rápido, igualmente legível
  canvas.width=Math.round(w*k); canvas.height=Math.round(h*k);
  canvas.getContext('2d',{willReadFrequently:true}).drawImage(fonte,0,0,canvas.width,canvas.height);
  try{
    const bmp=new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(canvas)));
    return [{rawValue:reader.decode(bmp).getText()}];
  }catch(e){ if(e instanceof ZXing.NotFoundException||e instanceof ZXing.ChecksumException||e instanceof ZXing.FormatException) return []; throw e; }
  finally{ reader.reset(); }
}
function closeCameraScan(){
  const overlay=$('cam-scan'), video=$('cam-video');
  if(overlay) overlay.classList.remove('open');
  if(camRAF){ cancelAnimationFrame(camRAF); camRAF=null; }
  if(camStream){ camStream.getTracks().forEach(t=>t.stop()); camStream=null; }
  if(video) video.srcObject=null;
}

registar({
  closeCameraScan: () => closeCameraScan(),
  confirmAdd: () => confirmAdd(),
  confirmManualAdd: () => confirmManualAdd(),
  focusScan: () => focusScan(),
  manualQtyDec: () => manualQtyDec(),
  manualQtyInc: () => manualQtyInc(),
  openCameraScan: () => openCameraScan(),
  searchIsbn: () => searchIsbn(),
  searchTitulo: () => searchTitulo(),
  setAddMode: ({ el, arg }) => setAddMode(el, arg),
  toggleBt: ({ el }) => toggleBt(el),
  confirmTituloAdd: ({ idx }) => confirmTituloAdd(+idx),
  // data-oninput
  'input:resetIsbnSearch': () => resetIsbnSearch(),
  'input:resetTituloSearch': () => resetTituloSearch(),
  'input:previewManualCover': () => previewManualCover(),
});

// O app.js (VIEWS, leitor USB pelo teclado, Escape) e os testes chamam estas.
Object.assign(window, { renderAdd, procScan, closeCameraScan, leitorDeCodigos });
