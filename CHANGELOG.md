# Changelog — MyShelf

Todas as alterações relevantes deste projecto estão documentadas aqui.  
Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/).

---

## [Não lançado]

### Correção: a app lê todos os registos, não só os primeiros 500
- O PocketBase devolve no máximo 500 registos por pedido, e a app só lia a primeira página. A partir do 501.º livro, desejo ou empréstimo, os mais antigos deixavam de aparecer, sem aviso (continuavam guardados no servidor).
- Agora a app pede página a página até ao fim, com uma ordem estável. Se uma página falhar, usa a cópia guardada em vez de mostrar uma lista incompleta.

### Segurança: servidores atualizados e cabeçalhos em todos os ficheiros
- **PocketBase 0.22.21 → 0.22.57**, na mesma linha: traz várias correções de segurança, incluindo uma falha na associação de contas (CVE-2026-44166). Não há migrações novas.
- **Nginx 1.27 → 1.30** e **Alpine 3.20 → 3.25**: as versões anteriores já não recebiam correções.
- **Corrigido:** o `app.js`, as imagens e as letras saíam sem parte dos cabeçalhos de segurança (HSTS, CSP, X-Frame-Options). Estão agora num só ficheiro, `nginx/cabecalhos.conf`, e o `validate.js` avisa se um bloco novo os perder.
- Antes de atualizar uma instalação, faz uma cópia de segurança: `/_/` → Settings → Backups.

### Guardar sem rede em toda a app + cópia no browser separada por conta
- Sem ligação, tudo o que mudas (livros, coleções, Wishlist, empréstimos) fica numa fila e é enviado quando a rede voltar. Antes, só os livros eram guardados assim.
- A cópia guardada no browser passa a ser separada por conta (`biblio_off_<id>_…`), para duas pessoas no mesmo computador não verem a estante uma da outra. Ao sair, a cópia é apagada; se houver alterações por enviar, a app pergunta primeiro.
- Um erro do servidor (ex.: 403) já não é confundido com falta de rede: aparece «Não foi guardado…».

### Wishlist: selecionar vários desejos de uma vez
- Botão «Selecionar» na Wishlist: escolhes vários desejos (Shift+clique escolhe um intervalo) e avanças, recuas, mudas a prioridade ou apagas todos de uma vez. Passar para «adicionado» cria os livros na estante, com confirmação.

### Wishlist: separar título e autor
- Ferramenta para desejos colados sem «—», em que o autor ficou colado ao título. Procura cada desejo no Google Books e na Open Library e propõe a separação; nada muda sem reveres e aceitares. Pode ser interrompida a meio.

### Script das páginas: só a edição exata e só depois de revisto
- `scripts/backfill-pages.mjs` passa a ler o nº de páginas da edição exata (`/isbn/<ISBN>.json`), em vez da mediana de todas as edições da obra.
- Primeiro faz um ensaio e escreve um relatório CSV (gravar / rever / manual). Só depois, com `--aplicar=<relatório>`, grava as linhas «gravar», confirmando que o livro continua sem páginas. Os relatórios ficam fora do Git (`.gitignore`).

### Limpeza e validação automática
- Apagado `frontend/styles.css`, que não era usado (o CSS está no `index.html`).
- `scripts/validate.js` reescrito: sintaxe de todo o JavaScript, regras da CSP no `index.html`, ficheiros pedidos que existem, passo da versão no Dockerfile do nginx, ausência de chaves Google, casos do script das páginas e BOM dos scripts PowerShell. Corre em cada PR (`.github/workflows/validar.yml`).
- O service worker só guarda respostas certas e, sem rede, só devolve o `index.html` para navegações.

### Testar no Windows com um só comando
- Novo `self-hosted/scripts/local.ps1`: `iniciar`, `estado` (mostra também os containers parados), `registos`, `parar` e `apagar-dados`. Guia em `docs/testar-localmente.md`.

### Ecrã de entrada: «Entrar com Google» deixa de falhar em silêncio
- Se o login Google não estiver configurado no PocketBase, ou falhar, a mensagem aparece no ecrã de entrada (antes ficava por baixo do ecrã).

### Segurança — suspender uma conta passa a terminar a sessão
- A suspensão só travava o login com Google: uma sessão já aberta continuava a funcionar, e com a renovação automática nunca expirava.
- Novo hook `onRecordBeforeAuthRefreshRequest` em `pb_hooks/convites.pb.js`, com a mesma regra do login. Quem administra passa sempre; os outros precisam de convite não suspenso; o email é comparado sem distinguir maiúsculas. Numa instalação nova, sem admin, não bloqueia.
- A app mostra a mensagem do servidor no ecrã de entrada (ex.: «Esta conta está suspensa. Fala com quem gere esta estante.»).
- Testado num PocketBase 0.22.21 local: instalação nova → 200; admin → 200; convidada ativa → 200; suspensa → 403 (200 antes de suspender); sem convite → 403.

### Abre mais depressa e sem estante de exemplo em produção
- Letras (DM Sans e Instrument Serif) servidas pelo próprio servidor a partir de `/fonts/` (woff2, SIL OFL 1.1). Deixa de haver pedidos ao Google Fonts, e a CSP fica `style-src 'self' 'unsafe-inline'` e `font-src 'self'`.
- O modo de demonstração só funciona em `localhost` ou ficheiro local. Em produção, sem servidor, o ecrã de entrada diz «Não consegui ligar ao servidor…» e mostra o botão «Tentar outra vez».

### A sessão renova-se sozinha
- Ao abrir a app, a sessão é confirmada e renovada (`auth-refresh`); com a app aberta, renova de 6 em 6 horas e ao voltar ao separador. Se já não for válida, o ecrã de entrada diz «A tua sessão terminou. Entra outra vez para continuar.» (antes a estante aparecia vazia, sem aviso). Sem rede, a sessão mantém-se.

### Correção — o browser podia continuar com a versão antiga da app
- Atrás de uma CDN que reescreva o `Cache-Control` (o Cloudflare, por defeito, põe 4 h), o browser e o service worker continuavam a usar o `app.js` antigo depois de um deploy. Os atalhos protegidos davam 401 e as novidades não apareciam.
- A imagem do nginx passa a pôr uma impressão digital no endereço do script (`/app.js?v=…`). O service worker revalida sempre (`cache: 'no-cache'`) e passa a `biblio-shell-v3`.

### Confirmações com o aspeto da app
- As perguntas «Tens a certeza?» passam a aparecer numa caixa da própria app (`<dialog>` nativo), com as cores do ambiente e botões com nome claro («Apagar», «Suspender»…), em vez da janela do navegador. Nas ações que apagam, o foco começa em «Cancelar»; Esc ou clicar fora cancela.

### Capas na Wishlist e Resumo mais compacto no computador
- Os desejos mostram a capa do livro; as que faltam são procuradas em segundo plano (Google Books → Open Library), só aceitando resultados com o mesmo título ou autor. «Editar desejo» ganhou «Procurar capa».
- «Colar uma lista»: o hífen só separa título e autor com espaços dos dois lados.
- Comparar preços: atalhos «Wook», «Bertrand» e «Amazon» em cada desejo.
- nginx: `img-src` passa a `'self' data: https:` — as capas da Open Library (que redirecionam para `archive.org`) estavam bloqueadas, e assim também funcionam capas coladas de lojas.
- Resumo a partir de 1200 px: estatísticas em duas colunas e «Fora de casa» ao lado.

### Novo — editar desejos, prolongar empréstimos e aviso de atrasos
- **Editar um desejo:** botão «Editar» em cada papel da Wishlist, com a ficha já preenchida (título, autor, ISBN, prioridade, link, notas).
- **Prolongar um empréstimo:** botão «Prolongar» nos cartões de «Fora de casa» para escolher nova data de devolução (sugestão: +14 dias).
- **Aviso de atraso:** o Resumo mostra no topo os livros com a data passada (título, pessoa, dias de atraso) e o botão «Resumo» do menu mostra o número.
- Sem migrações: usa os campos que já existiam.

### Segurança — atalhos externos só com sessão
- `/api/google-books`, `/api/porbase` e `/api/goodreads` só respondem a quem tem sessão (o Nginx confirma com o PocketBase via `pb_hooks/sessao.pb.js`); sem sessão → 401. Limite de 120 pedidos/min por IP (folga de 60). Ninguém de fora gasta a quota da tua chave do Google Books.

### Computador com zoom + títulos da PORBASE
- Menu no topo a partir de 900 px (cabeçalho compacto entre 900 e 1199 px), para portáteis com zoom de 125–150% no Windows.
- Conta sem nome no Google: mostra a parte antes do `@`.
- Títulos da PORBASE sem as marcas «?» («?A ?menina do mar» → «A menina do mar»), nos livros novos (lookup) e nos já gravados (migração `1700000100`).

### Computador — layout próprio a partir de 1200 px
- Menu no topo (a barra de baixo fica só para telemóvel e tablet), cabeçalho do Catálogo numa linha e conteúdo até 1440 px de largura.

### Segurança — link público seguro
- **[ALTO] Quem tinha o link `/c/<token>` podia pedir ao servidor as notas, o preço, os empréstimos e as sessões de leitura** (o browser escolhia os campos com `fields=`). Agora `GET /api/partilha/:token` (`pb_hooks/partilha.pb.js`) devolve só título, autor, capa, coleção, estado e quantidade, e a migração `1700000090` tira o token das regras de `books` e `libraries`.
- **Corrigido: a página do link público nunca carregava** (caminhos relativos para `app.js`, `icon.svg` e `manifest.json` em `/c/<token>`).

### Privacidade — fora dos motores de busca
- `robots.txt` com `Disallow: /`, cabeçalho `X-Robots-Tag: noindex, nofollow` em todas as respostas (incluindo `/c/<token>`), `<meta name="robots">` e `<meta name="description">`. O MyShelf é uma biblioteca privada, por isso não deve aparecer no Google.

### Segurança — painel do PocketBase
- Novo `self-hosted/pocketbase/pb_hooks/painel.pb.js`: **5 passwords erradas do mesmo IP → 15 min de bloqueio** (429); travão geral de 30 falhas em 15 min; lista de IPs opcional com `PB_ADMIN_ALLOW` (fora dela, `/_/` e `/api/admins` respondem 404). A Administração da app não é afetada.

### Acessibilidade
- **0 violações do axe-core** (WCAG 2.1 AA) nos 4 ambientes, em todas as vistas, na Administração e na ficha do livro (antes: 37). Terracota dos ambientes claros mais escuro (4,7:1), verdes de texto e `--text4` mais claros na Biblioteca noturna, número da aba ativa legível no escuro.
- **A ficha do livro tem nome para leitores de ecrã** (o título do livro ou do formulário aberto).

### Self-hosted: redesign «estante + cortiça», convites e segurança
- **Estante:** o Catálogo passa a mostrar lombadas em prateleiras (altura dada pelas páginas), com ordenação por cor, altura ou autor. A vista em quadro de cortiça continua disponível.
- **Ambientes:** Outono acolhedor, Biblioteca noturna (escuro), Gabinete e Sótão de chuva, no menu da conta. Texto com 18px de base e 16px no mínimo.
- **Resumo:** calendário de capas (a partir das sessões de leitura), sequência de dias e desafio anual. Novos campos `books.finishedAt` e `users.readingGoal` (migração `1700000070`).
- **Convites e administração:** só entra com Google quem tiver convite (`pb_hooks/convites.pb.js` + migração `1700000080`). Área de Administração com serviços, pessoas e convites, e verificações.
  - **Instalação nova:** enquanto não houver admin, o primeiro login com Google entra e fica como admin. Faz esse login logo a seguir ao deploy.
  - **Atualização de uma instalação existente:** a migração dá convite a todas as contas que já existem e torna admin a conta mais antiga. Ninguém fica de fora.
- **Coleções e Wishlist:** mini-prateleira por coleção, «Ver na estante», apagar com confirmação; Wishlist com «Já na estante» e «Colar uma lista».
- **Telemóvel:** nenhuma vista desliza para o lado (medido em 320, 375 e 768 px); abas passam à linha seguinte; cartões de empréstimo adaptados.
- **Teste local:** `self-hosted/docker-compose.local.yml` e guia em `docs/testar-localmente.md`.
- `scripts/backfill-pages.mjs`: preenche o nº de páginas em falta a partir da Open Library (ensaio por omissão).

### Segurança
- **[CRÍTICO] A chave do Google Books estava escrita no `frontend/app.js` público** (pesquisa por ISBN e por título). Os pedidos passam agora pelo proxy `/api/google-books`, que injeta a chave no servidor. **Quem usou uma versão anterior deve revogar essa chave e criar uma nova.**
- JS e CSS com `Cache-Control: no-cache` (com ETag), para um deploy nunca juntar HTML novo com JavaScript antigo. `server_tokens off`.
- Removidos os cabeçalhos CORS (a app e a API estão no mesmo domínio; já não há nenhum domínio para editar no Nginx) e o `X-XSS-Protection` obsoleto.
- README: a restrição «HTTP referrers» da chave do Google Books não funciona num proxy de servidor; passa a recomendar restrição por IP. Recomendação de proteger `/_/` e `/api/admins` com o Cloudflare Access.

### Corrigido
- A pasta `selhosted/` passa a `self-hosted/`, como o README e o GitHub Actions esperavam (o build das imagens falhava e as ligações do README estavam partidas).
- README: `cp .env.example .env` corrigido para `cp env.example .env` (o nome real do ficheiro).

### Adicionado (2ª ronda de sugestões)
- **Ações em lote**: botão "Selecionar" na estante liga um modo de seleção múltipla (checkboxes nas capas) com barra de ações — mudar estado, mudar coleção ou apagar vários livros de uma vez
- **Link público da coleção**: cada utilizador pode gerar (e revogar) um link `/c/<token>` que mostra a sua estante a quem o receber — só título, autor, capa, coleção e estado (nunca notas nem preço, restringidos já na resposta da API via `?fields=`). Nova migração `1700000060_add_shares.js` (coleção `shares`, privada, usada como "join" nas regras de `books`/`libraries` para autorizar o acesso público via token). **Por verificar após deploy**: confirmar no admin `/_/` que o link funciona e devolve só os campos esperados
- **Modo offline real** (âmbito: livros): a app volta a abrir sem rede (service worker cacheia a app shell) e a estante mostra os últimos livros conhecidos (cache de leitura). Adicionar/editar/apagar livros sem rede fica numa fila local (marcados com ⏳ na capa) e sincroniza sozinho quando a rede volta. Coleções/wishlist/empréstimos continuam só com cache de leitura offline

### Adicionado (sugestões novas)
- **Scanner por câmara do telemóvel**: além do leitor USB/Bluetooth, agora há um botão "📷 Ler com a câmara" no formulário de adicionar por ISBN, usando a API nativa `BarcodeDetector` (sem lib externa — fica oculto em browsers sem suporte, ex. Safari/iOS). Precisou de abrir `camera=(self)` no header `Permissions-Policy`, que estava a bloquear qualquer acesso à câmara
- **Deteção de duplicados por ISBN**: adicionar um livro cujo ISBN já está no catálogo já não cria um segundo registo — soma 1 ao campo `quantity` do existente (útil para registar 2ª/3ª cópia do mesmo livro)
- **PWA instalável**: `manifest.json` + `icon.svg` + service worker mínimo (sem estratégia de cache, só para cumprir o critério de instalabilidade — a app já tem a sua própria lógica online/offline via PocketBase + `localStorage`)

### Corrigido
- **[CRÍTICO]** Livros e itens da wishlist não ficavam guardados no PocketBase: a migração `add_quantity` tornou `quantity` obrigatório em `books`, mas nenhum fluxo de adicionar enviava esse campo; o `create` falhava e caía, em silêncio, para o fallback local (`localStorage`) — a UI continuava a mostrar "✓ adicionado". `DB.addBook` passa agora a enviar `quantity:1` por omissão, e um novo `saveToast()` avisa quando a gravação cai para local em vez de mentir

### Adicionado
- `pb_migrations/1700000030_backfill_owner.js`: backfill do campo `owner` nos registos antigos, necessário para não ficarem invisíveis depois do `tighten_api_rules`

### Concluído (estava em "Em desenvolvimento")
- Handlers `onclick`/`onerror`/`onsubmit`/`oninput`/`onkeydown` inline migrados para `addEventListener()` (`data-action`/`data-onsubmit`/`data-oninput`/`data-enter`); todo o JS foi extraído para `frontend/app.js` externo — `'unsafe-inline'` removido do `script-src` da CSP
- Botão de logout no cabeçalho da aplicação (`#top-reader`, visível após login)
- Isolamento de dados por utilizador (`owner = @request.auth.id` em `books`/`libraries`/`wishlist`/`loans`) — falta apenas criar/autorizar a conta do segundo utilizador, fora do código

### Em desenvolvimento
- Migração do Cloudflare Tunnel para container Docker directamente neste stack (opcional, ver `docker-compose.yml` — profile `tunnel`)

---

## [1.2.1] — 2026-07-02

### Corrigido
- **[CRÍTICO]** Login Google fechava o separador do browser — o `redirect_uri` apontava para `/api/oauth2-redirect` (endpoint PocketBase que serve HTML com `window.close()`, desenhado para popup); agora redireciona para `/` (a raiz da SPA), onde o `handleOAuthCallback()` processa o `?code=` devolvido pelo Google
- **[CRÍTICO]** `handleOAuthCallback()` usava o endpoint errado (`/api/oauth2-redirect`) para trocar o código OAuth pelo token; corrigido para `/api/collections/users/auth-with-oauth2` (endpoint real do PocketBase 0.22)
- **[ALTO]** `startGoogleLogin()` concatenava o `redirect_uri` ao `authUrl` sem verificar se o PocketBase já o incluía, resultando em duplicação do parâmetro; agora usa `.replace()` para substituir o valor existente

---

## [1.2.0] — 2026-06-25

### Segurança
- **[CRÍTICO]** Removida a Google Books API Key do frontend (`index.html`) — estava exposta em dois pontos do código JavaScript e no histórico Git; chave antiga deve ser revogada e substituída
- **[CRÍTICO]** Google Books Key movida para variável de ambiente `GOOGLE_BOOKS_KEY`, injectada no Nginx em tempo de execução via `envsubst` — nunca chega ao browser
- **[CRÍTICO]** Substituídas as duas chamadas directas a `googleapis.com/books/v1/volumes?key=...` pelo proxy interno `/api/google-books` (Nginx faz a chamada ao servidor Google com a chave segura)
- **[CRÍTICO]** CORS corrigido: `Access-Control-Allow-Origin: *` substituído por `https://myshelf.teudominio.com` — elimina risco de exfiltração de dados por sites externos
- **[ALTO]** Adicionado suporte a preflight CORS (`OPTIONS`) no Nginx — necessário para que o browser aceite os pedidos `POST`/`PATCH` autenticados
- **[MÉDIO]** `X-Frame-Options` alterado de `SAMEORIGIN` para `DENY` — a aplicação não usa iframes próprios
- **[MÉDIO]** Adicionado header `X-XSS-Protection: 1; mode=block`

### Adicionado
- `nginx.conf`: proxy `/api/google-books` que injeta a chave Google Books server-side e bloqueia pedidos de origens externas
- `docker-compose.yml`: directiva `env_file: .env` no serviço Nginx para leitura automática da `GOOGLE_BOOKS_KEY` sem necessidade de exportação manual no shell
- Headers de segurança completos no Nginx: `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `X-XSS-Protection`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Permissions-Policy`
- `README.md`: secção de Segurança com documentação de todas as medidas implementadas
- `README.md`: secção de Verificação pós-instalação com comandos `curl` de validação
- `README.md`: instruções correctas para a Google Books API Key (criação, restrição, rotação)

### Corrigido
- URI de redirecionamento OAuth no `README.md`: era `/api/oauth2-redirect` (incorrecto), passa a ser `/api/collections/users/auth-with-oauth2`
- `README.md`: Cloudflare Tunnel corrigido de "recomendado" para "obrigatório" (necessário para HTTPS e autenticação Google)
- `README.md`: diagrama de arquitectura actualizado para reflectir o fluxo real (Tunnel → Nginx → PocketBase/BiblioReads) e a ausência de portas expostas ao exterior

---

## [1.1.0] — 2026

### Adicionado
- Autenticação OAuth com Google via PocketBase (fluxo redirect full-page com PKCE)
- Suporte a domínio personalizado via Cloudflare Tunnel (`myshelf.teudominio.com`)
- Fluxo OAuth alterado de popup para redirect full-page — Cloudflare retira o header `Cross-Origin-Opener-Policy`, impossibilitando o fecho automático da janela popup
- `nginx.conf`: proxy `/api/porbase` para a BN Portugal (sem CORS na origem; formato query string `?id=` obrigatório — o formato de caminho foi descontinuado pela BNP)
- `nginx.conf`: proxy `/api/goodreads` para o BiblioReads
- Campo `owner` injectado em todos os registos criados via PocketBase (`withOwner()`) — base para isolamento de dados por utilizador
- Migrations PocketBase: backfill do campo `owner` nos registos existentes e restrição das API Rules nas quatro coleções (`books`, `libraries`, `wishlist`, `loans`)
- `nginx.conf`: header `Content-Security-Policy` construído a partir das origens reais da aplicação
- `nginx.conf`: header `Cross-Origin-Opener-Policy: same-origin`
- `.gitattributes`: forçar LF em ficheiros `.sh` e `.template` para evitar quebras de linha CRLF no container Docker (Windows)
- Imagens Docker publicadas como públicas no GitHub Container Registry — qualquer pessoa com quem partilhes o repositório pode fazer pull sem credenciais

### Corrigido
- URI de redirecionamento OAuth: dois URIs incorrectos identificados e removidos do Google Cloud Console (incluindo um com dupla barra)

---

## [1.0.0] — 2025

### Adicionado
- Stack Docker completa com três serviços orquestrados:
  - **PocketBase** (`myshelf_pb`) — base de dados e API REST/autenticação
  - **Nginx** (`myshelf_nginx`) — reverse proxy e serving do frontend
  - **BiblioReads** (`myshelf_biblioreads`) — integração com Goodreads/OpenLibrary
- Rede Docker isolada (`myshelf_net`) com sub-rede `172.40.0.0/24`
- IPs fixos para cada serviço na rede interna
- Volume persistente `myshelf_pb_data` para os dados do PocketBase
- Health checks em todos os serviços
- Imagens publicadas no GitHub Container Registry (`ghcr.io/marialaranjo/`)
- Ficheiro `.gitignore` com exclusão de segredos, dados e overrides locais
- `docker-compose.yml` versionado e pronto para deploy

---

> **Nota:** Este projecto segue versionamento semântico (MAJOR.MINOR.PATCH).
