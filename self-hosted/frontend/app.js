// ═══════════════════════════════════════════════════════════════════════════
// MYSHELF — app.js
// Casca visual = "preview" (estante/cortiça/cartão de leitor).
// Motor = repositório (PocketBase + OAuth, Goodreads/BiblioReads, lookupISBN
// multi-fonte, sessões de leitura, scanner USB/BT, import/export).
// ═══════════════════════════════════════════════════════════════════════════

// ── DELEGAÇÃO DE EVENTOS (substitui todos os onclick inline) ───────────────
// Um único listener despacha cliques com base em data-action / data-id / data-arg.
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!e.target.closest('.account-wrap') || (el && el.closest('.account-menu') && el.dataset.action!=='setAmbiente')) closeAccountMenu();
  if (!el) return;
  const a = el.dataset.action;
  const id = el.dataset.id;
  const id2 = el.dataset.id2;
  const arg = el.dataset.arg;
  const idx = el.dataset.idx;
  // Ações registadas pelos módulos de views/ (lib/acoes.js). O switch abaixo encolhe à medida que cada ecrã passa a módulo.
  if (ACOES[a]) return ACOES[a]({ id, id2, arg, idx, el, e });
  switch(a){
    // Sem argumentos
    case 'closeModal': return closeModal();
    case 'createCollection': return createCollection();
    case 'gotoALer': return gotoALer();
    case 'gotoAdd': return gotoAdd();
    case 'logout': return logout();
    case 'openPagesTool': return openPagesTool();
    case 'startPagesTool': return startPagesTool();
    case 'stopPagesTool': pagesStop=true; return;
    case 'applyPagesTool': return applyPagesTool();
    case 'openReadingPanel': return openReadingPanel();
    case 'pauseReadingSession': return pauseReadingSession();
    case 'saveReadingProgress': return saveReadingProgress();
    case 'stopReadingSession': return stopReadingSession(true);
    // ID único
    case 'abrirEnriquecimento': return abrirEnriquecimento(id);
    case 'confirmDelete': return confirmDelete(id);
    case 'deleteCollection': return deleteCollection(id);
    case 'doDelete': return doDelete(id);
    case 'handleReadingBtn': return handleReadingBtn(id);
    case 'openEditModal': return openEditModal(id);
    case 'openLendModal': return openLendModal(id);
    case 'openModal': return openModal(id);
    case 'returnBook': return returnBook(id);
    // Elemento + argumento
    case 'doLogin': return doLogin(e);
    case 'setNav': return setNav(el, arg);
    case 'toggleTheme': return toggleTheme(el);
    case 'toggleAccountMenu': return toggleAccountMenu();
    case 'setAmbiente': return setAmbiente(arg);
    // Argumento (sem elemento)
    case 'updateReadingPages': return updateReadingPages(+arg);
    // Dois IDs
    // Índice numérico
  }
});
// Imagens com erro de carregamento: remove-as (substitui onerror="this.remove()")
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);

// Submits (substitui onsubmit inline) — data-onsubmit + data-id no <form>.
document.addEventListener('submit', e => {
  const el = e.target.closest('[data-onsubmit]');
  if (!el) return;
  const id = el.dataset.id;
  if (ACOES['submit:' + el.dataset.onsubmit]) return ACOES['submit:' + el.dataset.onsubmit]({ id, el, e });
  switch(el.dataset.onsubmit){
    case 'saveEdit': return saveEdit(e, id);
    case 'confirmLend': return confirmLend(e, id);
    case 'confirmEnrich': return confirmEnrich(e, id);
  }
});
// Input (substitui oninput inline) — data-oninput no elemento.
document.addEventListener('input', e => {
  const el = e.target.closest('[data-oninput]');
  if (!el) return;
  const fn = ACOES['input:' + el.dataset.oninput];
  if (fn) fn({ el, e });
});
// Enter a submeter (substitui onkeydown inline) — data-enter reaproveita as
// mesmas acções do dispatcher de clique acima.
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const el = e.target.closest('[data-enter]');
  if (!el) return;
  if (ACOES[el.dataset.enter]) return ACOES[el.dataset.enter]({ el, e });
  switch(el.dataset.enter){
    case 'createCollection': return createCollection();
  }
});

// ── CONFIG ─────────────────────────────────────────────────────────────────
const PB_URL = (location.protocol === 'http:' || location.protocol === 'https:')
  ? ''                            // mesmo domínio, Nginx faz proxy
  : 'http://localhost:8090';      // fallback dev offline (file://)
const PB_TIMEOUT = 2500;
const AUTH_REQUIRED = (location.protocol === 'http:' || location.protocol === 'https:');
// Scanner por câmara: com o BarcodeDetector do browser (Chrome/Edge) ou, onde ele não
// existe (Safari/iPhone, Firefox), com o leitor ZXing alojado na própria app
// (frontend/vendor/, JavaScript puro, sem wasm), carregado só quando é preciso.
const CAMERA_SCAN_SUPPORTED = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const ZXING_SRC = '/vendor/zxing-0.23.0.min.js';

// ── AUTH STORE (token PocketBase, gestão manual) ───────────────────────────
const AUTH = {
  TOKEN_KEY:'pb_auth_token', USER_KEY:'pb_auth_user',
  STATE_KEY:'pb_oauth_state', VERIFIER_KEY:'pb_oauth_verifier',
  get token(){ return localStorage.getItem(this.TOKEN_KEY) || ''; },
  set token(v){ v ? localStorage.setItem(this.TOKEN_KEY, v) : localStorage.removeItem(this.TOKEN_KEY); },
  get user(){ try { return JSON.parse(localStorage.getItem(this.USER_KEY) || 'null'); } catch { return null; } },
  set user(u){ u ? localStorage.setItem(this.USER_KEY, JSON.stringify(u)) : localStorage.removeItem(this.USER_KEY); },
  get isValid(){ return !!this.token && !!this.user; },
  clear(){ this.token=null; this.user=null; sessionStorage.removeItem(this.STATE_KEY); sessionStorage.removeItem(this.VERIFIER_KEY); },
  authHeader(){ return this.token ? { 'Authorization':`Bearer ${this.token}` } : {}; }
};

let usePocketBase = false;
let unsavedChanges = false;

// ── ESTADO EM MEMÓRIA (cache para render síncrono, como no preview) ────────
const STATE = { books:[], libs:[], wish:[], loans:[], share:null };
let currentView  = 'catalogo';

// ═══════════════════════════════════════════════════════════════════════════
// DATA LAYER (PocketBase + fallback localStorage) — do repositório
// ═══════════════════════════════════════════════════════════════════════════
async function checkPB(){
  try{
    const ctrl=new AbortController();
    const tid=setTimeout(()=>ctrl.abort(),PB_TIMEOUT);
    const r=await fetch(`${PB_URL}/api/health`,{signal:ctrl.signal});
    clearTimeout(tid);
    if(r.ok){ usePocketBase=true; return true; }
  }catch(_){}
  usePocketBase=false; return false;
}

// Erros com tipo, decididos pelo que aconteceu e não pelo texto da mensagem:
//  · NetError — o pedido não chegou ao servidor (sem rede, tempo esgotado) ou o Nginx
//    não o conseguiu passar ao PocketBase (502/503/504). Repetir mais tarde resolve.
//  · PBError — o servidor respondeu e recusou (400 validação, 403 permissão, 404…).
// Qualquer outro erro (um TypeError, um JSON mal lido) é um erro da app: não vai para a
// fila para ser tentado para sempre, é registado na consola e o utilizador é avisado.
class NetError extends Error{ constructor(causa){ super('Sem ligação ao servidor ('+(causa&&causa.message||causa)+')'); this.name='NetError'; } }
class PBError extends Error{ constructor(status){ super('PB '+status); this.name='PBError'; this.status=status; } }
async function pbFetch(url,opts){
  let r; try{ r=await fetch(url,opts); }catch(e){ throw new NetError(e); }
  if(r.status>=502&&r.status<=504) throw new NetError('HTTP '+r.status);
  return r;
}
const PB={
  async req(method,path,body){
    const headers={'Content-Type':'application/json',...AUTH.authHeader()};
    const opts={method,headers,signal:AbortSignal.timeout(8000)};
    if(body) opts.body=JSON.stringify(body);
    const r=await pbFetch(`${PB_URL}/api/collections/${path}`,opts);
    if(r.status===401){ AUTH.clear(); if(AUTH_REQUIRED) location.reload(); }
    if(!r.ok) throw new PBError(r.status);
    return r.json();
  },
  // Lê TODAS as páginas: o PocketBase devolve no máximo 500 registos por pedido. Antes só
  // se lia a primeira, e a partir do 501.º os registos mais antigos desapareciam sem aviso.
  // O «,id» no sort mantém a ordem estável entre páginas (vários registos no mesmo milissegundo).
  async getAll(col){
    const items=[];
    for(let page=1; page<=200; page++){
      const d=await PB.req('GET',`${col}/records?perPage=500&page=${page}&sort=-created,id`);
      items.push(...(d.items||[]));
      if(page>=(d.totalPages||1)) break;
    }
    return items;
  },
  async get(col,id){ return PB.req('GET',`${col}/records/${id}`); },
  async create(col,data){ return PB.req('POST',`${col}/records`,data); },
  async update(col,id,data){ return PB.req('PATCH',`${col}/records/${id}`,data); },
  async remove(col,id){
    const r=await pbFetch(`${PB_URL}/api/collections/${col}/records/${id}`,{method:'DELETE',headers:AUTH.authHeader(),signal:AbortSignal.timeout(8000)});
    if(!r.ok&&r.status!==404) throw new PBError(r.status);   // 404 = já não existe
  }
};

const LOCAL={
  get(k){ try{ return JSON.parse(localStorage.getItem(k)||'[]'); }catch{ return []; }},
  set(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)); unsavedChanges=true; } catch(e){ if(e.name==='QuotaExceededError') showToast('Armazenamento cheio'); } },
  uid(){ return 'L'+Date.now()+Math.random().toString(36).slice(2,7); },
  getBooks(){ return LOCAL.get('books'); }, getLibs(){ return LOCAL.get('libs'); }, getWish(){ return LOCAL.get('wish'); }, getLoans(){ return LOCAL.get('loans'); },
  addBook(d){ const b=[...LOCAL.getBooks(),{...d,id:LOCAL.uid(),created:new Date().toISOString()}]; LOCAL.set('books',b); return b[b.length-1]; },
  updateBook(id,d){ LOCAL.set('books',LOCAL.getBooks().map(x=>x.id===id?{...x,...d,updated:new Date().toISOString()}:x)); },
  deleteBook(id){ LOCAL.set('books',LOCAL.getBooks().filter(x=>x.id!==id)); },
  addLib(d){ const b=[...LOCAL.getLibs(),{...d,id:LOCAL.uid()}]; LOCAL.set('libs',b); return b[b.length-1]; },
  updateLib(id,d){ LOCAL.set('libs',LOCAL.getLibs().map(x=>x.id===id?{...x,...d}:x)); },
  deleteLib(id){ LOCAL.set('libs',LOCAL.getLibs().filter(x=>x.id!==id)); },
  addWish(d){ const b=[...LOCAL.getWish(),{...d,id:LOCAL.uid()}]; LOCAL.set('wish',b); return b[b.length-1]; },
  updateWish(id,d){ LOCAL.set('wish',LOCAL.getWish().map(x=>x.id===id?{...x,...d}:x)); },
  deleteWish(id){ LOCAL.set('wish',LOCAL.getWish().filter(x=>x.id!==id)); },
  addLoan(d){ const b=[...LOCAL.getLoans(),{...d,id:LOCAL.uid(),created:new Date().toISOString()}]; LOCAL.set('loans',b); return b[b.length-1]; },
  updateLoan(id,d){ LOCAL.set('loans',LOCAL.getLoans().map(x=>x.id===id?{...x,...d,updated:new Date().toISOString()}:x)); },
};

// Carimba o dono (utilizador autenticado) nos registos criados na PocketBase.
// Em modo local (single-user) não carimba. Campos owner inexistentes no schema
// são ignorados pela PocketBase, por isso é seguro aplicar a todas as coleções.
function withOwner(d){ return (usePocketBase && AUTH.user && AUTH.user.id) ? Object.assign({}, d, {owner:AUTH.user.id}) : d; }

// Verdadeiro se a última criação (addBook/addWish) chegou mesmo ao PocketBase.
// Falso quando caiu para o fallback local — usado para o toast não mentir
// (ver saveToast()). Causa raiz do "os livros não estão a ser guardados":
// um erro do PocketBase (ex.: campo obrigatório em falta) era engolido em
// silêncio e a UI mostrava sempre "✓ adicionado", mesmo só a guardar local.
let lastSaveRemote=true;

// ── OFFLINE: cache de leitura + fila de envio, por conta ──────────────────
// Sem rede (ex.: numa livraria), as alterações a livros, desejos, empréstimos
// e coleções ficam numa fila e são enviadas quando a rede voltar.
// "Rede indisponível" (guardar para enviar depois) é distinto de "o PocketBase
// respondeu com erro" (validação/permissões — repetir não resolve): PB.req
// lança PBError só no segundo caso, e aí a app avisa que NÃO guardou, em vez
// de fingir que guardou só neste browser (ver NetError/PBError, acima).
// Conflitos: cada alteração na fila leva o «updated» do registo como estava no
// servidor e os valores antigos dos campos mudados. Se, quando a rede volta, o
// servidor já tiver outra versão desses campos (mudados noutro aparelho), a app
// pergunta qual fica, em vez de gravar por cima sem dizer nada.
// Tudo o que fica no browser tem o id da conta no nome da chave: outra conta
// no mesmo computador não vê esta cópia, e terminar a sessão apaga a cache.
function isNetworkError(e){ return e instanceof NetError; }
function offRead(key){ try{ return JSON.parse(localStorage.getItem(key)||'[]'); }catch{ return []; } }
function offWrite(key,v){ try{ localStorage.setItem(key,JSON.stringify(v)); }catch(e){ if(e.name==='QuotaExceededError') showToast('Armazenamento cheio'); } }
function offUid(){ return (AUTH.user&&AUTH.user.id)||'anon'; }
function offKey(name){ return `biblio_off_${offUid()}_${name}`; }        // name: outbox | cache_<coleção>
function isTempId(id){ return typeof id==='string' && id.startsWith('tmp_'); }
function newTempId(){ return 'tmp_'+Date.now()+Math.random().toString(36).slice(2,8); }
function outboxRead(){ return offRead(offKey('outbox')).map(op=>op.coll?op:Object.assign({coll:'books'},op)); }
function outboxWrite(o){ offWrite(offKey('outbox'),o); }
function outboxAdd(op){
  const o=outboxRead(); o.push(op); outboxWrite(o);
  showToast('Sem ligação: fica guardado neste dispositivo e é enviado quando a rede voltar');
}
function pendingCount(){ return outboxRead().length; }
// Versões antigas guardavam tudo em chaves sem conta. A fila antiga passa para
// a conta atual (foi criada neste browser); as caches antigas são apagadas.
let offLegacyDone=false;
function migrateLegacyOffline(){
  if(offLegacyDone||!AUTH.user||!AUTH.user.id) return; offLegacyDone=true;
  try{
    const old=offRead('biblio_offline_outbox_books');
    if(old.length) outboxWrite(outboxRead().concat(old.map(op=>Object.assign({coll:'books'},op))));
    ['biblio_offline_outbox_books','biblio_offline_cache_books','biblio_offline_cache_libs','biblio_offline_cache_wish','biblio_offline_cache_loans']
      .forEach(k=>localStorage.removeItem(k));
  }catch(e){ console.warn('[offline] migração da fila antiga:',e); }
}
function clearOfflineCache(){
  try{ const pre=`biblio_off_${offUid()}_cache_`; Object.keys(localStorage).filter(k=>k.startsWith(pre)).forEach(k=>localStorage.removeItem(k)); }catch(e){ console.warn('[offline] limpar cache:',e); }
}
// Como o registo estava no servidor da última vez que o vimos (cópia guardada).
function serverBase(coll,id,campos){
  const rec=offRead(offKey('cache_'+coll)).find(r=>r.id===id);
  if(!rec) return null;
  const valores={}; for(const k of campos) valores[k]=rec[k]===undefined?null:rec[k];
  return { updated:rec.updated||'', valores };
}
// Aplica a fila pendente sobre a última lista real conhecida, para o ecrã
// mostrar sempre algo coerente (marcados com _pending, para a UI avisar).
function mergeOffline(coll,remoteList){
  const outbox=outboxRead().filter(op=>op.coll===coll);
  if(!outbox.length) return remoteList;
  let result=remoteList.slice();
  for(const op of outbox){
    if(op.type==='add') result.push(Object.assign({},op.data,{id:op.tempId,_pending:true}));
    else if(op.type==='update') result=result.map(b=>b.id===op.targetId?Object.assign({},b,op.data,{_pending:true}):b);
    else if(op.type==='delete') result=result.filter(b=>b.id!==op.targetId);
  }
  return result;
}
// Depois de gravar no servidor, a cópia guardada passa a ter a versão nova desse registo
// (sem isto, a deteção de conflitos compararia com uma versão antiga).
function cacheSet(coll,rec,removerId){
  const k=offKey('cache_'+coll), id=rec?rec.id:removerId;
  const l=offRead(k).filter(r=>r.id!==id);
  if(rec&&rec.id) l.unshift(rec);
  offWrite(k,l);
}
// Leitura: servidor → guarda cópia; sem rede → última cópia desta conta.
async function readColl(coll){
  migrateLegacyOffline();
  try{
    const remote=await PB.getAll(coll);
    offWrite(offKey('cache_'+coll),remote);
    syncOfflineOutbox(); // não bloqueia a leitura; refresca o ecrã sozinho se enviar algo
    return mergeOffline(coll,remote);
  }catch(e){
    if(!isNetworkError(e)) console.warn('[DB] leitura de '+coll+(e instanceof PBError?' recusada pelo servidor:':' falhou:'),e);
    return mergeOffline(coll,offRead(offKey('cache_'+coll)));
  }
}
// Escrita: servidor; sem rede → fila; erro do servidor → avisa e não guarda.
function notSaved(e){
  if(e instanceof PBError) showToast(`Não foi guardado: o servidor recusou (erro ${e.status}). Tenta outra vez.`);
  else { console.error('[DB] erro inesperado ao gravar:',e); showToast('Não foi guardado: erro inesperado na app. Tenta outra vez.'); }
}
async function createIn(coll,data){
  try{ const r=await PB.create(coll,data); lastSaveRemote=true; cacheSet(coll,r); return r; }
  catch(e){
    if(isNetworkError(e)){ lastSaveRemote=false; const tempId=newTempId(); outboxAdd({coll,type:'add',tempId,data}); return Object.assign({},data,{id:tempId,_pending:true}); }
    notSaved(e); throw e;
  }
}
async function updateIn(coll,id,d){
  if(isTempId(id)){
    // Ainda não existe no servidor: atualiza a própria operação 'add' pendente.
    outboxWrite(outboxRead().map(op=>(op.type==='add'&&op.tempId===id)?Object.assign({},op,{data:Object.assign({},op.data,d)}):op));
    return Object.assign({},d,{_pending:true});
  }
  try{ const r=await PB.update(coll,id,d); cacheSet(coll,r); return r; }
  catch(e){ if(isNetworkError(e)){ outboxAdd({coll,type:'update',targetId:id,data:d,base:serverBase(coll,id,Object.keys(d))}); return Object.assign({},d,{_pending:true}); } notSaved(e); throw e; }
}
async function removeIn(coll,id){
  if(isTempId(id)){ outboxWrite(outboxRead().filter(op=>!(op.type==='add'&&op.tempId===id))); return; }
  try{ await PB.remove(coll,id); cacheSet(coll,null,id); }
  catch(e){ if(isNetworkError(e)){ outboxAdd({coll,type:'delete',targetId:id,base:serverBase(coll,id,[])}); return; } notSaved(e); throw e; }
}
let offlineSyncing=false;
async function syncOfflineOutbox(){
  if(!usePocketBase || offlineSyncing || !AUTH.user) return;
  const outbox=outboxRead();
  if(!outbox.length) return;
  offlineSyncing=true;
  const remaining=[], idMap={}; let synced=0, refused=0, kept=0;
  // Um empréstimo feito sem rede pode apontar para um livro também criado sem
  // rede: o id provisório é trocado pelo id real assim que o livro é criado.
  const fix=v=>(typeof v==='string'&&idMap[v])?idMap[v]:v;
  const fixData=d=>{ const o={}; for(const k in d) o[k]=fix(d[k]); return o; };
  for(const [i,op] of outbox.entries()){
    if(remaining.length&&op.type!=='add'&&remaining.some(r=>r.tempId&&(r.tempId===op.targetId))){ remaining.push(op); continue; }
    try{
      if(op.type==='add'){ const r=await PB.create(op.coll,fixData(op.data)); idMap[op.tempId]=r.id; }
      else if(op.type==='update'){
        const data=await resolverConflito(op,fixData(op.data));
        if(data===null){ kept++; continue; }              // ficou a versão do servidor
        if(Object.keys(data).length){
          const r=await PB.update(op.coll,fix(op.targetId),data);
          // Outras alterações do mesmo registo, mais à frente na fila, partem desta versão (não são conflito).
          for(const o of outbox.slice(i+1)) if(o.coll===op.coll&&o.targetId===op.targetId&&o.base){
            o.base.updated=r.updated; for(const k in o.base.valores) if(k in r) o.base.valores[k]=r[k];
          }
        }
      }
      else if(op.type==='delete'){
        if(await resolverConflito(op,{})===null){ kept++; continue; }
        await PB.remove(op.coll,fix(op.targetId));
      }
      synced++;
    }catch(e){
      if(isNetworkError(e)) remaining.push(op); // continua sem rede, tenta depois
      else {                                    // recusado pelo servidor, ou erro da app: repetir não resolve
        refused++; console.warn('[offline] alteração não enviada:',op,e);
        offWrite(offKey('refused'),offRead(offKey('refused')).concat([{op,erro:String(e&&e.message||e),em:new Date().toISOString()}]).slice(-50));
      }
    }
  }
  outboxWrite(remaining);
  offlineSyncing=false;
  if(refused) showToast(refused===1?'1 alteração feita sem rede não foi aceite pelo servidor':refused+' alterações feitas sem rede não foram aceites pelo servidor');
  if(synced||kept){
    if(synced) showToast(synced===1?'1 alteração enviada para o servidor':synced+' alterações enviadas para o servidor');
    else showToast('Ficou a versão do outro aparelho');
    unsavedChanges=true; await loadAll();
    if(currentView==='catalogo') buildShelves(); else if(currentView==='wishlist') renderWishlist(); else if(currentView==='stats') renderResumo(); else if(currentView==='colecoes') renderCollections();
  }
}
window.addEventListener('online', ()=>{ syncOfflineOutbox(); });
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
  const mostrar=v=>v==null||v===''?'(vazio)':typeof v==='boolean'?(v?'sim':'não'):`«${String(v).slice(0,80)}»`;
  const linhas=choque.map(k=>`${CAMPO_NOME[k]||k}: neste aparelho ${mostrar(data[k])}, no outro ${mostrar(atual[k])}`).join('\n');
  const minha=await askConfirm(`«${nome}» foi alterado noutro aparelho enquanto estavas sem rede.\n\n${linhas}\n\nQue versão fica?`,
    {ok:'Fica a deste aparelho',cancel:'Fica a do outro aparelho'});
  if(minha) return data;
  const resto={}; for(const k in data) if(!choque.includes(k)) resto[k]=data[k];   // o que não choca é enviado na mesma
  return Object.keys(resto).length?resto:null;
}
const CAMPO_NOME={ title:'Título', author:'Autor', status:'Estado', lent:'Emprestado', lentTo:'Emprestado a', notes:'Notas', library:'Biblioteca', returned:'Devolvido', priority:'Prioridade', url:'Link', pages:'Páginas lidas' };

const DB={
  async getBooks(){ return usePocketBase ? readColl('books')     : LOCAL.getBooks(); },
  async getLibs(){  return usePocketBase ? readColl('libraries') : LOCAL.getLibs(); },
  async getWish(){  return usePocketBase ? readColl('wishlist')  : LOCAL.getWish(); },
  async getLoans(){ return usePocketBase ? readColl('loans')     : LOCAL.getLoans(); },
  async addBook(d){
    const data={quantity:1,...d}; // "quantity" é obrigatório no PocketBase (migração add_quantity) — sem isto o create falhava sempre
    // Já tens este ISBN (mesmo pendente de sincronizar)? Soma à quantidade em vez de duplicar.
    if(data.isbn){
      const dup=STATE.books.find(b=>b.isbn&&b.isbn===data.isbn);
      if(dup){
        const quantity=(dup.quantity||1)+(data.quantity||1);
        await DB.updateBook(dup.id,{quantity});
        return Object.assign({},dup,{quantity,_merged:true});
      }
    }
    if(usePocketBase) return createIn('books',withOwner(data));
    lastSaveRemote=false; return LOCAL.addBook(data);
  },
  async updateBook(id,d){
    // Fase 4: regista a data de fim quando o livro passa a «lido» (sem apagar uma data já existente).
    // Se a PocketBase ainda não tiver o campo (migração por aplicar), o campo é simplesmente ignorado.
    // Quem chama pode mandar a sua própria data (ou '' = lido sem data conhecida, ex.: importação).
    if(d&&d.status==='lido'&&!('finishedAt' in d)){
      const cur=byId(id);
      if(!cur||(cur.status!=='lido'&&!cur.finishedAt)) d=Object.assign({},d,{finishedAt:new Date().toISOString()});
    }
    if(usePocketBase) return updateIn('books',id,d);
    return LOCAL.updateBook(id,d);
  },
  async deleteBook(id){ if(usePocketBase) return removeIn('books',id); LOCAL.deleteBook(id); },
  async addLib(d){      if(usePocketBase) return createIn('libraries',withOwner(d)); return LOCAL.addLib(d); },
  async updateLib(id,d){ if(usePocketBase) return updateIn('libraries',id,d); return LOCAL.updateLib(id,d); },
  async deleteLib(id){   if(usePocketBase) return removeIn('libraries',id); LOCAL.deleteLib(id); },
  async addWish(d){      if(usePocketBase) return createIn('wishlist',withOwner(d)); lastSaveRemote=false; return LOCAL.addWish(d); },
  async updateWish(id,d){ if(usePocketBase) return updateIn('wishlist',id,d); return LOCAL.updateWish(id,d); },
  async deleteWish(id){  if(usePocketBase) return removeIn('wishlist',id); LOCAL.deleteWish(id); },
  async addLoan(d){      if(usePocketBase) return createIn('loans',withOwner(d)); return LOCAL.addLoan(d); },
  async updateLoan(id,d){ if(usePocketBase) return updateIn('loans',id,d); return LOCAL.updateLoan(id,d); },
  // Link público de partilha da coleção (só existe com PocketBase — não faz
  // sentido em modo local/demo, não há servidor para responder ao link).
  async getMyShare(){ if(!usePocketBase) return null; try{ const l=await PB.getAll('shares'); return l[0]||null; }catch{ return null; } },
  async createShare(){ const token=crypto.randomUUID(); return PB.create('shares',withOwner({token,active:true})); },
  async deleteShare(id){ try{ await PB.remove('shares',id); }catch(e){ console.warn('[DB] apagar link de partilha:',e); } },
};
// Gravar sem recarregar: cada escrita atualiza só esse registo em STATE, em vez de a app
// voltar a ler as cinco coleções (loadAll) depois de cada gravação. O loadAll fica para a
// entrada, para quando a rede volta e para operações grandes (importar).
// Sem servidor (demonstração), relê a coleção do localStorage: é local e instantâneo.
{
  const ALVO={Book:['books','books'],Lib:['libs','libs'],Wish:['wish','wish'],Loan:['loans','loans']};
  for(const [suf,[chave,lsKey]] of Object.entries(ALVO)) for(const tipo of ['add','update','delete']){
    const orig=DB[tipo+suf];
    DB[tipo+suf]=async function(a,b){
      const r=await orig.call(DB,a,b);
      loadAll.writes=(loadAll.writes||0)+1;
      if(!usePocketBase){ STATE[chave]=LOCAL.get(lsKey).map(chave==='books'?normBook:x=>x); return r; }
      const lista=STATE[chave], norm=x=>chave==='books'?normBook(x):x;
      if(tipo==='delete') STATE[chave]=lista.filter(x=>x.id!==a);
      else if(tipo==='add'){ if(r&&r.id&&!r._merged&&!lista.some(x=>x.id===r.id)) lista.unshift(norm(r)); }   // o mais recente primeiro, como na leitura (sort=-created)
      else { const i=lista.findIndex(x=>x.id===a); if(i>=0) lista[i]=norm(Object.assign({},lista[i],r&&r.id?r:(r||b))); }
      return r;
    };
  }
}
// O que o loadAll recalculava a partir dos dados: contadores e filtros.
function afterSave(){ refreshALerCount(); refreshLateBadge(); renderFilterChips(); }

// ═══════════════════════════════════════════════════════════════════════════
// GOODREADS via BiblioReads (self-hosted) — do repositório
// ═══════════════════════════════════════════════════════════════════════════
const BIBLIOREADS_PROXY = (() => {
  const h = window.location.hostname;
  if (h === 'localhost' || h === '127.0.0.1' || h === '') return 'http://localhost:3000';
  return '/api/goodreads';   // produção: Nginx encaminha para o BiblioReads
})();
// Os atalhos /api/google-books, /api/porbase e /api/goodreads só respondem a quem
// tem sessão (o Nginx confirma com o PocketBase): todos os pedidos levam o token.
let biblioReadsDisponivel = false;

async function verificarBiblioReads(){
  if (!BIBLIOREADS_PROXY) { biblioReadsDisponivel = false; return; }
  try {
    const controller = new AbortController();
    setTimeout(()=>controller.abort(), 3000);
    const r = await fetch(BIBLIOREADS_PROXY, { method:'HEAD', headers:AUTH.authHeader(), signal:controller.signal });
    biblioReadsDisponivel = r.ok || r.status === 405;
  } catch { biblioReadsDisponivel = false; }
}

async function pesquisarGoodreadsPorISBN(query){
  if (!biblioReadsDisponivel || !query) return null;
  try {
    const controller = new AbortController();
    setTimeout(()=>controller.abort(), 6000);
    const queryURL = `https://www.goodreads.com/search?q=${encodeURIComponent(query)}`;
    const resposta = await fetch(`${BIBLIOREADS_PROXY}/api/search/books`, {
      method:'POST', headers:{ 'Content-Type':'application/json','Accept':'application/json',...AUTH.authHeader() },
      body: JSON.stringify({ queryURL }), signal: controller.signal
    });
    if (!resposta.ok) return null;
    const dados = await resposta.json();
    const primeiro = dados.result?.[0];
    if (!primeiro?.bookURL) return null;
    return `https://www.goodreads.com${primeiro.bookURL}`;
  } catch (err) { console.warn('Pesquisa Goodreads falhou:', err.message); return null; }
}

async function enriquecerComGoodreads(goodreadsUrl){
  if(!goodreadsUrl || typeof goodreadsUrl !== 'string') throw new Error('URL Goodreads inválido');
  const urlLimpo = goodreadsUrl.trim();
  if(!urlLimpo.match(/goodreads\.com\/(book|work)\/show\//)) throw new Error('Não é um URL de livro Goodreads válido.');
  const controller = new AbortController();
  const timeoutId = setTimeout(()=>controller.abort(), 8000);
  try{
    const resposta = await fetch(`${BIBLIOREADS_PROXY}/api/book-scraper`,{
      method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json',...AUTH.authHeader()},
      body: JSON.stringify({queryURL: urlLimpo}), signal: controller.signal
    });
    clearTimeout(timeoutId);
    if(!resposta.ok) throw new Error(`Erro HTTP ${resposta.status}`);
    return normalizarDadosGoodreads(await resposta.json());
  }catch(err){
    clearTimeout(timeoutId);
    if(err.name === 'AbortError') throw new Error('Pedido demorou mais de 8 segundos');
    throw err;
  }
}

function normalizarDadosGoodreads(d){
  const parseNum=(s)=>{ if(s==null) return null; const n=parseInt(String(s).replace(/[^\d]/g,''),10); return isNaN(n)?null:n; };
  const parseDec=(s)=>{ if(s==null) return null; const n=parseFloat(s); return isNaN(n)?null:n; };
  const matchId=(d.scrapeURL||'').match(/\/show\/(\d+)/);
  const goodreadsId=matchId?matchId[1]:(d.legacyBookID||null);
  const autores=Array.isArray(d.author)?d.author:[];
  const autorPrincipal=autores.find(a=>a.role==='Author')?.name||autores[0]?.name||null;
  let paginas=null, formato=null;
  if(d.bookEdition){
    const m=d.bookEdition.match(/(\d+)\s*pages?/i); if(m) paginas=parseInt(m[1],10);
    const partes=d.bookEdition.split(',').map(s=>s.trim()); if(partes.length>1) formato=partes[partes.length-1];
  }
  return {
    goodreadsId: goodreadsId?String(goodreadsId):null,
    goodreadsUrl: d.scrapeURL||null,
    titulo: d.title||null, autorPrincipal,
    sinopse: d.desc||null, capa: d.cover||null,
    serie: d.series?{ nome:d.series, posicao:d.seriesPosition||null }:null,
    classificacao: parseDec(d.rating), numAvaliacoes: parseNum(d.ratingCount),
    numCriticas: parseNum(d.reviewsCount),
    generos: Array.isArray(d.genres)?d.genres:[],
    paginas, formato, editora: d.publisher||null, dataPublicacao: d.publishDate||null, idioma: d.language||null,
    distribuicaoEstrelas: d.reviewBreakdown?{
      1:parseNum(d.reviewBreakdown.rating1), 2:parseNum(d.reviewBreakdown.rating2),
      3:parseNum(d.reviewBreakdown.rating3), 4:parseNum(d.reviewBreakdown.rating4),
      5:parseNum(d.reviewBreakdown.rating5),
    }:null,
    enriquecidoEm: new Date().toISOString()
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// PESQUISA ISBN multi-fonte (Goodreads → OpenLibrary → Google Books → PORBASE)
// ═══════════════════════════════════════════════════════════════════════════
async function lookupISBN(raw){
  const isbn=raw.replace(/[^0-9X]/gi,'');
  if(!isbn||isbn.length<10) return null;
  const extrairAno=(s)=>{ if(!s) return ''; const m=String(s).match(/\b(19|20)\d{2}\b/); return m?m[0]:''; };
  const enriquecerBasicos=async(dados)=>{
    if(!biblioReadsDisponivel||!dados) return dados;
    if(dados.goodreadsData) return dados;
    try{
      const query=`${dados.title||''} ${dados.author||''}`.trim(); if(!query) return dados;
      const url=await pesquisarGoodreadsPorISBN(query); if(!url) return dados;
      const enriched=await enriquecerComGoodreads(url);
      dados.goodreadsUrl=url; dados.goodreadsData=enriched; dados.goodreadsEnrichedAt=enriched.enriquecidoEm;
      if(!dados.cover&&enriched.capa) dados.cover=enriched.capa;
      if(!dados.pagesTotal&&enriched.paginas) dados.pagesTotal=enriched.paginas;
    }catch(err){ console.warn('Fallback Goodreads (título+autor) falhou:',err.message); }
    return dados;
  };
  if(biblioReadsDisponivel){
    try{
      const goodreadsUrl=await pesquisarGoodreadsPorISBN(isbn);
      if(goodreadsUrl){
        const e=await enriquecerComGoodreads(goodreadsUrl);
        return { isbn, title:e.titulo||'', author:e.autorPrincipal||'', publisher:e.editora||'',
          year:extrairAno(e.dataPublicacao), cover:e.capa||'', pagesTotal:e.paginas||null,
          goodreadsUrl, goodreadsData:e, goodreadsEnrichedAt:e.enriquecidoEm };
      }
    }catch(err){ console.warn('Goodreads por ISBN falhou:',err.message); }
  }
  const ctrl=new AbortController();
  const tid=setTimeout(()=>ctrl.abort(),8000);
  try{
    const r1=await fetch(`https://openlibrary.org/search.json?isbn=${isbn}&fields=title,author_name,publisher,first_publish_year,cover_i,language&limit=1`,{signal:ctrl.signal});
    const d1=await r1.json(); const bk=(d1.docs||[])[0];
    if(bk){
      clearTimeout(tid);
      const langCode=(bk.language||[])[0];
      const langMap={por:'PT',eng:'EN',fre:'FR',fra:'FR',spa:'ES',ger:'DE',deu:'DE',ita:'IT'};
      const dados={ isbn, title:bk.title||'', author:(bk.author_name||[]).join(', '),
        publisher:(bk.publisher||[])[0]||'', year:bk.first_publish_year?String(bk.first_publish_year):'',
        cover:bk.cover_i?`https://covers.openlibrary.org/b/id/${bk.cover_i}-L.jpg`:'',
        pagesTotal:null, lang:langMap[langCode]||'' };
      return await comPaginas(await enriquecerBasicos(dados));
    }
  }catch{}
  try{
    const r2=await fetch(`/api/google-books?q=isbn:${isbn}`,{headers:AUTH.authHeader(),signal:ctrl.signal});
    const d2=await r2.json();
    if(d2.totalItems>0){
      clearTimeout(tid); const v=d2.items[0].volumeInfo;
      const dados={ isbn, title:v.title||'', author:(v.authors||[]).join(', '), publisher:v.publisher||'',
        year:v.publishedDate?extrairAno(v.publishedDate):'',
        cover:v.imageLinks?v.imageLinks.thumbnail.replace('http://','https://'):'',
        pagesTotal:v.pageCount||null };
      return await comPaginas(await enriquecerBasicos(dados));
    }
  }catch{}
  try{
    const bk=await lookupPorbase(isbn,ctrl.signal);
    if(bk){ clearTimeout(tid); return await comPaginas(await enriquecerBasicos(bk)); }
  }catch{}
  clearTimeout(tid); return null;
}

async function lookupPorbase(isbn,signal){
  const res=await fetch(`/api/porbase?id=${isbn}`,{headers:AUTH.authHeader(),signal});
  if(!res.ok) return null;
  const xml=await res.text();
  if(!xml||/Registo inexistente/i.test(xml)) return null;
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.getElementsByTagName('parsererror').length) return null;
  const all=t=>Array.from(doc.getElementsByTagName(t)).map(n=>(n.textContent||'').trim()).filter(Boolean);
  // A PORBASE marca o artigo a ignorar na ordenação com «?» (perde-se a marca
  // original): «?A ?menina do mar» → «A menina do mar». Um «?» no fim de uma
  // palavra («Quem sou eu?») fica.
  const semMarcas=s=>s.replace(/(^|\s)\?(?=[^\s?])/g,'$1');
  const titles=all('dc:title').map(semMarcas); if(!titles.length) return null;
  const pubs=all('dc:publisher'); const ids=all('dc:identifier');
  const img=ids.find(s=>/ImagesBN|rnod/i.test(s));
  const clean=s=>{let x=s.replace(/,\s*\d{3,4}\s*-\s*\d{0,4}\s*$/,'').trim();const m=x.match(/^([^,]+),\s*(.+)$/);return m?`${m[2]} ${m[1]}`.trim():x;};
  return { isbn, title:titles[0], author:all('dc:creator').map(clean).join(', '),
    publisher:pubs[0]||'', year:(all('dc:date')[0]||'').match(/\d{4}/)?.[0]||'',
    cover:img?img.replace(/^http:/,'https:'):'' };
}

// ═══════════════════════════════════════════════════════════════════════════
// NÚMERO DE PÁGINAS — sempre da EDIÇÃO EXATA (pelo ISBN), nunca a média da obra.
// Fontes, por ordem: Open Library (/isbn/<ISBN>.json, sem chave) → PORBASE
// (UNIMARC 215, edições portuguesas) → Google Books (gasta a quota, fica no fim).
// Cada ISBN só é perguntado uma vez: a resposta fica guardada neste browser
// (encontrado: sempre; sem resultado: volta a tentar passados 30 dias).
// ═══════════════════════════════════════════════════════════════════════════
const PAGES_MISS_TTL=30*24*3600*1000;
// pagesFromExtent vem de lib/livros.js.
function campoUnimarc(txt,tag,sub){
  const l=String(txt||'').split(/\r?\n/).find(x=>x.startsWith(tag+' ')); if(!l) return '';
  const m=l.match(new RegExp('\\$'+sub+'([^$]*)')); return m?m[1].replace(/<([^>]*)>/g,'$1').trim():'';
}
function pagesCache(){ try{ return JSON.parse(localStorage.getItem(offKey('pages_cache'))||'{}'); }catch{ return {}; } }
function pagesCacheSet(isbn,v){ try{ const c=pagesCache(); c[isbn]={...v,t:Date.now()}; localStorage.setItem(offKey('pages_cache'),JSON.stringify(c)); }catch{} }
async function pagesOpenLibrary(isbn){
  const r=await fetch(`https://openlibrary.org/isbn/${isbn}.json`); if(!r.ok) return null;
  const d=await r.json();
  const p=(d.number_of_pages>0&&d.number_of_pages<=5000)?d.number_of_pages:pagesFromExtent(d.pagination);
  return p?{pages:p,src:'Open Library',title:d.title||''}:null;
}
async function pagesPorbase(isbn){
  const r=await fetch(`/api/porbase-unimarc?id=${isbn}`,{headers:AUTH.authHeader()}); if(!r.ok) return null;
  const t=await r.text(); if(!t||/Registo inexistente/i.test(t)) return null;
  const p=pagesFromExtent(campoUnimarc(t,'215','a'));
  return p?{pages:p,src:'PORBASE',title:campoUnimarc(t,'200','a')}:null;
}
async function pagesGoogle(isbn){
  const r=await fetch(`/api/google-books?q=isbn:${isbn}`,{headers:AUTH.authHeader()}); if(!r.ok) return null;
  const d=await r.json(); const v=((d.items||[])[0]||{}).volumeInfo||{};
  return v.pageCount>0&&v.pageCount<=5000?{pages:v.pageCount,src:'Google Books',title:v.title||''}:null;
}
async function findPages(raw){
  const isbn=String(raw||'').replace(/[^0-9X]/gi,'').toUpperCase(); if(isbn.length!==10&&isbn.length!==13) return null;
  const c=pagesCache()[isbn];
  if(c&&(c.pages||Date.now()-c.t<PAGES_MISS_TTL)) return c.pages?c:null;
  const pt=/^(978|979)?(972|989)/.test(isbn);   // edição portuguesa: PORBASE primeiro
  const ordem=pt?[pagesPorbase,pagesOpenLibrary,pagesGoogle]:[pagesOpenLibrary,pagesPorbase,pagesGoogle];
  for(const f of ordem){
    try{ const r=await f(isbn); if(r){ pagesCacheSet(isbn,r); return r; } }catch(_){}
  }
  pagesCacheSet(isbn,{pages:null}); return null;
}
async function comPaginas(d){
  if(d&&!d.pagesTotal&&d.isbn){ const r=await findPages(d.isbn); if(r) d.pagesTotal=r.pages; }
  return d;
}

// ── Ferramenta «Completar páginas»: livros sem nº de páginas, com revisão ──
let pagesStop=false, pagesProps=[];
function pagesCandidates(){ return STATE.books.filter(b=>!(b.pages>0)); }
function openPagesTool(){
  closeAccountMenu();
  const todos=pagesCandidates(), comIsbn=todos.filter(b=>String(b.isbn||'').replace(/[^0-9X]/gi,'').length>=10);
  const semIsbn=todos.length-comIsbn.length;
  openSheet(`
    <div class="edit-head">Completar páginas</div>
    <p class="split-intro">Procuro o número de páginas da <strong>edição exata</strong> de cada livro, pelo ISBN: primeiro na Open Library e na PORBASE (para edições portuguesas) e só no fim no Google Books. <strong>Nada muda sem confirmares.</strong></p>
    <p class="split-intro">${comIsbn.length?`${comIsbn.length} ${comIsbn.length===1?'livro sem páginas tem':'livros sem páginas têm'} ISBN.`:'Não há livros sem páginas com ISBN.'}${semIsbn?` ${semIsbn} ${semIsbn===1?'não tem':'não têm'} ISBN: só dá para preencher à mão, na ficha.`:''}</p>
    <div id="pages-body"></div>
    <div class="edit-actions">
      ${comIsbn.length?'<button type="button" class="btn-edit" id="pages-go" data-action="startPagesTool">Procurar</button>':''}
      <button type="button" class="btn-lend" data-action="closeModal">Fechar</button>
    </div>`, comIsbn.length?'pages-go':null);
}
async function startPagesTool(){
  const c=pagesCandidates().filter(b=>String(b.isbn||'').replace(/[^0-9X]/gi,'').length>=10);
  pagesStop=false; pagesProps=[]; let nada=0;
  const go=$('pages-go'); if(go) go.remove();
  const body=$('pages-body');
  body.innerHTML=`<p class="split-progress" id="pages-progress" role="status" aria-live="polite">A procurar…</p><button type="button" class="btn-lend" data-action="stopPagesTool">Parar e ver o que já encontrei</button>`;
  for(let i=0;i<c.length&&!pagesStop;i++){
    const b=c[i], antes=pagesCache()[String(b.isbn).replace(/[^0-9X]/gi,'').toUpperCase()];
    const r=await findPages(b.isbn);
    if(r) pagesProps.push({id:b.id,title:b.title||'',pages:r.pages,src:r.src,found:r.title||'',ok:!r.title||titleSimilar(b.title,r.title)}); else nada++;
    const pr=$('pages-progress'); if(pr) pr.textContent=`A procurar ${i+1} de ${c.length}… ${pagesProps.length} ${pagesProps.length===1?'encontrado':'encontrados'}`;
    if(!$('pages-body')) return;                     // a ficha foi fechada
    if(!antes) await new Promise(res=>setTimeout(res,350));   // sem pressa com as fontes; o que veio da memória não espera
  }
  renderPagesResults(nada);
}
function renderPagesResults(nada){
  const body=$('pages-body'); if(!body) return;
  const semNada=nada?` Sem resultado em nenhuma fonte: ${nada} (volto a tentar daqui a 30 dias).`:'';
  if(!pagesProps.length){ body.innerHTML=`<p class="split-progress" role="status">Não encontrei páginas para nenhum livro.${semNada}</p>`; return; }
  const linha=(p,i)=>`<label class="split-item"><input type="checkbox" class="pages-check" data-i="${i}" ${p.ok?'checked':''}>
      <span><span class="split-after">${escHtml(p.title)} — <strong class="num">${p.pages}</strong> páginas</span>
      <span class="split-src">Encontrado em ${escHtml(p.src)}${p.found?`: ${escHtml(p.found)}`:''}</span>
      ${p.ok?'':'<span class="split-note">O título encontrado é diferente. Confirma antes de marcar.</span>'}</span></label>`;
  body.innerHTML=`<p class="split-progress" role="status">${pagesProps.length} ${pagesProps.length===1?'livro com páginas encontradas':'livros com páginas encontradas'}.${semNada} ${pagesProps.some(x=>!x.ok)?'Os que têm um título diferente ficam por marcar: confirma-os antes. ':''}Tira o visto aos que não estiverem certos.</p>
    <div class="split-list">${pagesProps.map(linha).join('')}</div>
    <button type="button" class="btn-edit split-apply" data-action="applyPagesTool">Gravar as marcadas</button>`;
}
async function applyPagesTool(){
  const marcadas=[...document.querySelectorAll('.pages-check')].filter(c=>c.checked).map(c=>pagesProps[Number(c.dataset.i)]);
  if(!marcadas.length){ closeModal(); return; }
  let feitos=0, falhas=0;
  for(const p of marcadas){
    const b=byId(p.id); if(!b||b.pages>0){ continue; }   // entretanto já tem páginas: não mexo
    try{ await DB.updateBook(p.id,{pagesTotal:p.pages}); feitos++; }catch(_){ falhas++; }
    const btn=document.querySelector('.split-apply'); if(btn) btn.textContent=`A gravar… ${feitos+falhas} de ${marcadas.length}`;
  }
  unsavedChanges=true; afterSave(); closeModal(); if(currentView==='catalogo') buildShelves();
  showToast(falhas?`${feitos} gravados, ${falhas} falharam`:`Páginas gravadas em ${feitos} ${feitos===1?'livro':'livros'}`);
}

async function searchByText(q){
  if(!q||q.length<3) return [];
  const ctrl=new AbortController(); setTimeout(()=>ctrl.abort(),8000);
  try{
    const r=await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=8&fields=title,author_name,isbn,publisher,first_publish_year,cover_i`,{signal:ctrl.signal});
    const d=await r.json();
    return (d.docs||[]).map(doc=>({title:doc.title||'',author:(doc.author_name||[]).join(', '),isbn:doc.isbn?doc.isbn[0]:'',publisher:(doc.publisher||[])[0]||'',year:doc.first_publish_year?String(doc.first_publish_year):'',cover:doc.cover_i?`https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`:''}));
  }catch{
    try{
      const r2=await fetch(`/api/google-books?q=${encodeURIComponent(q)}&maxResults=8`,{headers:AUTH.authHeader()});
      const d2=await r2.json();
      return (d2.items||[]).map(item=>{ const v=item.volumeInfo; return {title:v.title||'',author:(v.authors||[]).join(', '),isbn:v.industryIdentifiers?(v.industryIdentifiers[0]?.identifier||''):'',publisher:v.publisher||'',year:v.publishedDate?v.publishedDate.slice(0,4):'',cover:v.imageLinks?v.imageLinks.thumbnail.replace('http://','https://'):''} });
    }catch{}
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// HELPERS gerais
// ═══════════════════════════════════════════════════════════════════════════
function $(id){ return document.getElementById(id); }
// escHtml, escAttr, safeUrl, html`…` e raw vêm de lib/html.js (ver lib/ponte.js).
function pct(b){ return b.pages && b.pagesRead ? Math.round(b.pagesRead/b.pages*100) : 0; }
function fmtDate(iso){ if(!iso) return ''; const p=String(iso).slice(0,10).split('-'); return p.length===3 ? `${p[2]}/${p[1]}/${p[0]}` : iso; }
function daysAgo(d){ if(!d) return 0; return Math.floor((Date.now()-new Date(d).getTime())/86400000); }
function parseTags(v){ if(!v) return []; if(Array.isArray(v)) return v; try{ return JSON.parse(v); }catch{ return String(v).split(',').map(s=>s.trim()).filter(Boolean); } }

let toastTimer=null;
// Com uma janela aberta, o resto da página fica inerte: o teclado e os leitores
// de ecrã não saem da janela (o aria-modal sozinho não chega em todos os browsers).
// Ficam de fora a própria janela, o fundo escurecido, a confirmação, a câmara e os avisos.
const FORA_DO_INERTE=new Set(['book-modal','backdrop','confirm-dlg','cam-scan','toast']);
function fundoInerte(on){
  for(const el of document.body.children){
    if(FORA_DO_INERTE.has(el.id)||el.tagName==='SCRIPT') continue;
    el.inert=on;
  }
}
function showToast(msg){
  let t=$('toast');
  if(!t){ t=document.createElement('div'); t.id='toast'; t.className='toast'; t.setAttribute('role','status'); t.setAttribute('aria-live','polite'); document.body.appendChild(t); }
  t.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg><span></span>';
  t.querySelector('span').textContent=msg;
  void t.offsetWidth; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove('show'),2600);
}

// Toast usado depois de um addBook/addWish — avisa quando a gravação caiu
// para o fallback local (usePocketBase=true não garante que o create passou).
function saveToast(msg,merged){ if(merged) msg='Já tinhas este livro — quantidade aumentada'; showToast(lastSaveRemote||!usePocketBase?msg:msg+' — sem ligação: é enviado quando a rede voltar'); }

// ── MAPEAMENTO repo→preview ────────────────────────────────────────────────
const COVER_COLORS=['navy','brown','terra','gold','burg','slate','moss','rust','plum','olive','teal','forest','steel','wine','indigo','rose','sage'];
function colorFor(b){
  const key=String(b.id||b.isbn||b.title||'');
  let h=0; for(let i=0;i<key.length;i++) h=(h*31+key.charCodeAt(i))>>>0;
  return COVER_COLORS[h%COVER_COLORS.length];
}
// Estado do repo (nao-lido/a-ler/lido) → prateleira do preview (para-ler/a-ler/lido)
function shelfStatus(b){ return b.status==='lido'?'lido' : b.status==='a-ler'?'a-ler' : 'para-ler'; }
// Goodreads do repo (contagens 1..5) → histograma do preview (percentagens 5→1)
function grFromBook(b){
  const g=b.goodreadsData; if(!g) return null;
  const avg=g.classificacao!=null?Number(g.classificacao):null;
  const reviews=g.numAvaliacoes!=null?Number(g.numAvaliacoes):0;
  let dist=null;
  if(g.distribuicaoEstrelas){
    const c=g.distribuicaoEstrelas;
    const tot=[1,2,3,4,5].reduce((s,k)=>s+(c[k]||0),0);
    if(tot>0) dist=[5,4,3,2,1].map(k=>Math.round((c[k]||0)/tot*100));
  }
  if(avg==null && !dist) return null;
  return { avg:avg!=null?avg:0, reviews, dist:dist||[0,0,0,0,0] };
}
// Normaliza um livro do repo para o formato que os renderizadores do preview esperam
function normBook(b){
  return Object.assign({}, b, {
    color: b.color || colorFor(b),
    pages: parseInt(b.pagesTotal||b.pages||0)||0,
    pagesRead: parseInt(b.pagesRead||0)||0,
    _shelf: shelfStatus(b),
    synopsis: (b.goodreadsData&&b.goodreadsData.sinopse) || b.synopsis || '',
    gr: b.gr || grFromBook(b),
    dateAdded: b.dateAdded || (b.goodreadsEnrichedAt ? fmtDate(b.goodreadsEnrichedAt) : (b.added?fmtDate(b.added):'')),
  });
}

// ── CACHE / RECARGA ────────────────────────────────────────────────────────
function byId(id){ return STATE.books.find(b=>b.id===id); }
// Leituras e gravações ao mesmo tempo: só a leitura mais recente conta, e se houve uma
// gravação enquanto se lia (ex.: a Wishlist tem várias páginas), lê-se outra vez, senão
// a lista antiga chegava depois e apagava do ecrã o que acabou de ser gravado.
async function loadAll(){
  const g=loadAll.gen=(loadAll.gen||0)+1, w=loadAll.writes||0;   // contadores no próprio loadAll (sem globais novas)
  let [books,libs,wish,loans,share]=await Promise.all([DB.getBooks(),DB.getLibs(),DB.getWish(),DB.getLoans(),DB.getMyShare()]);
  if(g!==loadAll.gen) return;
  if(w!==(loadAll.writes||0)) return loadAll();
  // Isolamento por utilizador: na PocketBase, mostra só os registos do dono.
  // 'books' e 'loans' têm campo owner no schema → filtram já. 'libraries' e
  // 'wishlist' só filtram depois de lhes adicionares o campo owner (ver nota).
  if(usePocketBase && AUTH.user && AUTH.user.id){
    const uid=AUTH.user.id;
    books = books.filter(b=>b.owner===uid);
    loans = loans.filter(l=>l.owner===uid);
    if(libs.some(x=>'owner' in x)) libs = libs.filter(x=>x.owner===uid);
    if(wish.some(x=>'owner' in x)) wish = wish.filter(x=>x.owner===uid);
  }
  STATE.books = books.map(normBook);
  STATE.share = share;
  STATE.libs  = libs;
  STATE.wish  = wish;
  STATE.loans = loans;
  refreshALerCount();
  refreshLateBadge();
  renderFilterChips();
}
// Recarrega e volta a desenhar a vista actual
async function refresh(){ await loadAll(); rerender(); }
function rerender(){
  const fn = VIEWS[currentView] || buildShelves;
  fn();
}

// ═══════════════════════════════════════════════════════════════════════════
// ESTANTE (catálogo): está em views/estante.js.
// ═══════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
// RENDER — FICHA DO LIVRO (modal)
// ═══════════════════════════════════════════════════════════════════════════
function starHTML(n){ return Array.from({length:5},(_,i)=>`<span class="${i<n?'filled':''}">★</span>`).join(''); }
let lastFocusedEl=null;

function openModal(id){
  const b=byId(id); if(!b) return;
  const p=pct(b);
  const statusLabel=b._shelf==='a-ler'?'A ler':b._shelf==='lido'?'Lido':'Para ler';
  const badgeCls=b._shelf==='a-ler'?'mb-lendo':b._shelf==='lido'?'mb-lido':'mb-para';
  const GR_LABELS=['★★★★★','★★★★','★★★','★★','★'];
  const grRefresh=`<button type="button" class="gr-refresh" data-action="abrirEnriquecimento" data-id="${b.id}">${b.goodreadsData?'Atualizar':'Enriquecer'}</button>`;
  const grHTML=b.gr?`
    <div class="gr-block">
      <div class="gr-header"><span class="gr-title">Goodreads ${grRefresh}</span>
        <div class="gr-avg"><span class="gr-avg-num">${b.gr.avg?b.gr.avg.toFixed(2):'—'}</span><span class="gr-avg-sub">· ${Number(b.gr.reviews||0).toLocaleString('pt-PT')} avaliações</span></div>
      </div>
      ${b.gr.dist.map((d,i)=>`<div class="gr-row"><span class="gr-star-lbl">${GR_LABELS[i]}</span><div class="gr-bar-track"><div class="gr-bar-fill" style="width:${d}%"></div></div><span class="gr-bar-pct">${d}%</span></div>`).join('')}
    </div>`:'';
  // Sem dados Goodreads → linha discreta para enriquecer
  const enrichLine=(!b.goodreadsData)
    ? `<div class="enrich-line"><button type="button" class="gr-refresh" data-action="abrirEnriquecimento" data-id="${b.id}">Enriquecer com Goodreads</button></div>` : '';
  // Coleção / localização do livro
  const lib=STATE.libs.find(l=>l.id===b.library);
  const libLabel=lib?escHtml((lib.icon?lib.icon+' ':'')+lib.name):'—';
  const metaItems=[
    b.publisher?`<div><div class="meta-item-label">Editora</div><div class="meta-item-value">${escHtml(b.publisher)}</div></div>`:'',
    b.isbn?`<div><div class="meta-item-label">ISBN</div><div class="meta-item-value meta-item-mono">${escHtml(b.isbn)}</div></div>`:'',
    b.lang?`<div><div class="meta-item-label">Língua</div><div class="meta-item-value">${b.lang==='PT'?'Português':escHtml(b.lang)}</div></div>`:'',
    b.pages?`<div><div class="meta-item-label">Páginas</div><div class="meta-item-value">${Number(b.pages).toLocaleString('pt-PT')}</div></div>`:'',
    `<div><div class="meta-item-label">Coleção</div><div class="meta-item-value">${libLabel}</div></div>`,
    (b.quantity&&b.quantity>1)?`<div><div class="meta-item-label">Exemplares</div><div class="meta-item-value">${b.quantity}</div></div>`:'',
  ].filter(Boolean).join('');
  const metaHTML=metaItems?`<div class="modal-meta-grid">${metaItems}</div>`:'';
  const initial=escHtml((b.title||'?').charAt(0));
  const imgSrc=b.cover?`<img class="cover-photo" src="${escAttr(safeUrl(b.cover))}" alt="Capa de ${escAttr(b.title||'')}">`:'';

  // Sessão de leitura — junto ao progresso (não na fila de ações)
  const readingCta=b._shelf==='a-ler'
    ? `<button type="button" class="reading-cta" data-action="handleReadingBtn" data-id="${b.id}">▶ ${(readingState.active&&readingState.bookId===b.id)?'Continuar sessão de leitura':'Iniciar sessão de leitura'}</button>` : '';
  const returnBtn=b.lent?`<button type="button" class="btn-lend" data-action="returnBook" data-id="${b.id}">Devolver</button>`:'';

  $('modal-body').innerHTML=`
    <div class="modal-hero">
      <div class="modal-cover c-${b.color}">
        <div class="cover-front"><div class="cf-art"><span class="cf-initial">${initial}</span></div>
          <div class="cf-body"><div class="cf-title">${escHtml(b.title||'')}</div><div class="cf-author">${escHtml(b.author||'')}</div></div></div>
        ${imgSrc}
      </div>
      <div class="modal-meta">
        <span class="modal-badge ${badgeCls}">${statusLabel}</span>
        <h2 class="modal-title">${escHtml(b.title||'')}</h2>
        <div class="modal-author">${escHtml(b.author||'')}</div>
        ${b.rating?`<div class="modal-stars">${starHTML(b.rating)}</div>`:''}
      </div>
    </div>
    ${b.synopsis?`<p class="modal-sinopse">${escHtml(b.synopsis)}</p>`:''}
    ${b._shelf==='a-ler'&&b.pagesRead?`
    <div class="modal-progress"><div class="progress-label"><span>Progresso de leitura</span><span>${b.pagesRead} / ${b.pages} págs &mdash; ${p}%</span></div>
      <div class="progress-track"><div class="progress-bar" style="width:${p}%"></div></div></div>`:''}
    ${readingCta}
    ${metaHTML}
    ${grHTML}
    ${enrichLine}
    ${b.notes?`<div class="modal-section-label">As minhas notas</div><p class="modal-notes">${escHtml(b.notes)}</p>`:''}
    ${b.dateAdded?`<div class="modal-date">${b.goodreadsData?'Enriquecido':'Adicionado'} em ${escHtml(b.dateAdded)}</div>`:''}
    <div class="modal-actions">
      <button type="button" class="btn-edit" data-action="openEditModal" data-id="${b.id}">Editar</button>
      <button type="button" class="btn-lend" data-action="openLendModal" data-id="${b.id}">Emprestar</button>
      ${returnBtn}
      <button type="button" class="btn-delete" data-action="confirmDelete" data-id="${b.id}">Eliminar</button>
    </div>`;
  lastFocusedEl=document.activeElement;
  $('book-modal').classList.add('open'); $('backdrop').classList.add('open'); fundoInerte(true);
  document.body.style.overflow='hidden';
  const c=document.querySelector('#book-modal .modal-close-btn'); if(c) c.focus();
}
// A ficha tem sempre um nome para os leitores de ecrã: o primeiro título do
// conteúdo (livro, editar, emprestar, sessão de leitura…), ou «Ficha do livro».
function nameModal(){
  const m=$('book-modal'); if(!m) return;
  const h=m.querySelector('#modal-body h1, #modal-body h2, #modal-body h3, #modal-body .edit-head');
  if(h){ if(!h.id) h.id='book-modal-title'; m.setAttribute('aria-labelledby',h.id); m.removeAttribute('aria-label'); }
  else { m.removeAttribute('aria-labelledby'); m.setAttribute('aria-label','Ficha do livro'); }
}
if($('modal-body')) new MutationObserver(nameModal).observe($('modal-body'),{childList:true});
// Confirmação própria, com o aspeto da app (em vez da janela do navegador):
// botões com nome claro; Esc ou clicar fora = Cancelar.
function askConfirm(msg,{ok='Confirmar',cancel='Cancelar',danger=false}={}){
  const d=$('confirm-dlg');
  if(!d||typeof d.showModal!=='function') return Promise.resolve(window.confirm(msg));
  const yes=$('confirm-yes'), no=$('confirm-no'), prev=document.activeElement;
  $('confirm-msg').textContent=msg;
  yes.textContent=ok; no.textContent=cancel; yes.className=danger?'btn-delete':'btn-edit';
  return new Promise(res=>{
    const done=v=>{
      yes.onclick=no.onclick=d.onclick=d.oncancel=null;
      if(d.open) d.close();
      if(prev&&typeof prev.focus==='function') prev.focus();
      res(v);
    };
    yes.onclick=()=>done(true); no.onclick=()=>done(false);
    d.oncancel=e=>{ e.preventDefault(); done(false); };          // Esc
    d.onclick=e=>{ if(e.target===d) done(false); };              // clique fora da caixa
    d.showModal(); (danger?no:yes).focus();
  });
}
// A ficha grava por cima da vista (editar, emprestar, enriquecer, progresso de leitura).
// Quem grava marca viewStale=true; ao fechar a ficha a vista de fundo é redesenhada,
// senão continuava a mostrar o título, o estado ou o empréstimo antigos.
let viewStale=false;
function closeModal(){
  $('book-modal').classList.remove('open'); $('backdrop').classList.remove('open'); fundoInerte(false);
  document.body.style.overflow='';
  if(viewStale){ viewStale=false; rerender(); }
  let el=lastFocusedEl; lastFocusedEl=null;
  if(el&&!el.isConnected&&el.dataset&&el.dataset.id){   // redesenhado: procura o mesmo livro na vista nova
    el=document.querySelector(`[data-id="${CSS.escape(el.dataset.id)}"][data-action="${CSS.escape(el.dataset.action||'openModal')}"]`);
  }
  if(el&&el.isConnected&&typeof el.focus==='function') el.focus();
}
function trapModalFocus(e){
  if(e.key!=='Tab') return;
  const modal=$('book-modal'); if(!modal.classList.contains('open')) return;
  const sel='button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])';
  const items=Array.prototype.filter.call(modal.querySelectorAll(sel),el=>!el.disabled&&el.offsetParent!==null);
  if(!items.length) return;
  const first=items[0],last=items[items.length-1];
  if(e.shiftKey&&document.activeElement===first){ e.preventDefault(); last.focus(); }
  else if(!e.shiftKey&&document.activeElement===last){ e.preventDefault(); first.focus(); }
}

// ── EDITAR (persiste na PocketBase) ────────────────────────────────────────
function openEditModal(id){
  const b=byId(id); if(!b) return;
  const statusOpts=[['a-ler','A ler'],['lido','Lido'],['para-ler','Para ler']]
    .map(([v,l])=>`<option value="${v}" ${b._shelf===v?'selected':''}>${l}</option>`).join('');
  const ratingOpts=[0,1,2,3,4,5].map(n=>`<option value="${n}" ${(+b.rating||0)===n?'selected':''}>${n===0?'Sem avaliação':'★'.repeat(n)}</option>`).join('');
  const libOpts=`<option value="">Sem coleção</option>`+STATE.libs.map(l=>`<option value="${l.id}" ${b.library===l.id?'selected':''}>${escHtml((l.icon?l.icon+' ':'')+l.name)}</option>`).join('');
  $('modal-body').innerHTML=`
    <div class="edit-head">Editar ficha</div>
    <form class="edit-form" data-onsubmit="saveEdit" data-id="${id}">
      <div class="efield"><label for="ed-title">Título</label><input id="ed-title" value="${escAttr(b.title)}" required></div>
      <div class="efield"><label for="ed-author">Autor</label><input id="ed-author" value="${escAttr(b.author||'')}"></div>
      <div class="efield-row">
        <div class="efield"><label for="ed-status">Estado</label><select id="ed-status">${statusOpts}</select></div>
        <div class="efield"><label for="ed-rating">Avaliação</label><select id="ed-rating">${ratingOpts}</select></div>
      </div>
      <div class="efield"><label for="ed-lib">Coleção / Localização</label><select id="ed-lib">${libOpts}</select></div>
      <div class="efield-row">
        <div class="efield"><label for="ed-pages">Páginas</label><input id="ed-pages" type="number" inputmode="numeric" min="0" value="${b.pages||''}"></div>
        <div class="efield"><label for="ed-read">Páginas lidas</label><input id="ed-read" type="number" inputmode="numeric" min="0" value="${b.pagesRead||''}"></div>
      </div>
      <div class="efield"><label for="ed-publisher">Editora</label><input id="ed-publisher" value="${escAttr(b.publisher||'')}"></div>
      <div class="efield"><label for="ed-qty">Exemplares</label><input id="ed-qty" type="number" inputmode="numeric" min="1" value="${b.quantity||1}"></div>
      <div class="efield"><label for="ed-notes">As minhas notas</label><textarea id="ed-notes" rows="3">${escHtml(b.notes||'')}</textarea></div>
      <div class="edit-actions">
        <button type="submit" class="btn-edit">Guardar alterações</button>
        <button type="button" class="btn-lend" data-action="openModal" data-id="${id}">Cancelar</button>
      </div>
    </form>`;
  const f=$('ed-title'); if(f) f.focus();
}
async function saveEdit(e,id){
  if(e&&e.preventDefault) e.preventDefault();
  const v=q=>($(q)?$(q).value:'');
  const shelf=v('ed-status');                 // a-ler | lido | para-ler
  const status=shelf==='para-ler'?'nao-lido':shelf;   // canónico do repo
  const data={
    title:v('ed-title').trim(),
    author:v('ed-author').trim(),
    status,
    rating:parseInt(v('ed-rating'),10)||0,
    pagesTotal:parseInt(v('ed-pages'),10)||0,
    pagesRead:parseInt(v('ed-read'),10)||0,
    publisher:v('ed-publisher').trim(),
    quantity:Math.max(1,parseInt(v('ed-qty'),10)||1),
    notes:v('ed-notes').trim(),
    library:v('ed-lib'),
  };
  if(!data.title){ const t=$('ed-title'); if(t) t.focus(); return; }
  await DB.updateBook(id,data); unsavedChanges=true;
  afterSave(); viewStale=true;
  openModal(id);            // ficha actualizada
  showToast('Alterações guardadas');
}

// ── EMPRESTAR (livro + registo na coleção loans) ───────────────────────────
function openLendModal(id){
  const b=byId(id); if(!b) return;
  const dueIso=new Date(Date.now()+30*864e5).toISOString().slice(0,10);
  const locOpts=(STATE.libs.length?STATE.libs.map(l=>l.name):['Casa'])
    .map(l=>`<option value="${escAttr(l)}">${escHtml(l)}</option>`).join('');
  $('modal-body').innerHTML=`
    <div class="edit-head">Emprestar livro</div>
    <p class="lend-book">&ldquo;${escHtml(b.title)}&rdquo; &middot; ${escHtml(b.author||'')}</p>
    <form class="edit-form" data-onsubmit="confirmLend" data-id="${id}">
      <div class="efield"><label for="ln-who">A quem</label><input id="ln-who" placeholder="Quem leva o livro" autocomplete="off" required></div>
      <div class="efield-row">
        <div class="efield"><label for="ln-loc">Sai de</label><select id="ln-loc">${locOpts}</select></div>
        <div class="efield"><label for="ln-due">Devolução prevista</label><input id="ln-due" type="date" value="${dueIso}" required></div>
      </div>
      <div class="edit-actions">
        <button type="submit" class="btn-edit">Confirmar empréstimo</button>
        <button type="button" class="btn-lend" data-action="openModal" data-id="${id}">Cancelar</button>
      </div>
    </form>`;
  const f=$('ln-who'); if(f) f.focus();
}
async function confirmLend(e,id){
  if(e&&e.preventDefault) e.preventDefault();
  const b=byId(id); if(!b) return;
  const who=($('ln-who')||{}).value||'';
  const dueIso=($('ln-due')||{}).value||'';
  if(!who.trim()){ const w=$('ln-who'); if(w) w.focus(); return; }
  const outIso=new Date().toISOString().slice(0,10);
  await DB.updateBook(id,{lent:true,lentTo:who.trim(),lentDate:outIso});
  try{ await DB.addLoan({book:id,who:who.trim(),lentDate:outIso,dueDate:dueIso,returnedDate:'',returned:false}); }catch(_){}
  unsavedChanges=true; afterSave(); viewStale=true;
  $('modal-body').innerHTML=`
    <div class="lend-done">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
      <div class="lend-done-t">Empréstimo registado</div>
      <p class="lend-done-s">&ldquo;${escHtml(b.title)}&rdquo; está agora com <strong>${escHtml(who.trim())}</strong> &middot; devolução ${fmtDate(dueIso)}. Já aparece em <strong>Resumo &rsaquo; Emprestados</strong>.</p>
      <button type="button" class="btn-edit" data-action="closeModal">Concluir</button>
    </div>`;
  const d=document.querySelector('.lend-done .btn-edit'); if(d) d.focus();
}
async function returnBook(id){
  await DB.updateBook(id,{lent:false,lentTo:'',lentDate:''});
  try{ const open=(await DB.getLoans()).find(l=>l.book===id&&!l.returned);
       if(open) await DB.updateLoan(open.id,{returned:true,returnedDate:new Date().toISOString().slice(0,10)}); }catch(_){}
  unsavedChanges=true; await refresh(); closeModal(); showToast('Devolução registada');
}

// ── ELIMINAR (confirmação inline) ──────────────────────────────────────────
function confirmDelete(id){
  const wrap=document.querySelector('#book-modal .modal-actions'); if(!wrap) return;
  wrap.innerHTML=`<div class="del-confirm">
    <span class="del-q">Eliminar este livro da estante? Não dá para anular.</span>
    <div class="del-row">
      <button type="button" class="btn-delete" data-action="doDelete" data-id="${id}">Sim, eliminar</button>
      <button type="button" class="btn-lend" data-action="openModal" data-id="${id}">Cancelar</button>
    </div></div>`;
  const yes=wrap.querySelector('.btn-delete'); if(yes) yes.focus();
}
async function doDelete(id){
  await DB.deleteBook(id); unsavedChanges=true;
  afterSave(); closeModal(); buildShelves(); showToast('Livro eliminado');
}

// ── ENRIQUECER COM GOODREADS (URL) ─────────────────────────────────────────
function abrirEnriquecimento(id){
  const b=byId(id); if(!b) return;
  $('modal-body').innerHTML=`
    <div class="edit-head">Enriquecer com Goodreads</div>
    <p class="lend-book">&ldquo;${escHtml(b.title)}&rdquo;</p>
    <form class="edit-form" data-onsubmit="confirmEnrich" data-id="${id}">
      <div class="efield"><label for="gr-url">URL do livro no Goodreads</label>
        <input id="gr-url" type="url" placeholder="https://www.goodreads.com/book/show/..." value="${escAttr(b.goodreadsUrl||'')}" required></div>
      <div id="gr-status" class="isbn-status" role="status" aria-live="polite"></div>
      <div class="edit-actions">
        <button type="submit" class="btn-edit">Importar dados</button>
        <button type="button" class="btn-lend" data-action="openModal" data-id="${id}">Cancelar</button>
      </div>
    </form>`;
  const f=$('gr-url'); if(f) f.focus();
}
async function confirmEnrich(e,id){
  if(e&&e.preventDefault) e.preventDefault();
  const url=($('gr-url')||{}).value||''; const st=$('gr-status');
  if(!url.trim()) return;
  if(st){ st.className='isbn-status is-loading'; st.innerHTML='<span class="isbn-spin"></span>A importar do Goodreads…'; }
  try{
    const dados=await enriquecerComGoodreads(url.trim());
    await DB.updateBook(id,{ goodreadsUrl:url.trim(), goodreadsData:dados, goodreadsEnrichedAt:dados.enriquecidoEm });
    unsavedChanges=true; afterSave(); viewStale=true; openModal(id); showToast('Livro enriquecido ✓');
  }catch(err){ if(st){ st.className='isbn-status is-error'; st.textContent='Erro: '+err.message; } }
}

// ═══════════════════════════════════════════════════════════════════════════
// RESUMO (estatísticas, empréstimos, calendário, desafio e partilha): está em views/resumo.js.
// ═══════════════════════════════════════════════════════════════════════════
// Quadro de cortiça com título: usado pelo Resumo e pelas Coleções.
function boardWrap(kicker,title,sub,notesHtml){
  return `<section class="board-view"><div class="board-head"><div class="board-kicker">${kicker}</div><h1 class="board-title">${title}</h1><p class="board-sub">${sub}</p></div>
    <div class="board"><div class="pin-board">${notesHtml}</div></div></section>`;
}

// ═══════════════════════════════════════════════════════════════════════════
// RENDER — COLEÇÕES (= bibliotecas do repo)
// ═══════════════════════════════════════════════════════════════════════════
function renderCollections(){
  currentView='colecoes';
  const notes=STATE.libs.map(lib=>{
    const books=STATE.books.filter(b=>b.library===lib.id);
    const lidos=books.filter(b=>b._shelf==='lido').length, aLer=books.filter(b=>b._shelf==='a-ler').length;
    // mini-prateleira: altura e largura pelas páginas, como na estante grande
    const spines=books.length
      ? books.slice(0,14).map(b=>{ const p=Math.min((b.pages||300)/1000,1); return `<i class="c-${b.color||'navy'}" style="height:${Math.round(52+p*44)}%;width:${Math.round(11+p*9)}px"></i>`; }).join('')
      : '';
    return `<div class="note note-col">
      <div class="col-shelf" aria-hidden="true">${spines||'<span class="col-shelf-empty">prateleira vazia</span>'}</div>
      <div class="note-title" style="margin-bottom:3px">${escHtml((lib.icon?lib.icon+' ':'')+lib.name)}</div>
      ${lib.desc?`<div class="col-desc">${escHtml(lib.desc)}</div>`:''}
      <div class="col-count"><strong class="num">${books.length}</strong> ${books.length===1?'livro':'livros'}${books.length?` · <span class="num">${lidos}</span> ${lidos===1?'lido':'lidos'}${aLer?` · <span class="num">${aLer}</span> a ler`:''}`:''}</div>
      <div class="col-actions">
        <button type="button" class="col-link" data-action="setFilter" data-arg="col:${lib.id}" data-goto="catalogo">Ver na estante</button>
        <button type="button" class="col-link col-del" data-action="deleteCollection" data-id="${lib.id}">Apagar</button>
      </div>
    </div>`;
  }).join('')+`<div class="note note-new note-col">
      <label for="new-col" class="note-title" style="margin-bottom:8px">Nova coleção</label>
      <input id="new-col" class="new-col-input" type="text" placeholder="Ex.: Casa de férias" data-enter="createCollection">
      <button type="button" class="new-col-btn" data-action="createCollection">Criar</button>
    </div>`;
  $('main').innerHTML=boardWrap('As tuas bibliotecas','Coleções',
    'Cada sítio onde guardas livros tem a sua prateleira. Coleção e localização são a mesma coisa.',notes);
}
async function deleteCollection(libId){
  const lib=STATE.libs.find(l=>l.id===libId); const n=STATE.books.filter(b=>b.library===libId).length;
  const msg=n?`Apagar «${lib?lib.name:'esta coleção'}»? Os ${n} ${n===1?'livro continua':'livros continuam'} na estante, mas ${n===1?'fica':'ficam'} sem coleção.`:`Apagar «${lib?lib.name:'esta coleção'}»?`;
  if(!await askConfirm(msg,{ok:'Apagar',danger:true})) return;
  await DB.deleteLib(libId); unsavedChanges=true; afterSave(); renderCollections(); showToast('Coleção apagada');
}
async function createCollection(){
  const el=$('new-col'); const v=(el&&el.value||'').trim();
  if(!v){ if(el) el.focus(); return; }
  await DB.addLib({name:v,icon:'📚',desc:''}); unsavedChanges=true; afterSave(); renderCollections();
}

// ═══════════════════════════════════════════════════════════════════════════
// WISHLIST: o ecrã está em views/wishlist.js e as ferramentas em views/wishlist-ferramentas.js.
// ═══════════════════════════════════════════════════════════════════════════
document.addEventListener('change',e=>{
  if(e.target&&e.target.id==='cat-sort'){ setShelfSort(e.target.value); return; }
  if(e.target&&e.target.id==='ext-csv'){ handleExtCsv(e.target.files&&e.target.files[0]); return; }
});

// Abre a ficha (o mesmo painel do livro) com um formulário já preenchido.
function openSheet(html,focusId){
  $('modal-body').innerHTML=html;
  lastFocusedEl=document.activeElement;
  $('book-modal').classList.add('open'); $('backdrop').classList.add('open'); fundoInerte(true);
  document.body.style.overflow='hidden';
  const f=focusId&&$(focusId); if(f) f.focus();
}

// ADICIONAR (por ISBN, por título, à mão e pelos leitores USB, Bluetooth e câmara): está em views/adicionar.js.

// ═══════════════════════════════════════════════════════════════════════════
// SESSÃO DE LEITURA — cronómetro flutuante + painel de progresso
// ═══════════════════════════════════════════════════════════════════════════
let readingState={ active:false, paused:false, bookId:null, bookTitle:'', bookCover:'', color:'slate',
  pagesStart:0, pagesCurrent:0, pagesTotal:0, elapsed:0, timerHandle:null };

function fmtTime(ms){ const s=Math.floor(ms/1000),m=Math.floor(s/60),h=Math.floor(m/60);
  return h>0?`${h}:${String(m%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; }

async function handleReadingBtn(bookId){
  if(readingState.active&&readingState.bookId===bookId){ openReadingPanel(); return; }
  if(readingState.active){ if(!await askConfirm('Tens uma sessão activa noutro livro. Terminar e começar esta?',{ok:'Terminar e começar'})) return; await stopReadingSession(true); }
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
async function stopReadingSession(save){
  clearInterval(readingState.timerHandle);
  if(save&&readingState.bookId){
    const b=byId(readingState.bookId);
    const sessions=parseTags(b&&b.readingSessions||'[]').filter(Boolean);
    sessions.push({ date:new Date().toISOString(), duration:readingState.elapsed, pagesStart:readingState.pagesStart, pagesEnd:readingState.pagesCurrent });
    const upd={ pagesRead:readingState.pagesCurrent, pagesTotal:readingState.pagesTotal||(b&&b.pagesTotal)||0, readingSessions:JSON.stringify(sessions) };
    if(readingState.pagesTotal&&readingState.pagesCurrent>=readingState.pagesTotal){ upd.status='lido'; showToast('Livro terminado. Fica marcado como lido.'); }
    await DB.updateBook(readingState.bookId,upd); unsavedChanges=true; afterSave(); viewStale=true;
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
  try{ const s=JSON.parse(saved); if(s.bookId){ Object.assign(readingState,s,{active:true,paused:true,elapsed:0}); updateFloat(); $('reading-float').classList.add('visible'); } }catch{}
}

// ── Painel no modal (usado pela sessão de leitura e pela importação) ──────
function openPanel(html){
  $('modal-body').innerHTML=html;
  lastFocusedEl=document.activeElement;
  $('book-modal').classList.add('open'); $('backdrop').classList.add('open'); fundoInerte(true); document.body.style.overflow='hidden';
}

// IMPORTAR E EXPORTAR (CSV, cópia de segurança, Goodreads e Calibre): está em views/importar.js.

// ADMINISTRAÇÃO (convites, contas, estado do servidor): está em views/admin.js.

function showLoginNotice(msg){
  showToast(msg);
  const gate=document.querySelector('#login-gate .login-box');
  if(gate&&!$('login-notice')){ const p=document.createElement('p'); p.id='login-notice'; p.className='login-notice'; p.setAttribute('role','alert'); p.textContent=msg; gate.appendChild(p); }
  else if($('login-notice')) $('login-notice').textContent=msg;
}
// ═══════════════════════════════════════════════════════════════════════════
// NAVEGAÇÃO
// ═══════════════════════════════════════════════════════════════════════════
const VIEWS={ catalogo:buildShelves, stats:renderResumo, adicionar:renderAdd, colecoes:renderCollections, wishlist:renderWishlist, admin:renderAdmin };
function setNav(btn,view){
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
  if(btn) btn.classList.add('active');
  const v=view||'catalogo'; currentView=v;
  const fb=document.querySelector('.filter-bar'); if(fb) fb.style.display=(v==='catalogo')?'':'none';
  if(v==='catalogo') renderFilterChips();
  (VIEWS[v]||buildShelves)(); window.scrollTo({top:0});
}
function gotoAdd(){
  const addBtn=Array.prototype.find.call(document.querySelectorAll('.nav-btn'),b=>/adicionar/i.test(b.textContent));
  if(addBtn) setNav(addBtn,'adicionar'); else renderAdd();
}
function refreshALerCount(){ const el=$('aler-count'); if(el) el.textContent=STATE.books.filter(b=>b._shelf==='a-ler').length; }
function gotoALer(){
  const navBtns=document.querySelectorAll('.nav-btn'); navBtns.forEach(b=>b.classList.remove('active'));
  if(navBtns[0]) navBtns[0].classList.add('active'); currentView='catalogo';
  const fb=document.querySelector('.filter-bar'); if(fb) fb.style.display='';
  filtrarEstante('a-ler'); window.scrollTo({top:0});
}

// ═══════════════════════════════════════════════════════════════════════════
// AMBIENTES + TEMA (persistente em localStorage)
// "noturna" é o tema escuro: também liga data-theme="dark", por isso as regras
// escuras que já existiam continuam a funcionar. applyTheme/toggleTheme ficam
// por compatibilidade (o valor antigo 'theme'='dark' passa a "noturna").
// ═══════════════════════════════════════════════════════════════════════════
const AMBIENTES=[
  {id:'outono',  nome:'Outono acolhedor',  wall:'#efe2cc', wood:'#8a5a32'},
  {id:'noturna', nome:'Biblioteca noturna',wall:'#1d2f2a', wood:'#3e2716'},
  {id:'gabinete',nome:'Gabinete',          wall:'#dde3d2', wood:'#c9a678'},
  {id:'chuva',   nome:'Sótão de chuva',    wall:'#cfd8e0', wood:'#7d7266'},
];
function setAmbiente(id){
  if(!AMBIENTES.some(a=>a.id===id)) id='outono';
  const root=document.documentElement;
  root.setAttribute('data-ambiente',id);
  if(id==='noturna') root.setAttribute('data-theme','dark'); else root.removeAttribute('data-theme');
  try{ localStorage.setItem('ambiente',id); localStorage.removeItem('theme'); }catch{}
  renderAmbienteGrid();
}
function renderAmbienteGrid(){
  const g=$('amb-grid'); if(!g) return;
  const cur=document.documentElement.getAttribute('data-ambiente')||'outono';
  g.innerHTML=AMBIENTES.map(a=>`<button type="button" class="amb" aria-pressed="${a.id===cur}" data-action="setAmbiente" data-arg="${a.id}">
    <span class="sw" style="background:${a.wall};border-bottom:5px solid ${a.wood}" aria-hidden="true"><i style="height:20px;background:#7a3b2e"></i><i style="height:26px;background:#2f4f5e"></i><i style="height:18px;background:#9c6a22"></i><i style="height:24px;background:#3d5c40"></i></span>${a.nome}</button>`).join('');
}
function initAmbiente(){
  let id='';
  try{ id=localStorage.getItem('ambiente')||(localStorage.getItem('theme')==='dark'?'noturna':''); }catch{}
  if(!id) id=(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)?'noturna':'outono';
  setAmbiente(id);
}
function applyTheme(theme){ setAmbiente(theme==='dark'?'noturna':'outono'); }
function toggleTheme(){ setAmbiente(document.documentElement.getAttribute('data-ambiente')==='noturna'?'outono':'noturna'); }
function toggleAccountMenu(force){
  const m=$('account-menu'), b=$('top-reader'); if(!m||!b) return;
  const open=force===undefined?m.hidden:force;
  m.hidden=!open; b.setAttribute('aria-expanded',String(open));
  if(open) renderAmbienteGrid();
}
function closeAccountMenu(){ const m=$('account-menu'); if(m&&!m.hidden) toggleAccountMenu(false); }
document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeAccountMenu(); });

// ═══════════════════════════════════════════════════════════════════════════
// LOGIN — Google OAuth (PocketBase, PKCE) com fallback offline
// ═══════════════════════════════════════════════════════════════════════════
function showLoginScreen(){
  const gate=$('login-gate'); if(!gate) return;
  gate.classList.remove('hidden'); gate.setAttribute('aria-hidden','false');
  document.documentElement.style.overflow='hidden';
}
function hideLoginScreen(){
  const gate=$('login-gate'); if(!gate) return;
  gate.classList.add('hidden'); gate.setAttribute('aria-hidden','true');
  document.documentElement.style.overflow='';
}
function setReaderChip(name){
  const av=$('top-reader-av'), nm=$('top-reader-name'), chip=$('top-reader');
  const initial=(name||'M').trim().charAt(0).toUpperCase();
  if(av){ av.textContent=initial; av.style.background='var(--green-mid)'; }
  if(nm) nm.textContent=(name&&name.includes('@'))?name.split('@')[0]:(name||'Conta');
  if(chip) chip.hidden=false;
  const lo=$('am-logout'), ls=$('am-logout-sep'); if(lo) lo.hidden=false; if(ls) ls.hidden=false;
  checkAdmin();
}
// Entrada principal do gate (botão "Entrar com Google")
// Modo de demonstração (estante de exemplo guardada só no browser): só em
// testes — ficheiro local ou localhost. No site a sério, se o servidor não
// responder, a app diz isso em vez de mostrar livros falsos.
const DEMO_OK = location.protocol==='file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.hostname.endsWith('.localhost');
function showServerDown(){
  const n=$('login-note');
  if(n){ n.textContent='Não consegui ligar ao servidor. Os teus livros estão a salvo lá — tenta outra vez daqui a pouco.'; n.hidden=false; }
  const btn=$('g-btn');
  if(btn){ const t=btn.querySelector('span'); if(t) t.textContent='Tentar outra vez'; const g=btn.querySelector('.g-logo'); if(g) g.style.display='none'; }
  showLoginScreen();
}
async function doLogin(e){
  if(e&&e.preventDefault) e.preventDefault();
  if(AUTH_REQUIRED&&usePocketBase){ return startGoogleLogin(); }
  if(!DEMO_OK){
    const n=$('login-note'); if(n){ n.textContent='A tentar ligar…'; n.hidden=false; }
    if(await checkPB()){ location.reload(); return; }
    return showServerDown();
  }
  // modo offline / demonstração (file://): entra com perfil local
  await enterApp('Visitante');
}
// Avisos do ecrã de entrada: no próprio ecrã (o toast fica por baixo dele).
function loginNote(msg){ const n=$('login-note'); if(n){ n.textContent=msg; n.hidden=false; } else showToast(msg); }
async function startGoogleLogin(){
  try{
    const r=await fetch(`${PB_URL}/api/collections/users/auth-methods`);
    const m=await r.json();
    const providers=m.authProviders||(m.oauth2&&m.oauth2.providers)||[];
    const google=providers.find(p=>p.name==='google');
    if(!google){
      loginNote(DEMO_OK
        ? 'O login com Google ainda não está configurado neste PocketBase de teste. Para entrar com os teus dados, restaura a cópia da produção (passo 4 de docs/testar-localmente.md). Para ver só o visual, para o PocketBase de teste e recarrega: a app abre em modo de demonstração.'
        : 'O login com Google não está configurado neste servidor. Fala com quem gere esta estante.');
      return;
    }
    sessionStorage.setItem(AUTH.STATE_KEY,google.state);
    sessionStorage.setItem(AUTH.VERIFIER_KEY,google.codeVerifier);
    // Redirect full-page: o Google devolve o utilizador à raiz da SPA com ?code=.
    // A SPA detecta o code no boot e troca-o via PocketBase API.
    const REDIRECT=location.origin+'/';   // produção: o teu domínio · teste local: http://localhost:8080/
    const base=(google.authURL||google.authUrl||'').replace(/redirect_uri=[^&]*/,'redirect_uri='+encodeURIComponent(REDIRECT));
    location.href=base;
  }catch(err){ loginNote('Não consegui começar o login ('+err.message+'). Tenta outra vez daqui a pouco.'); }
}
async function handleOAuthCallback(){
  const params=new URLSearchParams(location.search);
  const code=params.get('code'), state=params.get('state');
  if(!code||!state) return false;
  const savedState=sessionStorage.getItem(AUTH.STATE_KEY);
  const verifier=sessionStorage.getItem(AUTH.VERIFIER_KEY);
  if(!savedState||state!==savedState){ loginNote('O login não foi concluído (validação falhou). Carrega outra vez em «Entrar com Google».'); return false; }
  // Troca o code pelo token via endpoint real do PocketBase 0.22.
  // redirectUrl DEVE coincidir com o que foi enviado ao Google em startGoogleLogin().
  const redirectUrl=location.origin+'/';
  try{
    const r=await fetch(`${PB_URL}/api/collections/users/auth-with-oauth2`,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({provider:'google',code,codeVerifier:verifier,redirectUrl})});
    if(!r.ok){
      let msg='HTTP '+r.status;
      try{ const j=await r.json(); if(j&&j.message) msg=j.message; }catch(_){}
      history.replaceState({},'',location.pathname);
      if(r.status===403){ showLoginNotice(msg); return false; }
      throw new Error(msg);
    }
    const data=await r.json();
    AUTH.token=data.token; AUTH.user=data.record;
    history.replaceState({},'',location.pathname);
    return true;
  }catch(err){ loginNote('Erro no login com Google: '+err.message+'. Tenta outra vez.'); return false; }
}
// ── Sessão: confirma e renova o token no PocketBase ───────────────────────
// Um token expirado não dá erro nas listas (o PocketBase devolve-as vazias),
// por isso sem isto a app mostrava a estante vazia sem explicar porquê.
let lastSessionRefresh=0, sessionEndReason='';
async function refreshSession(){
  if(!AUTH.token) return false;
  try{
    const r=await fetch(`${PB_URL}/api/collections/users/auth-refresh`,{method:'POST',headers:AUTH.authHeader()});
    if(r.status===401||r.status===403||r.status===404){
      // 403 = o servidor recusou (ex.: conta suspensa) → mostra a mensagem dele
      if(r.status===403){ try{ const d=await r.json(); sessionEndReason=d&&d.message||''; }catch(_){} }
      AUTH.clear(); return false;
    }
    if(r.ok){
      const d=await r.json();
      if(d.token) AUTH.token=d.token;
      if(d.record) AUTH.user=Object.assign({},AUTH.user||{},d.record);
      lastSessionRefresh=Date.now();
    }
  }catch(_){ /* sem rede: mantém a sessão e tenta mais tarde */ }
  return true;
}
function sessionExpired(){
  const n=$('login-note');
  if(n){ n.textContent=sessionEndReason||'A tua sessão terminou. Entra outra vez para continuar.'; n.hidden=false; }
  showLoginScreen();
}
// Com a app aberta: renova de 6 em 6 horas e quando voltas ao separador (se já passou 1 hora).
let sessionKeeperOn=false;
function startSessionKeeper(){
  if(sessionKeeperOn||!usePocketBase) return; sessionKeeperOn=true;
  const check=async()=>{ if(!AUTH.token) return; if(!(await refreshSession())) sessionExpired(); };
  setInterval(check,6*60*60*1000);
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'&&Date.now()-lastSessionRefresh>60*60*1000) check();
  });
}

async function logout(){
  // Alterações feitas sem rede ainda por enviar: ficam guardadas para esta
  // conta (e são enviadas quando voltares a entrar com ela); a cópia de
  // leitura é apagada para não ficar neste computador.
  const n=pendingCount();
  if(n&&!await askConfirm(`Tens ${n===1?'1 alteração feita sem rede':n+' alterações feitas sem rede'} por enviar. Ficam guardadas neste computador e são enviadas quando voltares a entrar com esta conta. Terminar a sessão?`,{ok:'Terminar sessão'})) return;
  clearOfflineCache();
  AUTH.clear();
  if(AUTH_REQUIRED){ location.reload(); return; }
  showLoginScreen();
  const lo=$('am-logout'), ls=$('am-logout-sep'); if(lo) lo.hidden=true; if(ls) ls.hidden=true;
}

function seedDefaultLibs(){
  if(STATE.libs.length) return;
  ['Sala','Escritório','Quarto'].forEach(name=>LOCAL.addLib({name,icon:'📚',desc:''}));
}

// Dados de DEMONSTRAÇÃO — iguais ao preview. Só carregam em modo offline
// (file:// ou PocketBase indisponível) quando a base local ainda está vazia.
// Em produção com PocketBase, NUNCA correm: vês os teus livros reais.
const DEMO_SEED = {
 "books": [
  {
   "id": "1",
   "isbn": "9789722522489",
   "title": "O Crime do Padre Amaro",
   "author": "Eça de Queirós",
   "publisher": "Bertrand Editora",
   "lang": "PT",
   "status": "a-ler",
   "pagesTotal": 528,
   "pagesRead": 185,
   "rating": 0,
   "synopsis": "Padre Amaro, um jovem seminarista, é enviado para a pequena cidade de Leiria, onde começa um caso amoroso com Amélia, filha de uma devota feligresa. Uma obra devastadora que expõe a hipocrisia e a corrupção moral da Igreja Católica portuguesa do século XIX.",
   "notes": "",
   "color": "navy",
   "gr": {
    "avg": 4.1,
    "reviews": 28400,
    "dist": [
     48,
     32,
     14,
     4,
     2
    ]
   },
   "dateAdded": "15/01/2026",
   "library": "lib1",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "2",
   "isbn": "9789722054881",
   "title": "A Montanha Mágica",
   "author": "Thomas Mann",
   "publisher": "D. Quixote",
   "lang": "PT",
   "status": "a-ler",
   "pagesTotal": 854,
   "pagesRead": 120,
   "rating": 0,
   "synopsis": "Hans Castorp visita o seu primo num sanatório nos Alpes suíços e acaba por ficar sete anos. A montanha torna-se uma metáfora da Europa pré-guerra — um mundo isolado onde se confrontam ideias filosóficas, políticas e existenciais.",
   "notes": "",
   "color": "brown",
   "gr": {
    "avg": 4,
    "reviews": 142000,
    "dist": [
     42,
     34,
     16,
     5,
     3
    ]
   },
   "dateAdded": "02/03/2026",
   "library": "lib3",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "3",
   "isbn": "9789722107501",
   "title": "Ensaio sobre a Cegueira",
   "author": "José Saramago",
   "publisher": "Caminho",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 352,
   "pagesRead": 0,
   "rating": 5,
   "synopsis": "Uma cidade é subitamente assolada por uma epidemia de cegueira branca. Uma mulher, única que mantém a visão, acompanha o marido ao quarentena onde assistirá ao colapso da civilização e à bestialidade humana.",
   "notes": "Devastador e belo. Uma parábola sobre a condição humana que não abandona a memória.",
   "color": "terra",
   "gr": {
    "avg": 4.1,
    "reviews": 386000,
    "dist": [
     47,
     31,
     14,
     5,
     3
    ]
   },
   "dateAdded": "18/06/2026",
   "library": "lib1",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "4",
   "isbn": "9789723713916",
   "title": "Mensagem",
   "author": "Fernando Pessoa",
   "publisher": "Assírio & Alvim",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 128,
   "pagesRead": 0,
   "rating": 5,
   "synopsis": "O único livro em português publicado em vida por Fernando Pessoa. Uma visão mítica e simbólica da história de Portugal, desde as origens até ao Quinto Império — uma meditação sobre o destino grandioso e a melancolia de uma nação.",
   "notes": "",
   "color": "gold",
   "gr": {
    "avg": 4.2,
    "reviews": 18700,
    "dist": [
     52,
     28,
     12,
     5,
     3
    ]
   },
   "dateAdded": "22/11/2025",
   "library": "lib3",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "5",
   "isbn": "9789720455351",
   "title": "Os Maias",
   "author": "Eça de Queirós",
   "publisher": "Porto Editora",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 680,
   "pagesRead": 0,
   "rating": 5,
   "synopsis": "A saga de três gerações da família Maia serve de pretexto para uma crónica impiedosa da sociedade lisboeta do século XIX: a sua frivolidade, provincianismo e estagnação moral. Considerado o romance mais completo do realismo português.",
   "notes": "A crónica perfeita da decadência da sociedade lisboeta oitocentista.",
   "color": "burg",
   "gr": {
    "avg": 4.2,
    "reviews": 22100,
    "dist": [
     54,
     28,
     12,
     4,
     2
    ]
   },
   "dateAdded": "10/09/2025",
   "library": "lib2",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "6",
   "isbn": "9789896411503",
   "title": "Crime e Castigo",
   "author": "Fiódor Dostoiévski",
   "publisher": "Relógio D'Água",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 671,
   "pagesRead": 0,
   "rating": 5,
   "synopsis": "Raskólnikov, um ex-estudante de São Petersburgo, comete um assassínio na convicção de ser um homem superior às leis morais comuns. O romance segue o seu colapso psicológico e a inevitável busca pela redenção.",
   "notes": "Raskolnikov é um dos personagens mais perturbadores e fascinantes de toda a literatura.",
   "color": "slate",
   "gr": {
    "avg": 4.3,
    "reviews": 728000,
    "dist": [
     56,
     27,
     11,
     4,
     2
    ]
   },
   "dateAdded": "05/07/2025",
   "library": "lib2",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "7",
   "isbn": "9789722111355",
   "title": "A Jangada de Pedra",
   "author": "José Saramago",
   "publisher": "Caminho",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 360,
   "pagesRead": 0,
   "rating": 4,
   "synopsis": "A Península Ibérica desprende-se subitamente da Europa e deriva pelo Atlântico. Cinco personagens percorrem este novo continente à deriva, numa alegoria sobre a identidade ibérica e a relação com a Europa.",
   "notes": "",
   "color": "moss",
   "gr": {
    "avg": 4,
    "reviews": 34200,
    "dist": [
     41,
     33,
     17,
     6,
     3
    ]
   },
   "dateAdded": "14/04/2025",
   "library": "lib3",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "8",
   "isbn": "9789723713084",
   "title": "O Processo",
   "author": "Franz Kafka",
   "publisher": "Assírio & Alvim",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 256,
   "pagesRead": 0,
   "rating": 4,
   "synopsis": "Josef K. é preso numa manhã sem razão aparente e processado por uma lei e tribunal que nunca chegará a conhecer. Uma obra sobre a alienação, a culpa e o absurdo das estruturas de poder modernas.",
   "notes": "A burocracia como pesadelo existencial. K. somos todos nós.",
   "color": "rust",
   "gr": {
    "avg": 4,
    "reviews": 412000,
    "dist": [
     43,
     31,
     16,
     6,
     4
    ]
   },
   "dateAdded": "28/02/2025",
   "library": "lib1",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "9",
   "isbn": "9789896414597",
   "title": "Em Busca do Tempo Perdido",
   "author": "Marcel Proust",
   "publisher": "Relógio D'Água",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 3031,
   "pagesRead": 0,
   "rating": 5,
   "synopsis": "A obra monumental de Proust, em sete volumes, é uma reflexão sobre a memória, o tempo, o amor e a arte. O narrador evoca a sua vida desde a infância em Combray até à alta sociedade parisiense do início do século XX.",
   "notes": "",
   "color": "plum",
   "gr": {
    "avg": 4.2,
    "reviews": 98400,
    "dist": [
     50,
     28,
     13,
     5,
     4
    ]
   },
   "dateAdded": "11/12/2024",
   "library": "lib2",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "10",
   "isbn": "9789721005099",
   "title": "A Náusea",
   "author": "Jean-Paul Sartre",
   "publisher": "Europa-América",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 256,
   "pagesRead": 0,
   "rating": 4,
   "synopsis": "Antoine Roquentin, historiador isolado numa cidade francesa, começa a sentir uma estranha repulsa pelas coisas e pela sua própria existência. O diário da sua náusea é o manifesto literário do existencialismo sartriano.",
   "notes": "",
   "color": "olive",
   "gr": {
    "avg": 3.9,
    "reviews": 178000,
    "dist": [
     38,
     33,
     18,
     7,
     4
    ]
   },
   "dateAdded": "03/10/2024",
   "library": "lib3",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "11",
   "isbn": "9789726083290",
   "title": "Admirável Mundo Novo",
   "author": "Aldous Huxley",
   "publisher": "Antígona",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 311,
   "pagesRead": 0,
   "rating": 4,
   "synopsis": "No século XXV, a humanidade vive num estado totalitário onde a felicidade é garantida pelo condicionamento genético e pelo consumo de soma. Uma distopia sobre o perigo de uma sociedade que troca a liberdade pelo conforto.",
   "notes": "Distopia mais assustadora que 1984 — não porque nos forçam, mas porque queremos.",
   "color": "teal",
   "gr": {
    "avg": 4,
    "reviews": 892000,
    "dist": [
     44,
     30,
     16,
     6,
     4
    ]
   },
   "dateAdded": "19/08/2024",
   "library": "lib3",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "12",
   "isbn": "9789724147024",
   "title": "O Senhor dos Anéis",
   "author": "J.R.R. Tolkien",
   "publisher": "ASA",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 1178,
   "pagesRead": 0,
   "rating": 5,
   "synopsis": "A Terra Média é ameaçada pelo Senhor das Trevas Sauron e o seu Um Anel. Frodo Boleiro e a sua Sociedade partem numa jornada épica para destruir o Anel nas Fendas da Perdição. A obra fundadora da fantasia épica moderna.",
   "notes": "",
   "color": "forest",
   "gr": {
    "avg": 4.5,
    "reviews": 1640000,
    "dist": [
     62,
     23,
     9,
     3,
     3
    ]
   },
   "dateAdded": "07/06/2024",
   "library": "lib3",
   "added": "",
   "lent": true,
   "lentTo": "Convidado 1",
   "lentDate": "2026-05-25"
  },
  {
   "id": "13",
   "isbn": "9789726088219",
   "title": "A Peste",
   "author": "Albert Camus",
   "publisher": "Livros do Brasil",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 308,
   "pagesRead": 0,
   "rating": 5,
   "synopsis": "Oran, uma cidade argelina, é isolada por uma epidemia de peste. O Dr. Rieux e os seus companheiros lutam contra a doença num romance alegórico sobre a resistência humana ao absurdo, ao mal e à morte.",
   "notes": "Releio cada vez que o mundo piora. Ou seja, regularmente.",
   "color": "steel",
   "gr": {
    "avg": 4.1,
    "reviews": 647000,
    "dist": [
     48,
     29,
     14,
     5,
     4
    ]
   },
   "dateAdded": "15/03/2024",
   "library": "lib3",
   "added": "",
   "lent": true,
   "lentTo": "Convidado 2",
   "lentDate": "2026-05-02"
  },
  {
   "id": "14",
   "isbn": "9789722050982",
   "title": "Ficciones",
   "author": "Jorge Luis Borges",
   "publisher": "Quetzal",
   "lang": "PT",
   "status": "lido",
   "pagesTotal": 208,
   "pagesRead": 0,
   "rating": 5,
   "synopsis": "Colecção de contos labirínticos que exploram bibliotecas infinitas, mapas do tamanho do mundo, livros de areia, e jardins de caminhos que se bifurcam. A obra que fundou a literatura fantástica sul-americana.",
   "notes": "",
   "color": "wine",
   "gr": {
    "avg": 4.5,
    "reviews": 212000,
    "dist": [
     61,
     23,
     10,
     3,
     3
    ]
   },
   "dateAdded": "02/01/2024",
   "library": "lib3",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "15",
   "isbn": "9789722048996",
   "title": "Moby Dick",
   "author": "Herman Melville",
   "publisher": "Dom Quixote",
   "lang": "PT",
   "status": "nao-lido",
   "pagesTotal": 720,
   "pagesRead": 0,
   "rating": 0,
   "synopsis": "O capitão Ahab lidera a tripulação do Pequod numa obsessiva perseguição à baleia branca que lhe arrancou a perna. Um épico sobre a obsessão, a natureza e os limites da razão humana.",
   "notes": "",
   "color": "navy",
   "gr": {
    "avg": 3.5,
    "reviews": 418000,
    "dist": [
     31,
     28,
     21,
     11,
     9
    ]
   },
   "dateAdded": "",
   "library": "",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "16",
   "isbn": "9789896417512",
   "title": "Dom Quixote",
   "author": "Miguel de Cervantes",
   "publisher": "Relógio D'Água",
   "lang": "PT",
   "status": "nao-lido",
   "pagesTotal": 1072,
   "pagesRead": 0,
   "rating": 0,
   "synopsis": "Dom Quixote de la Mancha, enlouquecido pela leitura de romances de cavalaria, parte com o seu escudeiro Sancho Pança em aventuras imaginárias. Considerado o primeiro romance moderno e um dos mais influentes da literatura universal.",
   "notes": "",
   "color": "terra",
   "gr": {
    "avg": 3.9,
    "reviews": 284000,
    "dist": [
     38,
     29,
     18,
     9,
     6
    ]
   },
   "dateAdded": "",
   "library": "",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "17",
   "isbn": "9789896413248",
   "title": "Ulisses",
   "author": "James Joyce",
   "publisher": "Relógio D'Água",
   "lang": "PT",
   "status": "nao-lido",
   "pagesTotal": 933,
   "pagesRead": 0,
   "rating": 0,
   "synopsis": "Um único dia em Dublin — 16 de Junho de 1904 — visto através da consciência de Leopold Bloom, Stephen Dedalus e Molly Bloom. Considerado o romance mais ambicioso e influente do século XX.",
   "notes": "O grande desafio.",
   "color": "indigo",
   "gr": {
    "avg": 3.7,
    "reviews": 192000,
    "dist": [
     35,
     27,
     19,
     10,
     9
    ]
   },
   "dateAdded": "",
   "library": "lib2",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "18",
   "isbn": "9789722049924",
   "title": "Cem Anos de Solidão",
   "author": "Gabriel García Márquez",
   "publisher": "Dom Quixote",
   "lang": "PT",
   "status": "nao-lido",
   "pagesTotal": 471,
   "pagesRead": 0,
   "rating": 0,
   "synopsis": "A saga da família Buendía ao longo de sete gerações em Macondo, uma cidade imaginária na Colômbia. A obra-prima do realismo mágico latino-americano.",
   "notes": "",
   "color": "moss",
   "gr": {
    "avg": 4.1,
    "reviews": 1120000,
    "dist": [
     48,
     27,
     14,
     6,
     5
    ]
   },
   "dateAdded": "",
   "library": "",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "19",
   "isbn": "9789722049023",
   "title": "A Insustentável Leveza do Ser",
   "author": "Milan Kundera",
   "publisher": "Dom Quixote",
   "lang": "PT",
   "status": "nao-lido",
   "pagesTotal": 309,
   "pagesRead": 0,
   "rating": 0,
   "synopsis": "Tomáš, Tereza, Sabina e Franz vivem as suas vidas em Praga e no exílio durante a ocupação soviética da Checoslováquia. Um romance filosófico sobre o peso e a leveza da existência, o amor e a liberdade.",
   "notes": "",
   "color": "rose",
   "gr": {
    "avg": 4.1,
    "reviews": 362000,
    "dist": [
     47,
     29,
     15,
     6,
     3
    ]
   },
   "dateAdded": "",
   "library": "",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "20",
   "isbn": "9789726083207",
   "title": "1984",
   "author": "George Orwell",
   "publisher": "Antígona",
   "lang": "PT",
   "status": "nao-lido",
   "pagesTotal": 328,
   "pagesRead": 0,
   "rating": 0,
   "synopsis": "Winston Smith vive num mundo totalitário governado pelo Grande Irmão, onde a história é reescrita e o pensamento independente é crime. A distopia definitiva sobre vigilância, propaganda e o esmagamento do indivíduo.",
   "notes": "",
   "color": "slate",
   "gr": {
    "avg": 4.2,
    "reviews": 4200000,
    "dist": [
     52,
     27,
     12,
     5,
     4
    ]
   },
   "dateAdded": "",
   "library": "",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "21",
   "isbn": "9789724147031",
   "title": "O Hobbit",
   "author": "J.R.R. Tolkien",
   "publisher": "ASA",
   "lang": "PT",
   "status": "nao-lido",
   "pagesTotal": 310,
   "pagesRead": 0,
   "rating": 0,
   "synopsis": "Bilbo Boleiro, um hobbit pacato, é convencido pelo feiticeiro Gandalf a juntar-se a treze anões numa aventura para recuperar o tesouro guardado pelo dragão Smaug na Montanha Solitária.",
   "notes": "",
   "color": "gold",
   "gr": {
    "avg": 4.3,
    "reviews": 1580000,
    "dist": [
     55,
     26,
     11,
     4,
     4
    ]
   },
   "dateAdded": "",
   "library": "",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  },
  {
   "id": "22",
   "isbn": "9789726088875",
   "title": "O Apanhador no Centeio",
   "author": "J.D. Salinger",
   "publisher": "Livros do Brasil",
   "lang": "PT",
   "status": "nao-lido",
   "pagesTotal": 277,
   "pagesRead": 0,
   "rating": 0,
   "synopsis": "Holden Caulfield, um adolescente revoltado, foge do seu internato e passa três dias em Nova Iorque, numa deambulação que é um dos mais autênticos retratos da alienação juvenil da literatura do século XX.",
   "notes": "",
   "color": "rust",
   "gr": {
    "avg": 3.8,
    "reviews": 2280000,
    "dist": [
     36,
     29,
     18,
     10,
     7
    ]
   },
   "dateAdded": "",
   "library": "",
   "added": "",
   "lent": false,
   "lentTo": "",
   "lentDate": ""
  }
 ],
 "libs": [
  {
   "id": "lib1",
   "name": "Escritório",
   "icon": "📚",
   "desc": ""
  },
  {
   "id": "lib2",
   "name": "Universidade",
   "icon": "📚",
   "desc": ""
  },
  {
   "id": "lib3",
   "name": "Casa",
   "icon": "📚",
   "desc": ""
  }
 ],
 "wish": [
  {
   "id": "wish1",
   "title": "Klara e o Sol",
   "author": "Kazuo Ishiguro",
   "priority": "alta",
   "status": "desejado",
   "url": "",
   "cover": "",
   "notes": "Bertrand · 18,80 €"
  },
  {
   "id": "wish2",
   "title": "O Conto da Aia",
   "author": "Margaret Atwood",
   "priority": "alta",
   "status": "desejado",
   "url": "",
   "cover": "",
   "notes": "Almedina · 15,50 €"
  },
  {
   "id": "wish3",
   "title": "A Casa dos Espíritos",
   "author": "Isabel Allende",
   "priority": "média",
   "status": "comprado",
   "url": "",
   "cover": "",
   "notes": "Wook · 19,90 €"
  },
  {
   "id": "wish4",
   "title": "O Nome do Vento",
   "author": "Patrick Rothfuss",
   "priority": "média",
   "status": "desejado",
   "url": "",
   "cover": "",
   "notes": "Wook · 21,90 €"
  },
  {
   "id": "wish5",
   "title": "Sapiens",
   "author": "Yuval Noah Harari",
   "priority": "baixa",
   "status": "adicionado",
   "url": "",
   "cover": "",
   "notes": "Fnac · 22,00 €"
  }
 ],
 "loans": [
  {
   "id": "loan1",
   "book": "12",
   "who": "Convidado 1",
   "lentDate": "2026-05-25",
   "dueDate": "2026-06-25",
   "returnedDate": "",
   "returned": false
  },
  {
   "id": "loan2",
   "book": "13",
   "who": "Convidado 2",
   "lentDate": "2026-05-02",
   "dueDate": "2026-06-02",
   "returnedDate": "",
   "returned": false
  },
  {
   "id": "loan3",
   "book": "6",
   "who": "Convidado 3",
   "lentDate": "2026-04-10",
   "dueDate": "2026-05-10",
   "returnedDate": "2026-04-10",
   "returned": true
  }
 ]
};
function seedDemoData(){
  localStorage.setItem('books', JSON.stringify(DEMO_SEED.books));
  localStorage.setItem('libs',  JSON.stringify(DEMO_SEED.libs));
  localStorage.setItem('wish',  JSON.stringify(DEMO_SEED.wish));
  localStorage.setItem('loans', JSON.stringify(DEMO_SEED.loans));
}

// ── Entrar na app (depois de autenticado / offline) ────────────────────────
async function enterApp(readerName){
  hideLoginScreen();
  setReaderChip(readerName||(AUTH.user&&(AUTH.user.name||AUTH.user.email))||'Conta');
  await loadAll();
  if(!usePocketBase && !STATE.books.length){ seedDemoData(); await loadAll(); }
  else if(!STATE.libs.length){ seedDefaultLibs(); await loadAll(); }
  rerender();   // a vista atual: se a pessoa já mudou de secção durante o arranque, não volta ao Catálogo
  restoreReadingSession();
}

// ═══════════════════════════════════════════════════════════════════════════
// ARRANQUE
// ═══════════════════════════════════════════════════════════════════════════
// ── Vista pública /c/<token> — estante partilhada, sem login ───────────────
// Pedido sem Authorization a /api/partilha/<token> (pb_hooks/partilha.pb.js).
// É o servidor que escolhe os campos: só título, autor, capa, coleção, estado
// e quantidade. Notas, preço, empréstimos e sessões nunca saem.
async function fetchPublicShare(token){
  const res=await fetch(`${PB_URL}/api/partilha/${encodeURIComponent(token)}`);
  if(!res.ok) throw new Error('share indisponível');
  const data=await res.json();
  return {books:data.books||[], libs:data.libs||[]};
}
function publicShareHtml(books,libs){
  const libName=id=>{ const l=libs.find(x=>x.id===id); return l?((l.icon?l.icon+' ':'')+l.name):''; };
  const statusLabel={lido:'Lido','a-ler':'A ler'};
  const cards=books.map(b=>{
    const st=statusLabel[b.status]||'Por ler';
    const lib=libName(b.library);
    const cover=b.cover?`<img src="${escAttr(safeUrl(b.cover))}" alt="" loading="lazy">`:`<div class="pub-cover-fallback">${escHtml((b.title||'?').charAt(0))}</div>`;
    return `<div class="pub-card">
      <div class="pub-cover">${cover}</div>
      <div class="pub-title">${escHtml(b.title||'')}</div>
      <div class="pub-author">${escHtml(b.author||'')}</div>
      <div class="pub-meta">${escHtml(lib)}${lib?' · ':''}${st}${b.quantity>1?' · ×'+b.quantity:''}</div>
    </div>`;
  }).join('');
  return `<main class="pub-shelf">
    <header class="pub-head"><h1>📚 Uma coleção partilhada</h1><p>${books.length} livro${books.length===1?'':'s'}</p></header>
    <div class="pub-grid">${cards||'<p class="pub-empty">Sem livros para mostrar.</p>'}</div>
  </main>`;
}
async function renderPublicShare(token){
  document.body.innerHTML='<main class="pub-shelf"><p class="pub-loading">A carregar…</p></main>';
  try{
    const {books,libs}=await fetchPublicShare(token);
    document.body.innerHTML=publicShareHtml(books,libs);
  }catch(e){
    document.body.innerHTML='<main class="pub-shelf"><p class="pub-empty">Este link não existe ou já não está ativo.</p></main>';
  }
}

// Computador (≥900px): o menu passa para o cabeçalho; no telemóvel e tablet
// volta à barra de madeira em baixo. É o mesmo elemento (os cliques usam
// data-action), só muda de sítio.
function placeNav(){
  const inner=document.querySelector('.nav-inner'), top=document.querySelector('.top-bar'), base=document.querySelector('.bottom-baseboard');
  if(!inner||!top||!base) return;
  const desk=window.matchMedia('(min-width:900px)').matches;
  if(desk&&inner.parentElement!==top) top.insertBefore(inner, top.querySelector('.search-wrap'));
  if(!desk&&inner.parentElement!==base) base.appendChild(inner);
  document.body.classList.toggle('nav-top',desk);
}
if(window.matchMedia) window.matchMedia('(min-width:900px)').addEventListener('change',placeNav);

(async function init(){
  // Rota pública de partilha: nem passa pelo login, é só leitura.
  const shareMatch=location.pathname.match(/^\/c\/([^/]+)/);
  if(shareMatch){ await renderPublicShare(decodeURIComponent(shareMatch[1])); return; }
  placeNav();

  // PWA: regista o service worker (necessário para "Adicionar ao ecrã principal")
  if('serviceWorker' in navigator){ navigator.serviceWorker.register('sw.js').catch(()=>{}); }

  // tema persistido
  initAmbiente();

  await checkPB();
  verificarBiblioReads();   // não bloqueia

  // listeners estáticos
  const search=$('search-input');
  if(search) search.addEventListener('input',()=>{
    if(currentView!=='catalogo'){
      document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
      const cat=document.querySelector('.nav-btn'); if(cat) cat.classList.add('active');
      const fb=document.querySelector('.filter-bar'); if(fb) fb.style.display='';
    }
    buildShelves();
  });
  document.addEventListener('keydown',e=>{
    if(e.target&&e.target.id==='scan-input'&&e.key==='Enter'){ e.preventDefault(); const v=e.target.value; e.target.value=''; if(v) procScan(v); return; }
    if(e.key==='Escape'){ if($('confirm-dlg')?.open) return; closeModal(); closeCameraScan(); }
  });
  document.addEventListener('keydown',trapModalFocus,true);
  const jf=$('json-file-input');
  if(jf) jf.addEventListener('change',e=>{ const f=e.target.files[0]; e.target.value=''; handleJSONLoad(f); });
  window.addEventListener('beforeunload',e=>{ if(unsavedChanges&&!usePocketBase){ e.preventDefault(); e.returnValue=''; } });

  // fluxo de autenticação
  if(AUTH_REQUIRED&&usePocketBase){
    if(location.search.includes('code=')){ const ok=await handleOAuthCallback(); if(ok){ lastSessionRefresh=Date.now(); await enterApp(); startSessionKeeper(); return; } }
    if(AUTH.isValid){
      if(await refreshSession()){ await enterApp(); startSessionKeeper(); return; }
      sessionExpired(); return;
    }
    showLoginScreen();   // espera pelo botão Google
  }else{
    // Sem servidor: em testes (localhost / file://) o botão entra em modo de
    // demonstração; no site a sério mostra «Não consegui ligar ao servidor».
    if(DEMO_OK) showLoginScreen(); else showServerDown();
  }
})();


