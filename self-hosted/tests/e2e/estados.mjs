// Os estados do ecrã que a verificação de acessibilidade percorre: cada secção,
// as vistas e separadores de cada uma, e as janelas que se abrem por cima.
// Cada estado deixa o ecrã pronto; `fechar` volta ao normal antes do seguinte.
import { irPara, abrirControlos } from './ajuda.mjs';

const fecharJanela = page => page.evaluate(() => { if (document.getElementById('book-modal')?.classList.contains('open')) closeModal(); });
const separador = (secao, acao, arg) => async page => { await irPara(page, secao); await page.locator(`[data-action="${acao}"][data-arg="${arg}"]`).first().click(); };
const janela = (secao, codigo) => async page => { await irPara(page, secao); await page.evaluate(codigo); await page.locator('#book-modal.open').waitFor({ timeout: 5000 }); };

export const ESTADOS = [
  { nome: 'Catálogo · Estante', abrir: p => irPara(p, 'catalogo') },
  { nome: 'Catálogo · Lista', abrir: async p => { await irPara(p, 'catalogo'); await p.evaluate(() => setCatalogView('lista')); }, fechar: p => p.evaluate(() => setCatalogView('estante')) },
  { nome: 'Catálogo · Quadro', abrir: async p => { await irPara(p, 'catalogo'); await p.evaluate(() => setCatalogView('quadro')); }, fechar: p => p.evaluate(() => setCatalogView('estante')) },
  { nome: 'Resumo', abrir: p => irPara(p, 'stats') },
  { nome: 'Resumo · Empréstimos devolvidos', abrir: async p => { await irPara(p, 'stats'); await p.evaluate(() => setLoanTab('devolvidos')); }, fechar: p => p.evaluate(() => { loanTab = 'ativos'; }) },
  { nome: 'Resumo · Pessoas', abrir: async p => { await irPara(p, 'stats'); await p.evaluate(() => setLoanTab('pessoas')); }, fechar: p => p.evaluate(() => setLoanTab('ativos')) },
  { nome: 'Histórico de uma pessoa', abrir: janela('stats', () => { setLoanTab('pessoas'); document.querySelector('.pes').click(); }), fechar: async p => { await fecharJanela(p); await p.evaluate(() => setLoanTab('ativos')); } },
  { nome: 'Resumo · «Li hoje», escolher o livro', abrir: async p => { await irPara(p, 'stats'); await p.evaluate(async () => { for (const b of STATE.books.slice(0, 2)) await DB.updateBook(b.id, { status: 'a-ler', pagesTotal: 300 }); renderResumo(); }); await p.locator('.lihoje-btn').click(); await p.locator('#lihoje-pag').fill('999'); await p.locator('#lihoje-pag').press('Enter'); await p.locator('#lihoje-erro:not(:empty)').waitFor(); }, fechar: p => p.locator('.lihoje-cancel').click() },
  { nome: 'Resumo · «Li hoje», dizer a página', abrir: async p => { await irPara(p, 'stats'); await p.evaluate(async () => { for (const b of STATE.books.filter(x => x._shelf === 'a-ler').slice(1)) await DB.updateBook(b.id, { status: 'nao-lido' }); renderResumo(); }); await p.locator('.lihoje-btn').click(); await p.locator('#lihoje-feito').waitFor(); }, fechar: p => p.locator('.lihoje-cancel').click() },
  { nome: 'Adicionar · ISBN', abrir: p => irPara(p, 'adicionar') },
  { nome: 'Adicionar · Pesquisa', abrir: separador('adicionar', 'setAddMode', 'titulo') },
  { nome: 'Adicionar · Manual', abrir: separador('adicionar', 'setAddMode', 'manual') },
  { nome: 'Coleções', abrir: p => irPara(p, 'colecoes') },
  { nome: 'Wishlist · Desejados', abrir: p => irPara(p, 'wishlist') },
  { nome: 'Wishlist · Comprados', abrir: async p => { await irPara(p, 'wishlist'); await p.evaluate(() => setWishTab('comprado')); } },
  { nome: 'Wishlist · Já na estante', abrir: async p => { await irPara(p, 'wishlist'); await p.evaluate(() => setWishTab('adicionado')); }, fechar: p => p.evaluate(() => setWishTab('desejado')) },
  { nome: 'Wishlist · Lista', abrir: async p => { await irPara(p, 'wishlist'); await p.evaluate(async () => { await DB.updateWish('wish2', { priority: 'baixa' }); setWishView('lista'); }); }, fechar: p => p.evaluate(() => setWishView('quadro')) },
  { nome: 'Wishlist · Lista filtrada', abrir: async p => { await irPara(p, 'wishlist'); await p.evaluate(() => setWishView('lista')); await p.locator('#wish-f-autor').selectOption({ index: 1 }); }, fechar: p => p.evaluate(() => { ACOES.clearWishFilters({}); setWishView('quadro'); }) },
  { nome: 'Wishlist · Lista, selecionar vários', abrir: async p => { await irPara(p, 'wishlist'); await p.evaluate(() => setWishView('lista')); await p.locator('.wish-bulk-toggle').click(); await p.locator('.wish-check').first().check(); }, fechar: p => p.evaluate(() => { ACOES.toggleWishBulk({}); setWishView('quadro'); }) },
  { nome: 'Administração', abrir: p => p.evaluate(() => openAdmin()) },
  { nome: 'Menu da conta', abrir: p => p.locator('#top-reader').click(), fechar: p => p.evaluate(() => closeAccountMenu()) },
  { nome: 'Ficha do livro', abrir: janela('catalogo', () => openModal(STATE.books[0].id)), fechar: fecharJanela },
  { nome: 'Editar livro', abrir: janela('catalogo', () => { openModal(STATE.books[0].id); openEditModal(STATE.books[0].id); }), fechar: fecharJanela },
  { nome: 'Catálogo · filtrado por estante', abrir: async p => { await irPara(p, 'catalogo'); await p.evaluate(async () => { await DB.updateBook(STATE.books[0].id, { location: 'Sala · 2' }); setCatalogView('lista'); }); await abrirControlos(p); await p.locator('#cat-local').selectOption({ index: 2 }); },
    fechar: async p => { await abrirControlos(p); await p.locator('#cat-local').selectOption(''); await p.evaluate(() => setCatalogView('estante')); } },
  { nome: 'Mover vários', abrir: async p => { await irPara(p, 'catalogo'); await p.locator('.bulk-toggle').click(); await p.locator('[data-action="toggleBulkSelect"]').first().click(); await p.locator('[data-action="openBulkMove"]').click(); await p.locator('#book-modal.open').waitFor({ timeout: 5000 }); },
    fechar: async p => { await fecharJanela(p); await p.locator('.bulk-toggle').click(); } },
  { nome: 'Catálogo · filtrado por etiqueta', abrir: async p => { await irPara(p, 'catalogo'); await p.evaluate(async () => { await DB.updateBook(STATE.books[0].id, { tags: ['clínica', 'infantil'] }); setCatalogView('lista'); }); await abrirControlos(p); await p.locator('#cat-etiqueta').selectOption({ index: 1 }); },
    fechar: async p => { await abrirControlos(p); await p.locator('#cat-etiqueta').selectOption(''); await p.evaluate(() => setCatalogView('estante')); } },
  { nome: 'Ficha com etiquetas', abrir: janela('catalogo', () => openModal(STATE.books.find(b => b.tags?.length).id)), fechar: fecharJanela },
  { nome: 'Editar etiquetas', abrir: janela('catalogo', () => { const b = STATE.books.find(x => x.tags?.length); openModal(b.id); openEditModal(b.id); }), fechar: fecharJanela },
  { nome: 'Etiquetar vários', abrir: async p => { await irPara(p, 'catalogo'); await p.locator('.bulk-toggle').click(); await p.locator('[data-action="toggleBulkSelect"]').first().click(); await p.locator('[data-action="openBulkTags"]').click(); await p.locator('#book-modal.open').waitFor({ timeout: 5000 }); },
    fechar: async p => { await fecharJanela(p); await p.locator('.bulk-toggle').click(); } },
  { nome: 'Catálogo · Desisti', abrir: async p => { await irPara(p, 'catalogo'); await p.evaluate(async () => { await DB.updateBook(STATE.books[1].id, { status: 'desisti', pagesTotal: 300, pagesRead: 90 }); setCatalogView('lista'); filtrarEstante('desisti'); }); }, fechar: p => p.evaluate(() => { setCatalogView('estante'); filtrarEstante(''); }) },
  { nome: 'Ficha de um livro deixado a meio', abrir: janela('catalogo', () => openModal(STATE.books.find(b => b._shelf === 'desisti').id)), fechar: fecharJanela },
  { nome: 'Emprestar', abrir: janela('catalogo', () => { const id = STATE.books.find(b => !b.loan)?.id || STATE.books[0].id; openModal(id); openLendModal(id); }), fechar: fecharJanela },
  { nome: 'A ler agora', abrir: janela('catalogo', () => openReadingPanel()), fechar: fecharJanela },
  { nome: 'Importar', abrir: janela('catalogo', () => openImport()), fechar: fecharJanela },
  { nome: 'Importar · com importações para anular', abrir: janela('catalogo', async () => { openImport(); await handleExtCsv(new File(['Title,Author,Exclusive Shelf\nLivro importado,Ana Autora,read\nOutro importado,Ana Autora,read'], 'g.csv')); await ACOES.applyExtImport({}); await DB.updateBook(STATE.books.find(b => b.title === 'Outro importado').id, { notes: 'mexido' }); openImport(); }), fechar: fecharJanela },
  { nome: 'Anular importação', abrir: janela('catalogo', async () => { openImport(); await ACOES.openUndoImport({ id: document.querySelector('[data-action="openUndoImport"]').dataset.id }); }), fechar: fecharJanela },
  { nome: 'Sem ligação · por enviar e não aceites', abrir: janela('catalogo', () => {
    const b = STATE.books[0];
    offWrite(offKey('refused'), [{ op: { coll: 'wishlist', type: 'add', tempId: 'tmp_r', data: { title: STATE.wish[0].title } }, erro: 'PB 400' }]);
    outboxWrite([{ n: 'a', em: '2026-12-30T10:00:00Z', coll: 'books', type: 'update', targetId: b.id, data: { title: b.title, notes: b.notes } }, { n: 'b', coll: 'loans', type: 'add', tempId: 'tmp_l', data: { book: b.id, who: b.author } }]);
    document.getElementById('rede-texto').textContent = 'Sem ligação · 1 alteração por enviar';
    for (const id of ['rede-faixa', 'rede-ver']) document.getElementById(id).hidden = false;
    ACOES.openPorEnviar();
  }), fechar: async p => { await fecharJanela(p); await p.evaluate(() => { offWrite(offKey('refused'), []); outboxWrite([]); }); } },
  { nome: 'Faixa «Sem ligação»', abrir: async p => { await irPara(p, 'catalogo'); await p.evaluate(() => { document.getElementById('rede-texto').textContent = 'Sem ligação · 1 alteração por enviar'; for (const id of ['rede-faixa', 'rede-ver']) document.getElementById(id).hidden = false; }); }, fechar: p => p.evaluate(() => mostrarLigacao()) },
  { nome: 'Completar páginas', abrir: janela('catalogo', () => openPagesTool()), fechar: fecharJanela },
  { nome: 'Editar desejo', abrir: janela('wishlist', () => openWishEdit(STATE.wish[0].id)), fechar: fecharJanela },
  { nome: 'Separar título e autor', abrir: janela('wishlist', () => openWishSplit()), fechar: fecharJanela },
  { nome: 'Procurar duplicados', abrir: janela('wishlist', () => openWishDups()), fechar: fecharJanela },
];

export const AMBIENTES = ['outono', 'noturna', 'gabinete', 'chuva'];
