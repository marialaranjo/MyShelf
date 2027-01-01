// iPhone (e telemóveis em geral): a ficha cabe no ecrã com os botões à vista, e
// tocar num cartão não o deixa «realçado» como se o rato estivesse por cima.
// Corre nos três aparelhos; o que interessa mais é o webkit-iphone (390×844).
import { test, expect } from '@playwright/test';
import { entrarDemo, irPara, simularInternet, vigiarErros } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => {
  erros = vigiarErros(page);
  await simularInternet(page);
  await entrarDemo(page);
});
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

// O botão está todo dentro do ecrã visível, sem ser preciso deslizar.
async function aVista(page, seletor) {
  const caixa = await page.locator(seletor).first().boundingBox();
  const vp = page.viewportSize();
  expect(caixa, `${seletor} existe`).not.toBeNull();
  expect(caixa.y, `${seletor} não fica acima do ecrã`).toBeGreaterThanOrEqual(0);
  expect(caixa.y + caixa.height, `${seletor} não fica abaixo do ecrã`).toBeLessThanOrEqual(vp.height);
}

test('ficha do livro: «Editar» e «Guardar alterações» à vista sem deslizar, mesmo com notas longas', async ({ page }) => {
  await page.evaluate(() => {
    const b = STATE.books[0];
    b.notes = 'Uma nota muito comprida. '.repeat(60);
    b.synopsis = 'Uma sinopse longa. '.repeat(60);
    openModal(b.id);
  });
  await expect(page.locator('#book-modal.open')).toBeVisible();
  await page.waitForTimeout(450);                         // animação de entrada
  await aVista(page, '#book-modal .modal-actions [data-action="openEditModal"]');
  await page.locator('#book-modal [data-action="openEditModal"]').click();
  await page.waitForTimeout(450);
  await aVista(page, '#book-modal .edit-actions button[type="submit"]');
});

test('tocar num desejo não o deixa realçado (o :hover só conta com rato)', async ({ page }, info) => {
  const temRato = await page.evaluate(() => matchMedia('(hover: hover)').matches);
  test.skip(temRato, 'só nos aparelhos de toque');
  await irPara(page, 'wishlist');
  const nota = page.locator('.note-wish .wish-title').first();
  const antes = await nota.evaluate(e => getComputedStyle(e.closest('.note')).transform);
  await nota.tap();
  await page.waitForTimeout(400);
  const depois = await nota.evaluate(e => getComputedStyle(e.closest('.note')).transform);
  expect(depois, 'o cartão não muda depois de tocado').toBe(antes);
});
