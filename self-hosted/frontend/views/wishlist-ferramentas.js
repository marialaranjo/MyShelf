// Wishlist — ferramentas: «Separar título e autor» e «Procurar duplicados».
// Módulo ES (PR 11 do plano, ecrã a ecrã). Usa do app.js, quando corre (nunca ao
// carregar): STATE, DB, $, openSheet, closeModal, askConfirm, showToast, afterSave,
// offKey, AUTH e unsavedChanges.
import { escHtml, escAttr } from '../lib/html.js';
import { isbnNorm } from '../lib/livros.js';
import { normTitle, compactName, titleSimilar, proposeWishSplit } from '../lib/texto.js';
import { registar } from '../lib/acoes.js';
import { guardarLocal, registarFalha, temResposta } from '../lib/avisos.js';
import { renderWishlist } from './wishlist.js';

// ── Separar título e autor nos desejos ────────────────────────────────────
// Listas coladas sem «—» ficaram com o autor colado ao título («A Biblioteca
// da Meia-Noite Matt Haig») ou com outro texto no campo do autor («Yellowface
// R.F. Kuang»). Para cada desejo, procura no Google Books e depois na Open
// Library; só propõe separar quando o NOME de um autor encontrado aparece no
// fim do texto e o resto bate com o título encontrado. Nada muda sem revisão.
let wishSplitStop=false, wishSplitProps=[];
async function lookupForSplit(q){
  const out=[]; let falhou=false;
  try{
    const r=await fetch(`/api/google-books?q=${encodeURIComponent(q)}&maxResults=8`,{headers:AUTH.authHeader()});
    if(temResposta(r)){ const d=await r.json(); for(const it of (d.items||[])){ const v=it.volumeInfo||{}; out.push({src:'Google Books',title:v.title||'',authors:v.authors||[]}); } }
  }catch(e){ falhou=true; registarFalha('separar: Google Books',e); }
  try{
    const r=await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=8&fields=title,author_name`);
    if(temResposta(r)){ const d=await r.json(); for(const doc of (d.docs||[])) out.push({src:'Open Library',title:doc.title||'',authors:doc.author_name||[]}); }
  }catch(e){ falhou=true; registarFalha('separar: Open Library',e); }
  return {res:out,falhou};
}
function wishSplitChecked(){ try{ return new Set(JSON.parse(localStorage.getItem(offKey('wishsplit_ok'))||'[]')); }catch{ return new Set(); } }
function markWishSplitChecked(ids){ const s=wishSplitChecked(); ids.forEach(i=>s.add(i)); guardarLocal(offKey('wishsplit_ok'),JSON.stringify([...s].slice(-3000))); }
function wishSplitCandidates(){
  const ok=wishSplitChecked();
  return STATE.wish.filter(w=>['desejado','comprado'].includes(w.status||'desejado')&&w.title&&!ok.has(w.id));
}
function openWishSplit(){
  const c=wishSplitCandidates(), total=STATE.wish.filter(w=>['desejado','comprado'].includes(w.status||'desejado')).length;
  openSheet(`
    <div class="edit-head">Separar título e autor</div>
    <p class="split-intro">Procuro cada desejo no Google Books e na Open Library. Só proponho uma mudança quando o nome de um autor encontrado aparece no fim do texto e o resto corresponde ao título. <strong>Nada muda sem confirmares.</strong></p>
    <p class="split-intro">${c.length?`${c.length} ${c.length===1?'desejo para analisar':'desejos para analisar'}${total>c.length?` (${total-c.length} já vistos antes, salto-os)`:''}. Demora cerca de ${Math.max(1,Math.round(c.length*0.6/60))} min.`:'Já analisei todos os desejos.'}</p>
    <div id="split-body"></div>
    <div class="edit-actions">
      ${c.length?'<button type="button" class="btn-edit" id="split-go" data-action="startWishSplit">Começar</button>':''}
      <button type="button" class="btn-lend" data-action="closeModal">Fechar</button>
    </div>`, c.length?'split-go':null);
}
async function startWishSplit(){
  const c=wishSplitCandidates(); wishSplitStop=false; wishSplitProps=[];
  const semNada=[]; let semResposta=0;
  const go=$('split-go'); if(go) go.remove();
  const body=$('split-body');
  body.innerHTML=`<p class="split-progress" id="split-progress" role="status" aria-live="polite">A analisar…</p><button type="button" class="btn-lend" data-action="stopWishSplit">Parar e ver o que já encontrei</button>`;
  for(let i=0;i<c.length&&!wishSplitStop;i++){
    const w=c[i];
    const {res,falhou}=await lookupForSplit(`${w.title||''} ${w.author||''}`.trim());
    const prop=proposeWishSplit(w,res.filter(r=>r.src==='Google Books'),'Google Books')||proposeWishSplit(w,res.filter(r=>r.src==='Open Library'),'Open Library');
    // Uma fonte falhou: este desejo não conta como visto, para voltar a ser analisado.
    if(prop) wishSplitProps.push(prop); else if(falhou) semResposta++; else semNada.push(w.id);
    const pr=$('split-progress'); if(pr) pr.textContent=`A analisar ${i+1} de ${c.length}… ${wishSplitProps.length} ${wishSplitProps.length===1?'proposta':'propostas'}`;
    if(!$('split-body')) return;   // a ficha foi fechada
  }
  markWishSplitChecked(semNada);
  renderWishSplitResults(semResposta);
}
function renderWishSplitResults(semResposta){
  const body=$('split-body'); if(!body) return;
  const aviso=semResposta?` ${semResposta} ${semResposta===1?'desejo ficou':'desejos ficaram'} por analisar: o Google Books ou a Open Library não responderam. Tenta outra vez mais tarde.`:'';
  if(!wishSplitProps.length){ body.innerHTML='<p class="split-progress" role="status"></p>'; body.firstElementChild.textContent='Não encontrei nada para corrigir.'+aviso; return; }
  const linha=(p,i)=>`<label class="split-item"><input type="checkbox" class="split-check" data-i="${i}" checked>
      <span><span class="split-before">${escHtml(p.before.title)}${p.before.author?` <em>— ${escHtml(p.before.author)}</em>`:' <em>— sem autor</em>'}</span>
      <span class="split-after">${escHtml(p.after.title)} <em>— ${escHtml(p.after.author)}</em></span>
      ${p.after.extra?`<span class="split-note">«${escHtml(p.after.extra)}» passa para as notas</span>`:''}
      <span class="split-src">Encontrado em ${escHtml(p.source)}: ${escHtml(p.match)}</span></span></label>`;
  body.innerHTML=`<p class="split-progress" role="status">${wishSplitProps.length} ${wishSplitProps.length===1?'proposta':'propostas'}. Tira o visto às que não estiverem certas.</p>
    <div class="split-list">${wishSplitProps.map(linha).join('')}</div>
    <button type="button" class="btn-edit split-apply" data-action="applyWishSplit">Aplicar as marcadas</button>`;
  body.firstElementChild.append(aviso);
}
async function applyWishSplit(){
  const marcadas=[...document.querySelectorAll('.split-check')].filter(c=>c.checked).map(c=>wishSplitProps[Number(c.dataset.i)]);
  const todas=wishSplitProps.map(p=>p.id);
  if(!marcadas.length){ markWishSplitChecked(todas); closeModal(); return; }
  let feitos=0, falhas=0;
  for(const p of marcadas){
    const w=STATE.wish.find(x=>x.id===p.id); if(!w){ falhas++; continue; }
    const notes=p.after.extra?[w.notes,`${p.after.extra} (estava junto ao título/autor)`].filter(Boolean).join('\n'):w.notes;
    try{ await DB.updateWish(p.id,{title:p.after.title,author:p.after.author,...(p.after.extra?{notes}:{})}); feitos++; }catch(_){ falhas++; }
    const b=document.querySelector('.split-apply'); if(b) b.textContent=`A aplicar… ${feitos+falhas} de ${marcadas.length}`;
  }
  markWishSplitChecked(todas);
  unsavedChanges=true; afterSave(); closeModal(); renderWishlist();
  showToast(falhas?`${feitos} corrigidos, ${falhas} falharam`:`${feitos} ${feitos===1?'desejo corrigido':'desejos corrigidos'}`);
}

// ── Procurar duplicados na wishlist ───────────────────────────────────────
// Olha só para os desejos que ainda não estão na estante. São o mesmo livro
// quando têm o mesmo ISBN, ou o mesmo título com o mesmo autor (ou sem autor
// num deles). De cada grupo fica um, à escolha; os outros são apagados, mas o
// que tinham de útil (capa, link, prioridade, notas…) passa para o que fica.
// Assinala ainda os desejos que já tens na estante. Nada muda sem revisão.
let wishDupGroups=[], wishDupShelf=[];
const WISH_ORDEM={desejado:0,comprado:1,adicionado:2};
const authorKey=a=>normTitle(a).split(' ').filter(Boolean).sort().join(' ');
const mesmoAutor=(a,b)=>{ const x=authorKey(a), y=authorKey(b); return !x||!y||x===y; };
const wishInfo=w=>['isbn','cover','url','notes','priority','author'].filter(k=>w[k]).length;
const wishQuando=w=>Date.parse(w.added||w.created||'')||Infinity;
function findWishDups(){
  const ativos=STATE.wish.filter(w=>(w.status||'desejado')!=='adicionado'&&normTitle(w.title));
  const pai=new Map(ativos.map(w=>[w.id,w.id]));
  const raiz=id=>{ while(pai.get(id)!==id) id=pai.get(id); return id; };
  const unir=(a,b)=>{ const x=raiz(a), y=raiz(b); if(x!==y) pai.set(y,x); };
  const porIsbn=new Map(), porTitulo=new Map();
  for(const w of ativos){
    const i=isbnNorm(w.isbn);
    if(i){ if(porIsbn.has(i)) unir(porIsbn.get(i),w.id); else porIsbn.set(i,w.id); }
    const t=normTitle(w.title); if(!porTitulo.has(t)) porTitulo.set(t,[]); porTitulo.get(t).push(w);
  }
  for(const l of porTitulo.values())
    for(let a=0;a<l.length;a++) for(let b=a+1;b<l.length;b++) if(mesmoAutor(l[a].author,l[b].author)) unir(l[a].id,l[b].id);
  const grupos=new Map();
  for(const w of ativos){ const r=raiz(w.id); if(!grupos.has(r)) grupos.set(r,[]); grupos.get(r).push(w); }
  // O que fica por omissão: o mais completo; depois o mais avançado (comprado); depois o mais antigo.
  const ordem=(a,b)=>wishInfo(b)-wishInfo(a)||WISH_ORDEM[b.status||'desejado']-WISH_ORDEM[a.status||'desejado']||wishQuando(a)-wishQuando(b);
  const dup=[...grupos.values()].filter(g=>g.length>1).map(g=>g.sort(ordem));
  const emGrupo=new Set(dup.flat().map(w=>w.id));
  const naEstante=w=>STATE.books.some(b=>{
    const i=isbnNorm(w.isbn); if(i&&isbnNorm(b.isbn)===i) return true;
    return normTitle(b.title)===normTitle(w.title)&&mesmoAutor(b.author,w.author);
  });
  return { grupos:dup, estante:ativos.filter(w=>!emGrupo.has(w.id)&&naEstante(w)), naEstante };
}
// O que passa dos repetidos para o desejo que fica (só preenche o que lhe falta).
function mergeWish(fica,vao){
  const d={};
  for(const k of ['author','isbn','cover','url','priority']) if(!fica[k]){ const v=vao.find(w=>w[k]); if(v) d[k]=v[k]; }
  const notas=[...new Set([fica,...vao].map(w=>(w.notes||'').trim()).filter(Boolean))];
  if(notas.length>((fica.notes||'').trim()?1:0)) d.notes=notas.join('\n');
  const st=[fica,...vao].map(w=>w.status||'desejado').sort((a,b)=>WISH_ORDEM[b]-WISH_ORDEM[a])[0];
  if(st!==(fica.status||'desejado')) d.status=st;
  return d;
}
function openWishDups(){
  const {grupos,estante,naEstante}=findWishDups();
  wishDupGroups=grupos; wishDupShelf=estante;
  const estado={desejado:'Desejado',comprado:'Comprado'};
  const detalhe=w=>[estado[w.status||'desejado'],w.isbn&&`ISBN ${escHtml(w.isbn)}`,w.priority&&`prioridade ${escHtml(w.priority)}`,w.url&&'com link',w.notes&&'com notas',w.cover&&'com capa'].filter(Boolean).join(' · ');
  const nome=w=>`${escHtml(w.title||'')}${w.author?` <em>— ${escHtml(w.author)}</em>`:' <em>— sem autor</em>'}`;
  const grupoHtml=(g,i)=>`<fieldset class="dup-group">
      <legend>«${escHtml(g[0].title||'')}» · ${g.length} desejos</legend>
      <label class="dup-on"><input type="checkbox" id="dup-on-${i}" checked> Juntar este grupo</label>
      <p class="split-note">Fica o que está marcado; os outros são apagados.</p>
      ${naEstante(g[0])?'<p class="split-note">Este livro também já está na estante.</p>':''}
      ${g.map((w,j)=>`<label class="split-item"><input type="radio" name="dup-keep-${i}" value="${escAttr(w.id)}" ${j?'':'checked'} aria-label="Fica este: ${escAttr(w.title||'')}${w.author?` — ${escAttr(w.author)}`:''}">
        <span><span class="split-after">${nome(w)}</span><span class="split-src">${detalhe(w)}</span></span></label>`).join('')}
    </fieldset>`;
  const estanteHtml=estante.length?`<h3 class="dup-h">Já estão na estante (${estante.length})</h3>
    <p class="split-intro">Passam para «Já na estante». Não são apagados nem criam livros novos.</p>
    <div class="split-list dup-list">${estante.map((w,i)=>`<label class="split-item"><input type="checkbox" id="dup-shelf-${i}" checked>
      <span><span class="split-after">${nome(w)}</span><span class="split-src">${detalhe(w)}</span></span></label>`).join('')}</div>`:'';
  const nada=!grupos.length&&!estante.length;
  openSheet(`
    <div class="edit-head">Procurar duplicados</div>
    <p class="split-intro">Comparo os desejos que ainda não estão na estante: mesmo ISBN, ou mesmo título e autor. De cada grupo fica um (escolhe qual) e o que os outros tinham de útil passa para ele. <strong>Nada muda sem confirmares.</strong></p>
    <div id="dup-body">
      ${nada?'<p class="split-progress" role="status">Não encontrei desejos repetidos nem desejos que já estejam na estante.</p>':''}
      ${grupos.length?`<h3 class="dup-h">Repetidos (${grupos.length} ${grupos.length===1?'grupo':'grupos'})</h3><div class="split-list dup-list">${grupos.map(grupoHtml).join('')}</div>`:''}
      ${estanteHtml}
    </div>
    <div class="edit-actions">
      ${nada?'':'<button type="button" class="btn-edit" id="dup-go" data-action="applyWishDups">Aplicar as marcadas</button>'}
      <button type="button" class="btn-lend" data-action="closeModal">Fechar</button>
    </div>`, nada?null:'dup-go');
}
async function applyWishDups(){
  // Lê as escolhas antes de mexer no ecrã.
  const planos=wishDupGroups.map((g,i)=>{
    if(!$(`dup-on-${i}`)?.checked) return null;
    const id=document.querySelector(`input[name="dup-keep-${i}"]:checked`)?.value;
    const fica=g.find(w=>w.id===id)||g[0];
    return { fica, vao:g.filter(w=>w!==fica) };
  }).filter(Boolean);
  const mover=wishDupShelf.filter((w,i)=>$(`dup-shelf-${i}`)?.checked);
  const apagar=planos.reduce((n,p)=>n+p.vao.length,0);
  if(!apagar&&!mover.length){ closeModal(); return; }
  const partes=[apagar&&`apagar ${apagar} ${apagar===1?'desejo repetido':'desejos repetidos'}`, mover.length&&`passar ${mover.length} para «Já na estante»`].filter(Boolean).join(' e ');
  if(!await askConfirm(`Vou ${partes}. ${apagar?'O que os repetidos tinham de útil passa para o que fica. Apagar não é possível desfazer.':''}`.trim(),{ok:'Aplicar',danger:!!apagar})) return;
  const body=$('dup-body'); $('dup-go')?.remove();
  if(body) body.innerHTML='<p class="split-progress" id="dup-progress" role="status" aria-live="polite">A aplicar…</p>';
  const total=planos.length+mover.length; let feitos=0, falhas=0;
  const passo=()=>{ const p=$('dup-progress'); if(p) p.textContent=`A aplicar… ${feitos+falhas} de ${total}`; };
  for(const {fica,vao} of planos){
    try{
      const d=mergeWish(fica,vao); if(Object.keys(d).length) await DB.updateWish(fica.id,d);
      for(const w of vao) await DB.deleteWish(w.id);
      feitos++;
    }catch(_){ falhas++; }
    passo();
  }
  for(const w of mover){ try{ await DB.updateWish(w.id,{status:'adicionado'}); feitos++; }catch(_){ falhas++; } passo(); }
  unsavedChanges=true; afterSave(); closeModal(); renderWishlist();
  showToast(falhas?`${feitos} feitos, ${falhas} falharam`:[apagar&&`${apagar} ${apagar===1?'repetido apagado':'repetidos apagados'}`, mover.length&&`${mover.length} ${mover.length===1?'passou':'passaram'} para «Já na estante»`].filter(Boolean).join(' · '));
}

registar({
  openWishSplit: () => openWishSplit(),
  startWishSplit: () => startWishSplit(),
  stopWishSplit: () => { wishSplitStop = true; },
  applyWishSplit: () => applyWishSplit(),
  openWishDups: () => openWishDups(),
  applyWishDups: () => applyWishDups(),
});
// Também chamadas de fora (testes e consola).
Object.assign(window, { openWishSplit, openWishDups, findWishDups, mergeWish });
