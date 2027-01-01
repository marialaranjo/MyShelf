### Sessões de leitura: um registo por sessão, e «Li hoje» com página
- «Li hoje» pergunta em que página ficaste. É opcional: com um só livro em «A ler», o dia fica marcado ao primeiro toque, e podes responder «Agora não».
- A página que disseres atualiza o progresso do livro. Se for a última, o livro fica como lido.
- Cada sessão de leitura fica guardada à parte. Antes, ler o mesmo livro em dois aparelhos podia apagar uma das sessões.
- O histórico que já tinhas é copiado e continua no calendário.
- Se o servidor recusar uma sessão do cronómetro, ela continua aberta para tentares outra vez, em vez de se perder.
- A cópia de segurança em ficheiro (JSON) inclui as sessões de leitura.
- Atualizar: tem uma migração (`1700000120_reading_sessions.js`), por isso faz primeiro uma cópia de segurança. Só cria uma coleção nova e copia para lá o histórico: não altera nem apaga nada nos livros.
- O aviso «Sem ligação» já não desaparece quando a rede cai enquanto a app está a abrir.
