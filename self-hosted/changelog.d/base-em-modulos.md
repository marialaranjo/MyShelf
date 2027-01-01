### Código em módulos e testes automáticos
- O `app.js` foi dividido: cada ecrã está em `frontend/views/` e as funções comuns em `frontend/lib/`, sem frameworks nem passo de compilação. A imagem do Nginx põe uma versão no endereço de cada ficheiro, para o browser nunca misturar versões.
- Cada PR passa a abrir a app em três aparelhos (computador, Android e iPhone) e a verificar o funcionamento, a acessibilidade e a segurança (`tests/`).
- O texto que escreves ou importas nunca é lido como código, e os endereços `javascript:` são recusados.
