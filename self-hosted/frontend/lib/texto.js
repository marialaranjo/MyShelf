// Comparar títulos e nomes de autores: funções puras (sem DOM, sem rede, sem estado).
// Testadas diretamente pelo scripts/validate.js.

// Normaliza para comparar títulos: sem acentos, sem pontuação, minúsculas.
export function normTitle(t){ return String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim(); }
export function sameTitle(a,b){ const x=normTitle(a), y=normTitle(b); if(!x||!y) return false; const k=Math.min(14,x.length,y.length); return x.slice(0,k)===y.slice(0,k); }
export const compactName=s=>normTitle(s).replace(/\s+/g,'');
export function titleSimilar(a,b){
  const x=normTitle(a), y=normTitle(b); if(!x||!y) return false;
  if(x===y||x.startsWith(y+' ')||y.startsWith(x+' ')) return true;
  const wa=x.split(' ').filter(w=>w.length>=3), wb=new Set(y.split(' ').filter(w=>w.length>=3));
  if(!wa.length||!wb.size) return false;
  return wa.filter(w=>wb.has(w)).length/Math.min(wa.length,wb.size)>=0.6;
}
// Puro (sem rede): dado um desejo e resultados {title, authors[]}, devolve a proposta ou null.
export function proposeWishSplit(w,results,source){
  const T=String(w.title||'').trim(), A=String(w.author||'').trim();
  const toks=(T+' '+A).trim().split(/\s+/).filter(Boolean);
  for(const r of results){
    for(const N of (r.authors||[])){
      const cN=compactName(N); if(cN.length<4) continue;
      for(let k=1;k<=Math.min(6,toks.length-1);k++){
        if(compactName(toks.slice(-k).join(' '))!==cN) continue;
        const titleToks=toks.slice(0,-k), titlePart=titleToks.join(' ');
        if(!titleSimilar(titlePart,r.title)) continue;
        let title=titlePart, extra='';
        const nt=normTitle(titlePart), nr=normTitle(r.title);
        if(nt!==nr&&nt.startsWith(nr+' ')){
          // há palavras a mais depois do título encontrado (ex.: título original no campo do autor)
          for(let j=1;j<titleToks.length;j++){
            if(normTitle(titleToks.slice(0,j).join(' '))===nr){ title=titleToks.slice(0,j).join(' '); extra=titleToks.slice(j).join(' '); break; }
          }
        }
        const author=toks.slice(-k).join(' ');
        if(title===T&&author===A&&!extra) return null;            // já está certo
        return { id:w.id, before:{title:T,author:A}, after:{title,author,extra}, source, match:`${r.title} — ${N}` };
      }
    }
  }
  return null;
}
