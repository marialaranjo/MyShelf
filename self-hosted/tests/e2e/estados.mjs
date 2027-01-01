// Os estados do ecrã que a verificação de acessibilidade percorre: cada secção,
// as vistas e separadores de cada uma, e as janelas que se abrem por cima.
// Cada estado deixa o ecrã pronto; `fechar` volta ao normal antes do seguinte.
import { irPara } from './ajuda.mjs';

const fecharJanela = page => page.evaluate(() => { if (document.getElementById('book-modal')?.classList.contains('open')) closeModal(); });
const separador = (secao, acao, arg) => async page => { await irPara(page, secao); await page.locator(`[data-action="${acao}"][data-arg="${arg}"]`).first().click(); };
const janela = (secao, codigo) => async page => { await irPara(page, secao); await page.evaluate(codigo); await page.locator('#book-modal.open').waitFor({ timeout: 5000 }); };

export const ESTADOS = [
  { nome: 'Catálogo · Estante', abrir: p => irPara(p, 'catalogo') },
  { nome: 'Catálogo · Lista', abrir: async p => { await irPara(p, 'catalogo'); await p.evaluate(() => setCatalogView('lista')); }, fechar: p => p.evaluate(() => setCatalogView('estante')) },
  { nome: 'Catálogo · Quadro', abrir: async p => { await irPara(p, 'catalogo'); await p.evaluate(() => setCatalogView('quadro')); }, fechar: p => p.evaluate(() => setCatalogView('estante')) },
  { nome: 'Resumo', abrir: p => irPara(p, 'stats') },
  { nome: 'Resumo · Empréstimos devolvidos', abrir: async p => { await irPara(p, 'stats'); await p.evaluate(() => setLoanTab('devolvidos')); }, fechar: p => p.evaluate(() => { loanTab = 'ativos'; }) },
  { nome: 'Adicionar · ISBN', abrir: p => irPara(p, 'adicionar') },
  { nome: 'Adicionar · Pesquisa', abrir: separador('adicionar', 'setAddMode', 'titulo') },
  { nome: 'Adicionar · Manual', abrir: separador('adicionar', 'setAddMode', 'manual') },
  { nome: 'Coleções', abrir: p => irPara(p, 'colecoes') },
  { nome: 'Wishlist · Desejados', abrir: p => irPara(p, 'wishlist') },
  { nome: 'Wishlist · Comprados', abrir: async p => { await irPara(p, 'wishlist'); await p.evaluate(() => setWishTab('comprado')); } },
  { nome: 'Wishlist · Já na estante', abrir: async p => { await irPara(p, 'wishlist'); await p.evaluate(() => setWishTab('adicionado')); }, fechar: p => p.evaluate(() => setWishTab('desejado')) },
  { nome: 'Administração', abrir: p => p.evaluate(() => openAdmin()) },
  { nome: 'Menu da conta', abrir: p => p.locator('#top-reader').click(), fechar: p => p.evaluate(() => closeAccountMenu()) },
  { nome: 'Ficha do livro', abrir: janela('catalogo', () => openModal(STATE.books[0].id)), fechar: fecharJanela },
  { nome: 'Editar livro', abrir: janela('catalogo', () => { openModal(STATE.books[0].id); openEditModal(STATE.books[0].id); }), fechar: fecharJanela },
  { nome: 'Emprestar', abrir: janela('catalogo', () => { const id = STATE.books.find(b => !b.loan)?.id || STATE.books[0].id; openModal(id); openLendModal(id); }), fechar: fecharJanela },
  { nome: 'A ler agora', abrir: janela('catalogo', () => openReadingPanel()), fechar: fecharJanela },
  { nome: 'Importar', abrir: janela('catalogo', () => openImport()), fechar: fecharJanela },
  { nome: 'Completar páginas', abrir: janela('catalogo', () => openPagesTool()), fechar: fecharJanela },
  { nome: 'Editar desejo', abrir: janela('wishlist', () => openWishEdit(STATE.wish[0].id)), fechar: fecharJanela },
  { nome: 'Separar título e autor', abrir: janela('wishlist', () => openWishSplit()), fechar: fecharJanela },
  { nome: 'Procurar duplicados', abrir: janela('wishlist', () => openWishDups()), fechar: fecharJanela },
];

export const AMBIENTES = ['outono', 'noturna', 'gabinete', 'chuva'];
