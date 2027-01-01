// Estante e prateleira de cada livro: escrever, ver, pesquisar, filtrar e mover vários.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { entrarDemo, entrarServidor, irPara, abrirControlos, simularInternet, vigiarErros, semDeslizarParaOLado, sessao, SERVIDOR } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => { erros = vigiarErros(page); await simularInternet(page); });
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

const lista = async page => { await page.evaluate(() => setCatalogView('lista')); };
// Dá um lugar a livros da demonstração, pela ordem de STATE.books: [coleção, estante e prateleira].
const arrumar = (page, lugares) => page.evaluate(async ls => {
  const ids = STATE.books.map(b => b.id);
  for (let i = 0; i < ls.length; i++) await DB.updateBook(ids[i], { library: STATE.libs[ls[i][0]].id, location: ls[i][1] });
  afterSave(); buildShelves();
  return ids.slice(0, ls.length);
}, lugares);

test('editar: a estante e a prateleira ficam na ficha e na Lista, e podem apagar-se', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  await expect(page.locator('#cat-local')).toHaveCount(0);   // sem nenhum livro arrumado, não há filtro
  const id = await page.locator('.bl-row').first().getAttribute('data-id');
  await page.locator('.bl-row').first().click();
  await page.locator('#book-modal [data-action="openEditModal"]').click();
  await page.locator('#ed-estante').fill('1');
  await page.locator('#ed-prateleira').fill('2');
  await page.locator('#ed-prateleira').press('Enter');
  await expect(page.locator('.modal-meta-grid')).toContainText('Estante 1 · Prateleira 2');
  await page.keyboard.press('Escape');
  await expect(page.locator(`.bl-row[data-id="${id}"]`)).toContainText('Estante 1 · Prateleira 2');

  // Outro livro já sugere a estante escrita.
  await page.evaluate(() => openEditModal(STATE.books[1].id));
  await expect(page.locator('#ed-estantes option')).toHaveAttribute('value', '1');

  await page.evaluate(i => { openModal(i); openEditModal(i); }, id);
  await expect(page.locator('#ed-estante')).toHaveValue('1');
  await page.locator('#ed-estante').fill('');
  await page.locator('#ed-prateleira').fill('');
  await page.locator('#ed-title').press('Enter');
  await expect(page.locator('.modal-meta-grid')).not.toContainText('Estante');
});

test('adicionar à mão: guarda a estante e a prateleira, e mantém-nas para o livro seguinte', async ({ page }) => {
  await entrarDemo(page);
  await irPara(page, 'adicionar');
  await page.locator('[data-action="setAddMode"][data-arg="manual"]').click();
  await page.locator('#man-title').fill('Livro arrumado');
  await page.locator('#man-estante').fill('Sala');
  await page.locator('#man-prateleira').fill('3');
  await page.locator('[data-action="confirmManualAdd"]').click();
  await expect.poll(() => page.evaluate(() => STATE.books.find(b => b.title === 'Livro arrumado')?.location)).toBe('Sala · 3');
  await expect(page.locator('#man-title')).toHaveValue('');
  await expect(page.locator('#man-estante')).toHaveValue('Sala');
});

test('pesquisa e filtro «Onde está»: a mesma estante em duas coleções não se mistura', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  const [a, b, c] = await arrumar(page, [[0, '1 · 1'], [0, '1 · 2'], [1, '1 · 1']]);
  const total = await page.evaluate(() => STATE.books.length);
  const ids = () => page.locator('.bl-row').evaluateAll(l => l.map(x => x.dataset.id).sort());

  await page.locator('#search-input').fill('estante 1 prateleira 1');
  await expect.poll(ids).toEqual([a, c].sort());
  await page.locator('#search-input').fill('');

  const escolher = async texto => {
    await abrirControlos(page);
    const v = await page.locator('#cat-local option').evaluateAll((l, t) => l.find(o => o.textContent.startsWith(t)).value, texto);
    await page.locator('#cat-local').selectOption(v);
  };
  await escolher('Estante 1 (2)');
  await expect.poll(ids).toEqual([a, b].sort());
  await escolher('Estante 1 · Prateleira 2');
  await expect.poll(ids).toEqual([b]);
  await expect(page.locator('.shelf-title')).toContainText('Estante 1 · Prateleira 2');
  await semDeslizarParaOLado(page);

  // Mudar para outra coleção larga a estante da anterior.
  await page.evaluate(() => filtrarEstante('col:' + STATE.libs[1].id));
  await expect(page.locator('.shelf-title')).not.toContainText('Prateleira');
  await page.evaluate(() => filtrarEstante(''));
  await escolher('Por arrumar');
  await expect(page.locator('.bl-row')).toHaveCount(total - 3);
});

test('«Mover para…» muda a coleção, a estante e a prateleira de vários livros', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  const [a, b] = await arrumar(page, [[0, '1 · 1'], [1, '4']]);
  await page.locator('.bulk-toggle').click();
  await expect(page.locator('[data-action="openBulkMove"]')).toBeDisabled();
  for (const id of [a, b]) await page.locator(`.bl-row[data-id="${id}"]`).click();
  await page.locator('[data-action="openBulkMove"]').click();
  await expect(page.locator('#mv-lib')).toHaveValue('manter');   // vêm de coleções diferentes
  const lib = await page.evaluate(() => STATE.libs[2].id);
  await page.locator('#mv-lib').selectOption(lib);
  await page.locator('#mv-estante').fill('Corredor');
  await page.locator('#mv-prateleira').fill('2');
  await page.locator('#book-modal button[type="submit"]').click();
  await expect(page.locator('#toast')).toContainText('2 livros movidos');
  await expect(page.locator('#bulk-bar')).toHaveCount(0);
  expect(await page.evaluate(l => l.map(i => [byId(i).library, byId(i).location]), [a, b])).toEqual([[lib, 'Corredor · 2'], [lib, 'Corredor · 2']]);
});

test('«Mover para…»: um livro que falha continua selecionado, com aviso', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  const [a, b] = await page.evaluate(() => {
    const ids = STATE.books.slice(0, 2).map(x => x.id), orig = DB.updateBook;
    DB.updateBook = (id, d) => id === ids[1] ? Promise.reject(new Error('recusado')) : orig.call(DB, id, d);
    return ids;
  });
  await page.locator('.bulk-toggle').click();
  for (const id of [a, b]) await page.locator(`.bl-row[data-id="${id}"]`).click();
  await page.locator('[data-action="openBulkMove"]').click();
  await page.locator('#mv-estante').fill('9');
  await page.locator('#book-modal button[type="submit"]').click();
  await expect(page.locator('#toast')).toContainText('1 de 2 não foi movido');
  await expect(page.locator('.bl-row.is-selected')).toHaveAttribute('data-id', b);
});

test('exportar: o CSV traz a estante e a prateleira', async ({ page }) => {
  await entrarDemo(page);
  await arrumar(page, [[0, 'Sala · 2']]);
  const [d] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => ACOES.exportCSV({}))]);
  const linhas = readFileSync(await d.path(), 'utf8').split('\n');
  expect(linhas[0]).toMatch(/,Estante,Prateleira$/);
  expect(linhas.filter(l => l.endsWith(',Sala,2'))).toHaveLength(1);
});

test('com servidor: fica gravada na base de dados e não sai no link público', async ({ page }) => {
  await entrarServidor(page);
  const id = await page.evaluate(() => STATE.books[2].id);
  await page.evaluate(i => { openModal(i); openEditModal(i); }, id);
  await page.locator('#ed-estante').fill('Escritório');
  await page.locator('#ed-prateleira').fill('2');
  await page.locator('#ed-prateleira').press('Enter');
  await expect(page.locator('.modal-meta-grid')).toContainText('Escritório · Prateleira 2');
  const r = await (await fetch(`${SERVIDOR}api/collections/books/records/${id}`, { headers: { Authorization: sessao().admin } })).json();
  expect(r.location).toBe('Escritório · 2');

  const publico = await page.evaluate(async () => {
    const s = await DB.createShare();
    const t = await (await fetch('/api/partilha/' + s.token)).text();
    await DB.deleteShare(s.id);
    return t;
  });
  expect(publico).toContain(id);
  expect(publico).not.toContain('Escritório');
  await page.evaluate(i => DB.updateBook(i, { location: '' }), id);
});
