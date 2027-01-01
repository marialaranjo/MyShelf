// Funções puras sobre dados de livros: sem DOM, sem rede, sem estado.
// Testadas diretamente pelo scripts/validate.js.

// «349, [3] p.» → 349 · «XII, 258 p.» → 258 · «[36] p.» → 36 · «p. 183-207» / «2 v.» → null
export function pagesFromExtent(a){
  a=String(a||'').trim();
  if(!a||/^p\b/i.test(a)) return null;
  const ms=[...a.matchAll(/\bp\b\.?/gi)]; if(!ms.length) return null;
  const antes=a.slice(0,ms[ms.length-1].index);
  const nums=t=>(t.match(/\d+/g)||[]).map(Number).filter(n=>n>0&&n<=5000);
  const fora=nums(antes.replace(/\[[^\]]*\]/g,' '));
  const dentro=nums((antes.match(/\[[^\]]*\]/g)||[]).join(' '));
  const lista=fora.length?fora:dentro;
  return lista.length?Math.max(...lista):null;
}

// CSV (Goodreads/Calibre): aspas, vírgulas e quebras de linha dentro de campos. Devolve um objeto por linha.
export function parseCsv(txt){
  const rows=[]; let row=[], f='', q=false;
  txt=String(txt||'').replace(/^\uFEFF/,'');
  for(let i=0;i<txt.length;i++){
    const c=txt[i];
    if(q){ if(c==='"'){ if(txt[i+1]==='"'){ f+='"'; i++; } else q=false; } else f+=c; }
    else if(c==='"') q=true;
    else if(c===','){ row.push(f); f=''; }
    else if(c==='\n'||c==='\r'){ if(c==='\r'&&txt[i+1]==='\n') i++; row.push(f); rows.push(row); row=[]; f=''; }
    else f+=c;
  }
  if(f||row.length){ row.push(f); rows.push(row); }
  const head=(rows.shift()||[]).map(h=>h.trim());
  return rows.filter(r=>r.some(x=>x.trim())).map(r=>Object.fromEntries(head.map((h,i)=>[h,(r[i]||'').trim()])));
}

// ISBN-13 a partir de qualquer forma («972-21-1134-9», «="9780141036144"», ISBN-10). '' se não for ISBN.
export function isbnNorm(raw){
  const x=String(raw||'').replace(/[^0-9Xx]/g,'').toUpperCase();
  if(x.length===13) return x;
  if(x.length!==10) return '';
  const b='978'+x.slice(0,9); let sum=0;
  for(let i=0;i<12;i++) sum+=Number(b[i])*(i%2?3:1);
  return b+((10-sum%10)%10);
}
