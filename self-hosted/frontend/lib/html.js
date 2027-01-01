// Modelos seguros: tudo o que entra em HTML passa por aqui.
// html`…${x}…` escapa tudo o que insere, também dentro de atributos; raw(s) marca HTML já seguro.
// Ecrãs novos e alterados usam html`…`.
export function escHtml(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
export function escAttr(s){ return escHtml(s).replace(/"/g,'&quot;'); }
// safeUrl: só http(s), data:image, blob: ou do próprio site entram num href/src («javascript:…» fica vazio).
export function safeUrl(u){ const v=String(u==null?'':u).trim(); return /^(https?:\/\/|data:image\/|blob:|\/(?!\/))/i.test(v.replace(/[\u0000-\u0020]/g,''))?v:''; }
export class SafeHtml{ constructor(s){ this.s=s; } toString(){ return this.s; } }
export function raw(s){ return new SafeHtml(String(s==null?'':s)); }
export function htmlVal(v){ return v==null||v===false?'':v instanceof SafeHtml?v.s:Array.isArray(v)?v.map(htmlVal).join(''):escAttr(v).replace(/'/g,'&#39;'); }
export function html(strings,...vals){ return new SafeHtml(strings.reduce((out,str,i)=>out+htmlVal(vals[i-1])+str)); }
