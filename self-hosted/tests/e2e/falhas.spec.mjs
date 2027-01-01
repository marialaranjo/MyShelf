// Nada falha em silêncio: quando uma gravação é recusada ou uma fonte não responde, a app
// diz o que aconteceu, não anuncia um sucesso falso e não guarda «não existe» por engano.
import { test, expect } from '@playwright/test';
import { entrarDemo, entrarServidor, irPara, simularInternet, vigiarErros } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => { erros = vigiarErros(page); await simularInternet(page); });
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

const semFontes = async page => {
  for (const u of ['https://openlibrary.org/**', '**/api/porbase**', '**/api/google-books**']) {
    await page.route(u, r => r.fulfill({ status: 500, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'erro' }));
  }
};
const recusar = (page, metodo, padrao) => page.route(padrao, r => r.request().method() === metodo
  ? r.fulfill({ status: 400, json: { message: 'recusado' } }) : r.fallback());

test.describe('com servidor', () => {
  test.beforeEach(async ({ page }) => { await entrarServidor(page); });

  test('emprestar: registo recusado → avisa, o livro não fica emprestado e o formulário continua aberto', async ({ page }) => {
    const id = await page.evaluate(() => STATE.books.find(b => !b.lent).id);
    await recusar(page, 'POST', '**/api/collections/loans/records');
    await page.evaluate(i => { openModal(i); openLendModal(i); }, id);
    await page.locator('#ln-who').fill('Pessoa do teste');
    await page.locator('#ln-who').press('Enter');
    await expect(page.locator('#toast')).toContainText('Não foi guardado');
    await expect.poll(() => page.evaluate(i => !!STATE.books.find(b => b.id === i).lent, id)).toBe(false);
    await expect(page.locator('#ln-who')).toHaveValue('Pessoa do teste');
    await expect(page.locator('.lend-done')).toHaveCount(0);
  });

  test('devolver: registo recusado → o livro continua emprestado; à segunda tentativa fica devolvido', async ({ page }) => {
    const id = await page.evaluate(async () => {
      const b = STATE.books.find(x => !x.lent);
      await emprestar(b.id, 'Pessoa do teste', '2026-01-01', '2026-02-01');
      return b.id;
    });
    const estado = () => page.evaluate(i => ({
      livro: !!STATE.books.find(b => b.id === i).lent, abertos: STATE.loans.filter(l => l.book === i && !l.returned).length }), id);
    expect(await estado()).toEqual({ livro: true, abertos: 1 });
    await recusar(page, 'PATCH', '**/api/collections/loans/records/**');
    await page.evaluate(i => openModal(i), id);
    await page.locator('#book-modal [data-action="returnBook"]').click();
    await expect(page.locator('#toast')).toContainText('Não foi guardado');
    expect(await estado()).toEqual({ livro: true, abertos: 1 });
    await page.unroute('**/api/collections/loans/records/**');
    await page.locator('#book-modal [data-action="returnBook"]').click();
    await expect(page.locator('#toast')).toContainText('Devolução registada');
    expect(await estado()).toEqual({ livro: false, abertos: 0 });
  });

  test('desejo → estante: se o livro for recusado, o desejo não passa para «Já na estante»', async ({ page }) => {
    const id = await page.evaluate(async () => (await DB.addWish({ title: 'Desejo recusado', status: 'comprado' })).id);
    await recusar(page, 'POST', '**/api/collections/books/records');
    await page.evaluate(i => advanceWish(i), id);
    await expect(page.locator('#toast')).toContainText('Não foi guardado');
    expect(await page.evaluate(i => STATE.wish.find(w => w.id === i).status, id)).toBe('comprado');
    await page.evaluate(i => DB.deleteWish(i), id);
  });

  test('meta de leitura recusada: avisa e não diz que ficou guardada', async ({ page }) => {
    await recusar(page, 'PATCH', '**/api/collections/users/records/**');
    await irPara(page, 'stats');
    await page.evaluate(() => ACOES.editGoal({}));
    await page.locator('#goal-input').fill('37');
    await page.evaluate(() => ACOES.saveGoal({}));
    await expect(page.locator('#toast')).toContainText('A meta não foi guardada');
    await expect(page.locator('#goal-input')).toHaveValue('37');
  });
});

test.describe('fontes de livros sem resposta', () => {
  test.beforeEach(async ({ page }) => { await entrarDemo(page); });

  test('pesquisa por ISBN e por título: diz que as fontes não responderam', async ({ page }) => {
    await irPara(page, 'adicionar');
    await page.locator('#add-isbn').fill('9789720000024');
    await page.locator('#isbn-btn').click();
    await expect(page.locator('#isbn-status')).toHaveText('Livro não encontrado nas bases de dados.');
    await semFontes(page);
    await page.locator('#isbn-btn').click();
    await expect(page.locator('#isbn-status')).toContainText('Open Library, Google Books e PORBASE não responderam');
    const r = await page.evaluate(() => searchByText('um título').then(() => 'respondeu', e => e.name));
    expect(r).toBe('FontesError');
  });

  test('Completar páginas: «não respondeu» não fica guardado 30 dias como «não tem»', async ({ page }) => {
    await page.evaluate(async () => {
      for (const b of STATE.books.slice(1)) await DB.updateBook(b.id, { pagesTotal: 100 });
      await DB.updateBook(STATE.books[0].id, { pagesTotal: 0, pages: 0, isbn: '9789728834173' });
    });
    await semFontes(page);
    await page.evaluate(() => { openPagesTool(); });
    await page.locator('#pages-go').click();
    await expect(page.locator('#pages-body')).toContainText('1 por verificar: alguma fonte não respondeu');
    expect(await page.evaluate(() => pagesCache()['9789728834173'])).toBeUndefined();
  });

  test('Separar título e autor: os desejos sem resposta voltam a ser analisados', async ({ page }) => {
    await semFontes(page);
    await irPara(page, 'wishlist');
    await page.evaluate(() => openWishSplit());
    const n = await page.evaluate(() => STATE.wish.filter(w => (w.status || 'desejado') !== 'adicionado' && w.title).length);
    await page.locator('#split-go').click();
    await expect(page.locator('#split-body')).toContainText('por analisar');
    await page.evaluate(() => openWishSplit());
    await expect(page.locator('.split-intro').nth(1)).toContainText(`${n} desejo`);
  });
});

test('leitor Bluetooth: se a ligação cair, o ecrã mostra-o e a porta fica livre para voltar a ligar', async ({ page }) => {
  await page.addInitScript(() => {
    window.__bt = { abertas: 0 };
    const porta = {
      async open() { window.__bt.abertas++; this.readable = new ReadableStream({ start(c) { window.__bt.cair = () => c.error(new Error('ligação perdida')); } }); },
      async close() { if (this.readable.locked) throw new TypeError('porta em uso'); window.__bt.abertas--; },
    };
    Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => porta }, configurable: true });
  });
  await entrarDemo(page);
  await irPara(page, 'adicionar');
  const estado = page.locator('#bt-state'), botao = () => page.evaluate(() => document.getElementById('bt-btn').click());
  await botao(); await expect(estado).toHaveText('Ligado');
  await page.evaluate(() => window.__bt.cair());
  await expect(estado).toHaveText('Desligado');
  await expect(page.locator('#toast')).toContainText('desligou-se');
  await expect.poll(() => page.evaluate(() => window.__bt.abertas)).toBe(0);
  // Desligar no botão também fecha a porta.
  await botao(); await expect(estado).toHaveText('Ligado');
  await botao(); await expect(estado).toHaveText('Desligado');
  await expect.poll(() => page.evaluate(() => window.__bt.abertas)).toBe(0);
});
