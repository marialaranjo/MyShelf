// Capas sem ligação. As capas vêm de outros sites (Open Library, Google Books…); o service
// worker (sw.js) guarda cada uma na primeira vez que passa por ele. Aqui pedem-se, uma a uma e
// sem pressa, as que ainda não apareceram no ecrã, e apagam-se as de livros que já não existem.
// Usa do app.js, quando corre: STATE e usePocketBase.
import { safeUrl } from '../lib/html.js';
import { registarFalha } from '../lib/avisos.js';

const CACHE = 'biblio-capas';   // o mesmo nome que no sw.js
const pedidas = new Set();      // nesta visita: uma capa que falhou não se pede outra vez
let espera = 0, aGuardar = false;

// O endereço tal como o service worker o vê (no site a sério, http passa a https).
function endereco(cover) {
  const v = safeUrl(cover);
  if (!/^https?:/i.test(v)) return '';
  try {
    const u = new URL(location.protocol === 'https:' ? v.replace(/^http:/i, 'https:') : v);
    u.hash = '';
    return u.origin === location.origin ? '' : u.href;
  } catch (e) { registarFalha('endereço de capa', e); return ''; }
}
const pedir = url => new Promise(res => {
  const img = new Image(), fim = ok => { clearTimeout(t); img.onload = img.onerror = null; res(ok); };
  const t = setTimeout(() => { img.src = ''; fim(true); }, 20_000);
  img.onload = () => fim(true); img.onerror = () => fim(false);
  img.src = url;
});

// Chamada depois de cada leitura ou gravação; espera uns segundos para não competir com o ecrã.
export function guardarCapas() { clearTimeout(espera); espera = setTimeout(guardar, 3000); }
async function guardar() {
  if (aGuardar || !usePocketBase || !STATE.books.length || !navigator.onLine || !window.caches || !navigator.serviceWorker?.controller) return;
  aGuardar = true;
  try {
    const cache = await caches.open(CACHE);
    const precisas = new Set([...STATE.books, ...STATE.wish].map(x => endereco(x.cover)).filter(Boolean));
    const tenho = new Set((await cache.keys()).map(r => r.url));
    for (const url of tenho) if (!precisas.has(url)) await cache.delete(url);
    if (navigator.connection?.saveData) return;   // «poupança de dados»: só as que aparecem no ecrã
    for (const url of precisas) {
      if (tenho.has(url) || pedidas.has(url)) continue;
      if (!navigator.onLine || !usePocketBase) break;
      pedidas.add(url);
      if (!await pedir(url)) await cache.delete(url);
    }
  } catch (e) { registarFalha('guardar capas', e); }
  finally { aGuardar = false; }
}
// A imagem não abriu: sai da cópia, para se tentar de novo na próxima visita.
export function esquecerCapa(src) {
  const url = window.caches && navigator.onLine && endereco(src);
  if (url) caches.open(CACHE).then(c => c.delete(url)).catch(e => registarFalha('esquecer capa', e));
}
export async function apagarCapas() {
  clearTimeout(espera);
  if (window.caches) await caches.delete(CACHE).catch(e => registarFalha('apagar capas', e));
}
Object.assign(window, { guardarCapas, esquecerCapa, apagarCapas });
