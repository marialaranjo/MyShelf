// Wishlist: vista Lista e filtros por prioridade e autor.
import { test, expect } from '@playwright/test';
import { entrarDemo, irPara, simularInternet, vigiarErros, semDeslizarParaOLado } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => {
  erros = vigiarErros(page);
  await simularInternet(page);
  await entrarDemo(page);
  await page.evaluate(async () => {
    for (const w of [...STATE.wish]) await DB.deleteWish(w.id);
    for (const [title, author, priority, status] of [
      ['Ensaio', 'José Saramago', 'alta', 'desejado'], ['Memorial', 'Jose Saramago', 'média', 'desejado'], ['Bons Augúrios', 'Neil Gaiman, Terry Pratchett', '', 'desejado'],
      ['Sem dono', '', 'alta', 'desejado'], ['Coraline', 'Neil Gaiman', 'media', 'comprado'],
    ]) await DB.addWish({ title, author, priority, status, isbn: '', cover: '', url: title === 'Ensaio' ? 'https://www.wook.pt/livro/x' : '', notes: '' });
  });
  await irPara(page, 'wishlist');
});
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

const titulos = page => page.locator('.wish-lista .bl-t').evaluateAll(l => l.map(x => x.textContent).sort());
const lista = page => page.locator('[data-action="setWishView"][data-arg="lista"]').click();

test('a Lista mostra uma linha por desejo e fica lembrada', async ({ page }) => {
  await expect(page.locator('.note-wish')).toHaveCount(4);
  await lista(page);
  await expect(page.locator('.wl-item')).toHaveCount(4);
  await expect(page.locator('.note-wish')).toHaveCount(0);
  await expect(page.locator('[data-action="setWishView"][data-arg="lista"]')).toBeFocused();
  await semDeslizarParaOLado(page);
  expect(await page.evaluate(() => localStorage.getItem('wishView'))).toBe('lista');
  await page.locator('[data-action="setWishTab"][data-id="comprado"]').click();
  expect(await titulos(page)).toEqual(['Coraline']);
});

test('filtrar por prioridade e autor: juntam-se, contam bem e valem nas duas vistas', async ({ page }) => {
  await lista(page);
  await expect(page.locator('#wish-f-autor option')).toHaveText(['Todos', /^Jos[ée] Saramago \(2\)$/, 'Neil Gaiman (1)', 'Terry Pratchett (1)', 'Sem autor (1)']);
  await page.locator('#wish-f-autor').selectOption('jose saramago');
  expect(await titulos(page)).toEqual(['Ensaio', 'Memorial']);
  await expect(page.locator('#wish-f-autor')).toBeFocused();
  await page.locator('#wish-f-prio').selectOption('media');   // «média», com acento, é a mesma
  expect(await titulos(page)).toEqual(['Memorial']);
  await expect(page.locator('.wish-n')).toContainText('1 de 4 desejos');
  await semDeslizarParaOLado(page);
  await page.locator('[data-action="setWishView"][data-arg="quadro"]').click();
  await expect(page.locator('.note-wish')).toHaveCount(1);

  // Noutro separador, sem resultados: di-lo, e deixa limpar.
  await page.locator('[data-action="setWishTab"][data-id="comprado"]').click();
  await expect(page.locator('.wish-empty-note')).toContainText('Nada com estes filtros');
  await expect(page.locator('#wish-f-autor')).toHaveValue('jose saramago');
  await page.locator('.wish-empty-note [data-action="clearWishFilters"]').click();
  await expect(page.locator('.note-wish')).toHaveCount(1);
  await expect(page.locator('.wish-n')).toHaveCount(0);
});

test('selecionar com filtro: só apanha o que está à vista, e mudar o filtro limpa a seleção', async ({ page }) => {
  await lista(page);
  await page.locator('.wish-bulk-toggle').click();
  await page.locator('[data-action="wishSelectAll"]').click();
  await expect(page.locator('#wish-bulk-count')).toHaveText('4 de 4 selecionados');
  await page.locator('#wish-f-prio').selectOption('alta');
  await expect(page.locator('#wish-bulk-count')).toHaveText('0 de 2 selecionados');
  await page.locator('[data-action="wishSelectAll"]').click();
  await semDeslizarParaOLado(page);
  await page.locator('[data-action="wishBulkDelete"]').click();
  await page.locator('#confirm-yes').click();
  await expect.poll(() => page.evaluate(() => STATE.wish.map(w => w.title).sort())).toEqual(['Bons Augúrios', 'Coraline', 'Memorial']);
});

test('«Comprei» deixa a lista onde está; editar e apagar a partir da linha', async ({ page }) => {
  await lista(page);
  const linha = t => page.locator('.wl-item', { hasText: t });
  await linha('Ensaio').locator('[data-action="advanceWish"]').click();
  await expect(linha('Ensaio')).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('passou para «Comprados»');
  await expect(page.locator('[data-action="setWishTab"][data-id="desejado"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.wish-lista .wish-advance:focus')).toHaveCount(1);

  await page.locator('#wish-f-autor').selectOption('-');
  await linha('Sem dono').locator('.bl-row').click();
  await expect(page.locator('#book-modal .wish-compare a')).toHaveCount(3);
  await page.locator('#we-author').fill('Ana Autora');
  await page.locator('#book-modal button[type="submit"]').click();
  // Já ninguém está sem autor: o filtro sai em vez de deixar a lista vazia.
  await expect(page.locator('#wish-f-autor')).toHaveValue('');
  await expect(linha('Sem dono')).toContainText('Ana Autora');
  await expect(linha('Sem dono').locator('.bl-row')).toBeFocused();

  await linha('Sem dono').locator('.bl-row').click();
  await page.locator('#book-modal [data-action="deleteWish"]').click();
  await page.locator('#confirm-no').click();
  await expect(page.locator('#book-modal')).toHaveClass(/open/);
  await page.locator('#book-modal [data-action="deleteWish"]').click();
  await page.locator('#confirm-yes').click();
  await expect(page.locator('#book-modal')).not.toHaveClass(/open/);
  await expect(linha('Sem dono')).toHaveCount(0);
});
