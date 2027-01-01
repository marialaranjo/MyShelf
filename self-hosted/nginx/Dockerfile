# Nginx — serve o frontend de "MyShelf"
# Frontend baked-in: rebuild necessário após editar index.html / app.js / lib/

# Passo 1: versão em cada ficheiro JavaScript (impressão digital do conteúdo).
# Cada deploy com um .js novo muda o endereço desse ficheiro («/lib/html.js?v=…»),
# e também o de quem o importa, por isso nenhum cache — browser, CDN (ex.: Cloudflare,
# que pode reescrever o Cache-Control) ou service worker — pode juntar ficheiros de
# versões diferentes. Põe também as versões na lista do service worker. A build
# falha se faltar um ficheiro ou um módulo ficar sem versão (ver scripts/versoes.mjs).
FROM node:22-alpine AS versoes
WORKDIR /w
COPY scripts/versoes.mjs scripts/versoes.mjs
COPY frontend/ frontend/
RUN node scripts/versoes.mjs frontend

# Passo 2: o Nginx, com o frontend já versionado.
# 1.30 é o ramo estável do Nginx com correções de segurança (o 1.27 acabou em junho de 2025).
FROM nginx:1.30-alpine

# Remover configuração default
RUN rm /etc/nginx/conf.d/default.conf /etc/nginx/nginx.conf

# Template da configuração. A chave da Google Books NÃO é cozida na imagem —
# é injetada em runtime pelo entrypoint, a partir de ${GOOGLE_BOOKS_KEY}.
COPY nginx/nginx.conf.template /etc/nginx/nginx.conf.template
# Cabeçalhos de segurança, incluídos pelo nginx.conf em cada location que os precisa de repetir
COPY nginx/cabecalhos.conf /etc/nginx/cabecalhos.conf

# Entrypoint: faz envsubst da chave e arranca o Nginx
COPY nginx/docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# Frontend estático, já com as versões (passo 1)
COPY --from=versoes /w/frontend/ /usr/share/nginx/html/
RUN grep -q 'src="/app.js?v=' /usr/share/nginx/html/index.html

EXPOSE 80

# Healthcheck para o docker-compose
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://localhost/healthz || exit 1

ENTRYPOINT ["/docker-entrypoint.sh"]
