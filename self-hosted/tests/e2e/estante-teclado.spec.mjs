// Teclado na estante: a estante é uma só paragem de Tab, e as setas mudam de livro.
// Antes havia uma paragem de Tab por livro (mais de 150 numa estante grande).
import { test, expect } from '@playwright/test';
import { entrarDemo, simularInternet, vigiarErros } from './ajuda.mjs';

let erros = null;
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'teclado físico: só no computador');
  erros = vigiarErros(page);
  await simularInternet(page);
  await entrarDemo(page);
});
test.afterEach(async () => { if (erros) expect(erros, 'a app não deve lançar exceções').toEqual([]); });

const livros = page => page.locator('.bookcase .spine, .bookcase .faceout');
const focado = page => page.evaluate(() => document.activeElement?.dataset?.id || null);
const ids = page => livros(page).evaluateAll(ls => ls.map(l => l.dataset.id));

test('a estante é uma só paragem de Tab, e as setas passam de livro em livro', async ({ page }) => {
  await expect(livros(page).first()).toBeVisible();
  const todos = await ids(page);
  expect(todos.length).toBeGreaterThan(10);
  // Só um livro entra na ordem do Tab.
  expect(await livros(page).evaluateAll(ls => ls.filter(l => l.tabIndex === 0).length)).toBe(1);

  await livros(page).first().focus();
  await page.keyboard.press('ArrowRight');
  expect(await focado(page)).toBe(todos[1]);
  await page.keyboard.press('ArrowLeft');
  expect(await focado(page)).toBe(todos[0]);
  await page.keyboard.press('Control+End');
  expect(await focado(page)).toBe(todos.at(-1));
  await page.keyboard.press('Control+Home');
  expect(await focado(page)).toBe(todos[0]);

  // ↓ vai para a prateleira de baixo; ↑ volta à de cima.
  await page.keyboard.press('ArrowDown');
  const baixo = await focado(page);
  const fundo = id => page.locator(`.bookcase [data-id="${id}"]`).evaluate(l => Math.round(l.parentElement.getBoundingClientRect().bottom));
  expect(await fundo(baixo)).toBeGreaterThan(await fundo(todos[0]));
  await page.keyboard.press('ArrowUp');
  expect(await fundo(await focado(page))).toBe(await fundo(todos[0]));

  // Fim vai ao último livro desta prateleira (não ao último da estante).
  await page.keyboard.press('End');
  const fimLinha = await focado(page);
  expect(await fundo(fimLinha)).toBe(await fundo(todos[0]));
  expect(todos.indexOf(fimLinha)).toBeLessThan(todos.length - 1);

  // O livro escolhido fica a ser a paragem de Tab, e Enter abre-o, como antes.
  expect(await livros(page).evaluateAll(ls => ls.filter(l => l.tabIndex === 0).map(l => l.dataset.id))).toEqual([fimLinha]);
  await page.keyboard.press('Enter');
  await expect(page.locator('#book-modal')).toHaveClass(/open/);
});
