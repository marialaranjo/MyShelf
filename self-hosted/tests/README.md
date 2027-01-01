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
- «Completar páginas» a partir da PORBASE.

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

**Estante e prateleira** (`e2e/localizacao.spec.mjs`):
- escrevem-se ao editar e ao adicionar à mão, e aparecem na ficha, na Lista e no CSV;
- a pesquisa e o filtro «Onde está» encontram os livros; a mesma estante em duas coleções não se mistura;
- «Mover para…» muda vários livros de uma vez, e os que o servidor recusa continuam selecionados;
- com servidor, ficam gravadas e não saem no link público.

**Sessões de leitura** (`e2e/sessoes-leitura.spec.mjs`):
- «Li hoje» marca o dia uma só vez por livro; a página é opcional, atualiza o progresso e, na última, dá o livro como lido;
- o histórico que só está dentro do livro continua no calendário;
- com servidor, o cronómetro grava um registo por sessão; se o servidor recusar, a sessão continua aberta; sem rede, fica por enviar;
- **migração:** numa base com histórico antigo, copia as sessões sem mexer nos livros, e corrê-la outra vez não as repete.

**Etiquetas** (`e2e/etiquetas.spec.mjs`):
- escrevem-se ao editar e ao adicionar à mão, ou com um toque nas já usadas, e aparecem na ficha, na Lista e no CSV;
- a pesquisa, o filtro «Etiqueta» e o toque numa etiqueta da ficha encontram os livros de todas as coleções;
- «Etiquetar…» junta e tira etiquetas em vários livros sem perder as outras, e os que o servidor recusa continuam selecionados;
- com servidor, ficam gravadas e não saem no link público;
- texto malicioso numa etiqueta aparece como texto.

**Estado «Desisti»** (`e2e/desisti.spec.mjs`):
- marca-se ao editar ou em vários livros de uma vez, tem filtro próprio, e a ficha diz em que página ficou;
- no Resumo conta à parte: só soma as páginas lidas e não entra no desafio anual;
- importar do Goodreads traz os «did not finish» e nunca desfaz um «Desisti» nem um «Lido»;
- sai no CSV e, com servidor, fica gravado e aparece no link público.

**Anular uma importação** (`e2e/anular-importacao.spec.mjs`):
- os livros e desejos novos saem, e os livros que já existiam voltam ao que eram, também depois de fechar e voltar a abrir a app;
- o que se mudou depois (também noutro aparelho, ou um livro que se emprestou) dá aviso e, por omissão, fica;
- vale para o Goodreads, o Calibre, a lista de ISBNs e a lista colada na Wishlist, e para uma importação feita sem rede;
- se alguma coisa falhar, a app avisa e pode-se tentar outra vez.

**Começar do zero** (`e2e/comecar-do-zero.spec.mjs`):
- apaga tudo o que é da conta no servidor e no aparelho, e nada do que é das outras pessoas;
- só avança depois de se escrever APAGAR, e descarrega antes um ficheiro com tudo;
- o que estava por enviar não volta, e pode-se manter as coleções;
- se a rede falhar a meio, a app diz que ficou a meio e deixa acabar; sem rede, não começa.

**Empréstimos por pessoa** (`e2e/emprestimos-pessoas.spec.mjs`):
- o separador «Pessoas» do Resumo junta tudo o que cada pessoa levou, e diz o que está por devolver e em atraso;
- ao emprestar, a app sugere os nomes já usados e escreve-os sempre da mesma maneira;
- devolver um livro emprestado antes de haver registos guarda quem o levou; se o servidor recusar, nada muda.

**Wishlist em lista** (`e2e/wishlist-lista.spec.mjs`):
- a vista escolhida fica lembrada, e os filtros por prioridade e autor contam bem e juntam-se;
- a seleção só apanha o que está à vista, e mudar um filtro limpa-a;
- «Comprei» deixa a lista onde está; editar e apagar fazem-se a partir da linha.

**Sem ligação** (`e2e/sem-ligacao.spec.mjs`):
- a faixa e o painel «Por enviar» mostram o que está à espera, uma linha por livro, e deixam descartar;
- o que o servidor recusa fica à vista no painel, e pode-se tentar outra vez;
- um livro criado sem rede, e emprestado antes de ser enviado, chega ao servidor uma só vez e com o empréstimo certo;
- com a sessão fora de prazo, nada se envia nem se apaga antes de entrar outra vez;
- com o service worker ligado (só no Chromium), a app abre sem rede, com os livros e as capas, também as que ainda não tinham aparecido no ecrã.

**Falhas** (`e2e/falhas.spec.mjs`):
- um empréstimo, uma devolução, um desejo ou a meta recusados pelo servidor dão aviso e não deixam nada a meio;
- se as fontes de livros não respondem, a app di-lo e volta a procurar mais tarde (não guarda «não existe»);
- se o leitor Bluetooth se desliga, o ecrã mostra-o e a porta fica livre.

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

O workflow guarda o relatório como artefacto **relatorio-playwright-** seguido do nome do aparelho: tem uma imagem do ecrã e o *trace* de cada teste que falhou (abre com `npx playwright show-trace`).
