// Ponte entre os módulos de lib/ e o app.js (ainda um script clássico).
// Corre antes do app.js (os dois são «defer», pela ordem do index.html) e põe as
// funções de lib/ no window, onde o app.js as procura. Quando cada ecrã passar a
// módulo (PR 11 do plano), passa a importá-las diretamente, e esta ponte encolhe.
import * as html from './html.js';
import * as livros from './livros.js';
import * as texto from './texto.js';
import { ACOES } from './acoes.js';
// Ecrãs que já são módulos (cada um regista as suas ações em lib/acoes.js).
import '../views/adicionar.js';
import '../views/admin.js';
import '../views/estante.js';
import '../views/importar.js';
import '../views/resumo.js';
import '../views/wishlist.js';
import '../views/wishlist-ferramentas.js';

Object.assign(window, html, livros, texto, { ACOES });
