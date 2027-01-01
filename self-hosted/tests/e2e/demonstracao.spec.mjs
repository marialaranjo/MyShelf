// Fluxos do dia a dia, em modo de demonstração (sem servidor, dados de exemplo no browser).
import { test, expect } from '@playwright/test';
import { entrarDemo, irPara, abrirControlos, simularInternet, vigiarErros, semDeslizarParaOLado } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => {
  erros = vigiarErros(page);
  await simularInternet(page, {
    olPesquisa: { docs: [{ title: 'Livro Inventado do Teste', author_name: ['Autora Inventada'], first_publish_year: 2020, publisher: ['Editora X'], language: ['por'] }] },
    olIsbn: { '9789720000024': { title: 'Livro Inventado do Teste', number_of_pages: 310 } },
  });
  await entrarDemo(page);
});
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

test('todas as secções abrem sem erros e sem deslizar para o lado', async ({ page }) => {
  for (const secao of ['catalogo', 'stats', 'adicionar', 'colecoes', 'wishlist']) {
    await irPara(page, secao);
    await page.waitForTimeout(300);
    await semDeslizarParaOLado(page);
  }
});

test('catálogo: Estante, Lista e Quadro, e ordenar por título', async ({ page }) => {
  await expect(page.locator('.spine, .faceout').first()).toBeVisible();
  await abrirControlos(page);
  await page.locator('[data-action="setCatalogView"][data-arg="lista"]').click();
  const total = await page.evaluate(() => STATE.books.length);
  await expect(page.locator('.bl-row')).toHaveCount(total);

  await page.locator('#cat-sort').selectOption('titulo');
  const titulos = await page.locator('.bl-t').allTextContents();
  const ordenados = [...titulos].sort((a, b) => a.localeCompare(b, 'pt', { sensitivity: 'base', numeric: true }));
  expect(titulos).toEqual(ordenados);

  await abrirControlos(page);
  await page.locator('[data-action="setCatalogView"][data-arg="quadro"]').click();
  await expect(page.locator('.bl-row')).toHaveCount(0);
  await semDeslizarParaOLado(page);
});

test('adicionar por ISBN: encontra o livro, a edição exata dá as páginas e fica na estante', async ({ page }) => {
  await irPara(page, 'adicionar');
  await page.locator('#add-isbn').fill('9789720000024');
  await page.locator('#isbn-btn').click();
  await expect(page.locator('#isbn-status')).toContainText('Livro Inventado do Teste');
  await page.locator('[data-action="confirmAdd"]').click();
  await expect.poll(() => page.evaluate(() => {
    const b = STATE.books.find(x => x.title === 'Livro Inventado do Teste');
    return b ? b.pages : null;
  })).toBe(310);
});

test('editar e eliminar um livro a partir da ficha', async ({ page }) => {
  await abrirControlos(page);
  await page.locator('[data-action="setCatalogView"][data-arg="lista"]').click();
  await page.locator('.bl-row').first().click();
  await page.locator('#book-modal [data-action="openEditModal"]').click();
  await page.locator('#ed-title').fill('Título editado no teste');
  await page.locator('#ed-title').press('Enter');
  await expect(page.locator('#book-modal')).toContainText('Título editado no teste');
  await page.keyboard.press('Escape');
  await expect(page.locator('.bl-t', { hasText: 'Título editado no teste' })).toHaveCount(1);

  const antes = await page.evaluate(() => STATE.books.length);
  await page.locator('.bl-row', { hasText: 'Título editado no teste' }).click();
  await page.locator('#book-modal [data-action="confirmDelete"]').click();
  await page.locator('#book-modal [data-action="doDelete"]').click();
  await expect.poll(() => page.evaluate(() => STATE.books.length)).toBe(antes - 1);
  await expect(page.locator('.bl-t', { hasText: 'Título editado no teste' })).toHaveCount(0);
});

test('Wishlist: selecionar três desejos e apagá-los de uma vez', async ({ page }) => {
  await irPara(page, 'wishlist');
  const antes = await page.evaluate(() => STATE.wish.length);
  test.skip(antes < 3, 'a demonstração precisa de pelo menos 3 desejos');
  await page.locator('.wish-bulk-toggle').click();
  for (let i = 0; i < 3; i++) await page.locator('.wish-check').nth(i).check();
  await page.locator('[data-action="wishBulkDelete"]').click();
  await page.locator('#confirm-yes').click();
  await expect.poll(() => page.evaluate(() => STATE.wish.length)).toBe(antes - 3);
});

test('Wishlist: procurar duplicados junta os repetidos e assinala os que já estão na estante', async ({ page }) => {
  await irPara(page, 'wishlist');
  await page.evaluate(async () => {
    // Duas cópias de «Klara e o Sol» (wish1): autor ao contrário e sem autor.
    await DB.addWish({ title: 'Klara e o Sol', author: 'Ishiguro, Kazuo', url: 'https://www.wook.pt/livro/klara', notes: 'Wook · 17 €', status: 'desejado' });
    await DB.addWish({ title: 'klara e o sol!', author: '', status: 'desejado' });
    // Um desejo de um livro que já está na estante.
    await DB.addWish({ title: 'Ensaio Sobre a Cegueira', author: 'José Saramago', status: 'desejado' });
    await loadAll(); renderWishlist();
  });
  await page.locator('[data-action="openWishDups"]').click();
  const grupo = page.locator('.dup-group');
  await expect(grupo).toHaveCount(1);
  await expect(grupo.locator('input[type="radio"]')).toHaveCount(3);
  await expect(page.locator('#dup-body')).toContainText('Ensaio Sobre a Cegueira');
  // Fica o original (com prioridade); o link e as notas da cópia passam para ele.
  await grupo.locator('input[value="wish1"]').check();
  await page.locator('#dup-go').click();
  await page.locator('#confirm-yes').click();
  await expect(page.locator('#book-modal')).not.toHaveClass(/open/);
  const r = await page.evaluate(() => ({
    klaras: STATE.wish.filter(w => normTitle(w.title) === 'klara e o sol').map(w => ({ id: w.id, url: w.url, notes: w.notes, priority: w.priority })),
    ensaio: STATE.wish.find(w => w.title === 'Ensaio Sobre a Cegueira')?.status,
  }));
  expect(r.klaras).toEqual([{ id: 'wish1', url: 'https://www.wook.pt/livro/klara', notes: 'Bertrand · 18,80 €\nWook · 17 €', priority: 'alta' }]);
  expect(r.ensaio).toBe('adicionado');
  // À segunda vez já não há nada para fazer.
  await page.locator('[data-action="openWishDups"]').click();
  await expect(page.locator('#dup-body')).toContainText('Não encontrei');
});

test('importar do Goodreads: mostra o plano, importa e não duplica à segunda vez', async ({ page }) => {
  const ficheiro = () => ({ name: 'goodreads_library_export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const csv = [
    'Book Id,Title,Author,ISBN,ISBN13,My Rating,Number of Pages,Year Published,Date Read,Date Added,Exclusive Shelf',
    '1,"Um livro, com vírgula",Ana Autora,"=""""","=""9789720000017""",4,210,2021,2025/02/10,2025/01/05,read',
    '2,Um desejo do teste,Rui Escritor,"=""""","=""""",0,,2020,,2025/03/01,to-read',
  ].join('\n');

  await page.locator('#top-reader').click();
  await page.locator('[data-action="openImport"]').click();
  await page.locator('#ext-csv').setInputFiles(ficheiro());
  await expect(page.locator('#ext-body')).toContainText('Goodreads');
  await page.locator('#ext-go').click();
  await expect.poll(() => page.evaluate(() => ({
    livro: STATE.books.some(b => b.title === 'Um livro, com vírgula'),
    desejo: STATE.wish.some(w => w.title === 'Um desejo do teste'),
  }))).toEqual({ livro: true, desejo: true });

  await page.locator('#top-reader').click();
  await page.locator('[data-action="openImport"]').click();
  await page.locator('#ext-csv').setInputFiles(ficheiro());
  await expect(page.locator('#ext-body')).toContainText('Não há nada para importar');
});

test('Completar páginas: encontra na PORBASE, pede confirmação e grava', async ({ page }) => {
  await page.route('**/api/porbase-unimarc**', route => route.fulfill({
    contentType: 'text/plain', body: '001 1\n200 1# $aLivro de teste\n215 ## $a349, [3] p.$d21 cm\n' }));
  const id = await page.evaluate(async () => {
    const b = STATE.books[0];
    await DB.updateBook(b.id, { pagesTotal: 0, pages: 0, isbn: '9789728834173', title: 'Livro de teste' });
    await loadAll();
    return b.id;
  });
  await page.locator('#top-reader').click();
  await page.locator('[data-action="openPagesTool"]').click();
  await page.locator('#pages-go').click();
  await expect(page.locator('.pages-check').first()).toBeVisible();
  await page.locator('.split-apply').click();
  await expect.poll(() => page.evaluate(i => STATE.books.find(b => b.id === i).pages, id)).toBe(349);
});

test('«Li hoje» regista o dia uma só vez por livro', async ({ page }) => {
  const id = await page.evaluate(async () => {
    for (const b of STATE.books.filter(x => x._shelf === 'a-ler')) await DB.updateBook(b.id, { status: 'nao-lido' });
    const b = STATE.books[0];
    await DB.updateBook(b.id, { status: 'a-ler', readingSessions: '[]' });
    await loadAll();
    return b.id;
  });
  const sessoes = () => page.evaluate(i => JSON.parse(STATE.books.find(b => b.id === i).readingSessions || '[]').length, id);
  await irPara(page, 'stats');
  await page.locator('.lihoje-btn').click();
  await expect.poll(sessoes).toBe(1);
  await page.locator('.lihoje-btn').click();
  await page.waitForTimeout(500);
  expect(await sessoes()).toBe(1);
});
