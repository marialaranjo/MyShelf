// Etiquetas dos livros: escrever, ver, pesquisar, filtrar e etiquetar vários.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { entrarDemo, entrarServidor, irPara, abrirControlos, simularInternet, vigiarErros, semDeslizarParaOLado, sessao, SERVIDOR } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => { erros = vigiarErros(page); await simularInternet(page); });
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

const lista = page => page.evaluate(() => setCatalogView('lista'));
const ids = page => page.locator('.bl-row').evaluateAll(l => l.map(x => x.dataset.id).sort());
const tagsDe = (page, l) => page.evaluate(x => x.map(i => byId(i).tags || []), l);
// Põe etiquetas nos primeiros livros da demonstração, um de cada coleção à vez.
const etiquetar = (page, listas) => page.evaluate(async ls => {
  const livros = STATE.books.map(b => b.id);
  for (let i = 0; i < ls.length; i++) await DB.updateBook(livros[i], { tags: ls[i], library: STATE.libs[i % 2].id });
  afterSave(); buildShelves();
  return livros.slice(0, ls.length);
}, listas);

test('editar: escrever, repetir com outra grafia, tocar nas já usadas e apagar', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  await expect(page.locator('#cat-etiqueta')).toHaveCount(0);   // sem etiquetas, não há filtro
  const [a, b] = await page.evaluate(() => STATE.books.slice(0, 2).map(x => x.id));
  await page.evaluate(i => { openModal(i); openEditModal(i); }, a);
  await page.locator('#ed-etiquetas').fill('Clínica, para emprestar, clinica');
  await page.locator('#ed-etiquetas').press('Enter');
  await expect(page.locator('.etq-ficha .etq')).toHaveText(['Clínica', 'para emprestar']);
  await page.keyboard.press('Escape');
  await expect(page.locator(`.bl-row[data-id="${a}"]`)).toContainText('Clínica, para emprestar');

  // Noutro livro: um toque põe, outro tira, e o campo e os botões andam a par.
  await page.evaluate(i => { openModal(i); openEditModal(i); }, b);
  const botao = page.locator('.etq-lista .etq', { hasText: 'Clínica' });
  await botao.click();
  await expect(page.locator('#ed-etiquetas')).toHaveValue('Clínica');
  await expect(botao).toHaveAttribute('aria-pressed', 'true');
  await botao.click();
  await expect(page.locator('#ed-etiquetas')).toHaveValue('');
  await page.locator('#ed-etiquetas').fill('clinica, nova');
  await expect(botao).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#ed-etiquetas').press('Enter');
  await expect(page.locator('.etq-ficha .etq')).toHaveText(['Clínica', 'nova']);   // fica com a grafia já usada

  await page.evaluate(i => openEditModal(i), b);
  await page.locator('#ed-etiquetas').fill('');
  await page.locator('#ed-etiquetas').press('Enter');
  await expect(page.locator('.modal-meta-grid')).toBeVisible();
  await expect(page.locator('.etq-ficha')).toHaveCount(0);
});

test('adicionar à mão: guarda as etiquetas e limpa-as para o livro seguinte', async ({ page }) => {
  await entrarDemo(page);
  await irPara(page, 'adicionar');
  await page.locator('[data-action="setAddMode"][data-arg="manual"]').click();
  await page.locator('#man-title').fill('Livro etiquetado');
  await page.locator('#man-etiquetas').fill('infantil');
  await page.locator('[data-action="confirmManualAdd"]').click();
  await expect.poll(() => page.evaluate(() => STATE.books.find(b => b.title === 'Livro etiquetado')?.tags)).toEqual(['infantil']);
  await expect(page.locator('#man-etiquetas')).toHaveValue('');
  await expect(page.locator('#man-tags .etq')).toHaveText(['infantil']);   // já fica como sugestão
});

test('pesquisa, filtro e toque na ficha encontram os livros de todas as coleções', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  const [a, b, c] = await etiquetar(page, [['clínica', 'infantil'], ['Clinica'], ['infantil']]);

  await page.locator('#search-input').fill('clinica');
  await expect.poll(() => ids(page)).toEqual([a, b].sort());
  await page.locator('#search-input').fill('');

  await abrirControlos(page);
  await page.locator('#cat-etiqueta').selectOption('infantil');
  await expect.poll(() => ids(page)).toEqual([a, c].sort());
  await expect(page.locator('.shelf-title')).toContainText('infantil');
  await semDeslizarParaOLado(page);

  // Mantém-se ao mudar de coleção: «b» é o único da segunda, e não é infantil.
  await page.evaluate(() => filtrarEstante('col:' + STATE.libs[1].id));
  await expect(page.locator('.bl-row')).toHaveCount(0);
  await expect(page.locator('.shelf-title')).toContainText('infantil');

  await page.evaluate(i => openModal(i), a);
  await page.locator('.etq-ficha .etq', { hasText: 'clínica' }).click();
  await expect(page.locator('#book-modal')).not.toHaveClass(/open/);
  await expect.poll(() => ids(page)).toEqual([a, b].sort());
  await expect(page.locator('.shelf-title')).toBeFocused();
});

test('«Etiquetar…» junta e tira em vários livros sem perder as outras etiquetas', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  const [a, b] = await etiquetar(page, [['clínica', 'antiga'], ['infantil', 'antiga']]);
  await page.locator('.bulk-toggle').click();
  await expect(page.locator('[data-action="openBulkTags"]')).toBeDisabled();
  for (const id of [a, b]) await page.locator(`.bl-row[data-id="${id}"]`).click();
  await semDeslizarParaOLado(page);
  await page.locator('[data-action="openBulkTags"]').click();
  await page.locator('#book-modal button[type="submit"]').click();
  await expect(page.locator('#toast')).toContainText('Escreve ou escolhe uma etiqueta');
  await page.locator('#bt-etiquetas').fill('para emprestar');
  await page.locator('.etq-tirar label', { hasText: 'antiga' }).click();
  await page.locator('#book-modal button[type="submit"]').click();
  await expect(page.locator('#toast')).toContainText('Etiquetas atualizadas');
  await expect(page.locator('#bulk-bar')).toHaveCount(0);
  expect(await tagsDe(page, [a, b])).toEqual([['clínica', 'para emprestar'], ['infantil', 'para emprestar']]);
});

test('«Etiquetar…»: um livro que falha continua selecionado, com aviso', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  const [a, b] = await page.evaluate(() => {
    const l = STATE.books.slice(0, 2).map(x => x.id), orig = DB.updateBook;
    DB.updateBook = (id, d) => id === l[1] ? Promise.reject(new Error('recusado')) : orig.call(DB, id, d);
    return l;
  });
  await page.locator('.bulk-toggle').click();
  for (const id of [a, b]) await page.locator(`.bl-row[data-id="${id}"]`).click();
  await page.locator('[data-action="openBulkTags"]').click();
  await page.locator('#bt-etiquetas').fill('clínica');
  await page.locator('#book-modal button[type="submit"]').click();
  await expect(page.locator('#toast')).toContainText('1 de 2 não foi alterado');
  await expect(page.locator('.bl-row.is-selected')).toHaveAttribute('data-id', b);
});

test('exportar: o CSV traz as etiquetas', async ({ page }) => {
  await entrarDemo(page);
  await etiquetar(page, [['clínica', 'infantil']]);
  const [d] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => ACOES.exportCSV({}))]);
  const linhas = readFileSync(await d.path(), 'utf8').split('\n');
  expect(linhas[0]).toContain(',Etiquetas,');
  expect(linhas.filter(l => l.includes(',"clínica, infantil",'))).toHaveLength(1);
});

test('texto malicioso numa etiqueta aparece como texto', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  const mau = `"'><img data-xss=1>`;
  const [a] = await etiquetar(page, [[mau]]);
  await page.evaluate(i => openModal(i), a);
  await expect(page.locator('.etq-ficha .etq')).toHaveText(mau);
  await page.evaluate(i => openEditModal(i), a);
  await expect(page.locator('#ed-etiquetas')).toHaveValue(mau);
  await expect(page.locator('[data-xss]')).toHaveCount(0);
});

test('com servidor: ficam gravadas na base de dados e não saem no link público', async ({ page }) => {
  await entrarServidor(page);
  const id = await page.evaluate(() => STATE.books[2].id);
  await page.evaluate(i => { openModal(i); openEditModal(i); }, id);
  await page.locator('#ed-etiquetas').fill('segredo, infantil');
  await page.locator('#ed-etiquetas').press('Enter');
  await expect(page.locator('.etq-ficha .etq')).toHaveText(['segredo', 'infantil']);
  const r = await (await fetch(`${SERVIDOR}api/collections/books/records/${id}`, { headers: { Authorization: sessao().admin } })).json();
  expect(r.tags).toEqual(['segredo', 'infantil']);

  const publico = await page.evaluate(async () => {
    const s = await DB.createShare();
    const t = await (await fetch('/api/partilha/' + s.token)).text();
    await DB.deleteShare(s.id);
    return t;
  });
  expect(publico).toContain(id);
  expect(publico).not.toContain('segredo');
  await page.evaluate(i => DB.updateBook(i, { tags: [] }), id);
});
