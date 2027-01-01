# Testes de ponta a ponta

Abrem a app num browser a sério e fazem o que uma pessoa faria. Correm sozinhos no GitHub em cada PR (workflow **Testes**), e também se podem correr no computador.

## O que é testado

**Modo de demonstração** (`e2e/demonstracao.spec.mjs`, sem servidor):
- todas as secções abrem sem erros e sem deslizar para o lado;
- Estante, Lista e Quadro, e ordenar por título;
- adicionar um livro pelo ISBN (com as páginas da edição exata);
- editar na ficha do livro (a lista atualiza ao fechar) e apagar;
- apagar vários desejos de uma vez;
- procurar duplicados na Wishlist (junta os repetidos sem perder o link nem as notas, e assinala os que já estão na estante);
- importar do Goodreads, e não duplicar ao importar outra vez;
- «Completar páginas» a partir da PORBASE;
- «Li hoje» só conta uma vez por dia.

**Com servidor** (`e2e/servidor.spec.mjs`, PocketBase descartável):
- com 1200 desejos, aparecem todos e nenhum repetido (o limite de 500 por pedido);
- sem rede, uma alteração fica na fila e chega ao servidor quando a rede volta;
- o ISBN de um desejo fica guardado no servidor, ao adicionar e ao editar.
- **conflitos:** o mesmo campo mudado sem rede aqui e no servidor gera uma pergunta (e fica a versão escolhida); campos diferentes juntam-se sem pergunta;
- **erros:** uma recusa do servidor (400) não vai para a fila; o servidor em baixo (503) vai, e é enviado depois.
- **gravar sem recarregar:** editar um livro na ficha e avançar um desejo fazem um só pedido ao servidor (antes eram a gravação mais a leitura de tudo).

**Acessibilidade** (`e2e/acessibilidade.spec.mjs`):
- o axe (WCAG 2.1 AA) passa por todos os ecrãs e janelas da lista em `e2e/estados.mjs`, nos quatro ambientes, e não pode encontrar nenhuma falha;
- com uma janela aberta, o resto da página fica inerte e o teclado não sai da janela.

**Segurança** (`e2e/seguranca.spec.mjs`):
- com texto malicioso em todos os campos de livros, bibliotecas, desejos e empréstimos (e links `javascript:` nas capas e nos links), nenhum ecrã da lista em `e2e/estados.mjs` cria HTML a partir desse texto;
- um CSV do Goodreads com um título malicioso importa-se e o título aparece como texto.

**iPhone e telemóveis** (`e2e/iphone.spec.mjs`):
- numa ficha longa, «Editar» e «Guardar alterações» estão à vista sem deslizar;
- num ecrã de toque, tocar num desejo não o deixa realçado.

**Teclado na estante** (`e2e/estante-teclado.spec.mjs`, só no computador):
- a estante é uma só paragem de Tab; ← → passam de livro em livro, ↑ ↓ de prateleira em prateleira, Início/Fim vão ao princípio e ao fim da prateleira, Ctrl+Início/Fim ao primeiro e ao último livro, e Enter abre o livro.

**Câmara** (`e2e/camara.spec.mjs`, pelo caminho do iPhone, sem `BarcodeDetector`):
- o leitor alojado na app lê um código EAN-13 desenhado, também um pouco torto, e não falha numa imagem sem código;
- «Ler com a câmara» abre, lê o código que a «câmara» mostra (um canvas a fazer de vídeo) e fecha sozinho.

Ecrã novo na app? Acrescenta-o a `e2e/estados.mjs` e passa a ser verificado. Passa também a ser verificado pela acessibilidade e pela segurança.

Cada teste corre em três aparelhos: computador e telemóvel Android (Chromium) e iPhone (WebKit, o motor do Safari). Nenhum teste fala com a internet: a Open Library, a PORBASE e o Google são simulados.

## Correr no computador

Precisa de Node 20+, Python 3 e `curl`.

```bash
cd tests
npm ci
npx playwright install chromium webkit
npm test                  # tudo
npm run test:chromium     # só o computador, mais rápido
npm run relatorio         # abre o relatório da última corrida
```

Na primeira corrida, `servidor/arrancar.mjs` descarrega o PocketBase da mesma versão do `pocketbase/Dockerfile` para `tests/.cache/`. Os dados de teste são apagados e criados de novo em cada corrida; não tocam no PocketBase de produção nem no local.

- **`CHROME_PATH`** (opcional): usa um Chrome já instalado em vez do Chromium do Playwright, por exemplo `CHROME_PATH=/usr/bin/google-chrome npm test`.
- Fora do GitHub, o Playwright reaproveita servidores que já estejam a correr nas portas 4173 e 8095. Se um teste encontrar dados velhos, pára o PocketBase de teste que ficou aberto e volta a correr.

## Quando um teste falha no GitHub

O workflow guarda o relatório como artefacto **relatorio-playwright**: tem uma imagem do ecrã e o *trace* de cada teste que falhou (abre com `npx playwright show-trace`).
