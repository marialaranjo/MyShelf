// Service worker: cache da "app shell" para funcionar sem rede, mais o
// mínimo para PWA instalável. Estratégia: rede primeiro (para ires sempre à
// versão mais recente quando há rede, sem usar o cache HTTP do browser), cache
// como fallback quando offline.
// Nunca intercepta /api/* — PocketBase é sempre pedido à rede a sério; a
// app já sabe lidar com essas falhas (ver DB em app.js).
const CACHE_NAME = 'biblio-shell-v3';
// Na construção da imagem, scripts/versoes.mjs põe aqui a versão de cada ficheiro e
// muda o nome da cache, para uma instalação nova nunca misturar ficheiros de versões diferentes.
const SHELL_FILES = ['/', 'index.html', 'app.js', 'lib/ponte.js', 'lib/html.js', 'lib/livros.js', 'lib/texto.js', 'lib/acoes.js', 'lib/avisos.js', 'lib/local.js', 'lib/etiquetas.js', 'lib/estados.js', 'lib/importacoes.js', 'lib/copias.js', 'lib/emprestimos.js', 'lib/desejos.js', 'lib/fila.js', 'lib/sessoes.js', 'views/adicionar.js', 'views/anular-importacao.js', 'views/admin.js', 'views/capas.js', 'views/comecar-do-zero.js', 'views/estante.js', 'views/etiquetas.js', 'views/importar.js', 'views/localizacao.js', 'views/pessoas.js', 'views/resumo.js', 'views/sem-rede.js', 'views/sessao.js', 'views/wishlist.js', 'views/wishlist-ferramentas.js', 'views/wishlist-lista.js', 'manifest.json', 'icon.svg'];
// Capas dos livros, que vêm de outros sites. Ficam à parte da app shell: sobrevivem a uma
// versão nova. Quem apaga as que já não fazem falta é a página (views/capas.js).
const CAPAS_CACHE = 'biblio-capas';

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(SHELL_FILES)));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME && k !== CAPAS_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Uma capa não muda no mesmo endereço: se já está guardada, não vai à rede. Primeiro pede-se de
// maneira a saber se veio bem (CORS); os sites que não o permitem dão uma resposta opaca, que
// também se guarda (se afinal não abrir como imagem, a página manda-a esquecer).
const semCors = new Set();
async function capa(e) {
  const url = e.request.url, host = new URL(url).host;
  const cache = await caches.open(CAPAS_CACHE);
  const guardada = await cache.match(url, { ignoreVary: true });
  if (guardada) return guardada;
  let res = null;
  if (!semCors.has(host)) res = await fetch(url, { mode: 'cors', credentials: 'omit' }).catch(() => null);
  if (!res) { res = await fetch(url, { mode: 'no-cors', credentials: 'omit' }); semCors.add(host); }
  if (res.ok || res.type === 'opaque') e.waitUntil(cache.put(url, res.clone()).catch(err => console.warn('[capas] não guardada:', err)));
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) {             // externos: só as imagens (capas); o resto vai direto à rede
    if (req.destination === 'image' && /^https?:$/.test(url.protocol)) e.respondWith(capa(e));
    return;
  }
  if (url.pathname.startsWith('/api/')) return;     // PocketBase: sempre rede, nunca cache

  e.respondWith(
    // cache:'no-cache' → pergunta sempre ao servidor se há versão nova (ETag),
    // mesmo que o Cloudflare tenha dito ao browser para guardar o ficheiro 4 h.
    fetch(req, { cache: 'no-cache' })
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copy)); }  // não guarda 404/500
        return res;
      })
      // Sem rede: a cópia exata; senão a mesma página sem o «?v=…» (o app.js
      // muda de endereço a cada versão); a página inicial só para navegações —
      // nunca HTML no lugar de um script.
      .catch(() => caches.match(req)
        .then(c => c || caches.match(req, { ignoreSearch: true }))
        .then(c => c || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
