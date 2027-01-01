// Estado «Desisti»: livros deixados a meio. Não contam como lidos nem ficam em «Para ler».
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { entrarDemo, entrarServidor, irPara, simularInternet, vigiarErros, semDeslizarParaOLado, sessao, SERVIDOR } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => { erros = vigiarErros(page); await simularInternet(page); });
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

const lista = page => page.evaluate(() => setCatalogView('lista'));
const mudar = (page, id, dados) => page.evaluate(async ([i, d]) => { await DB.updateBook(i, d); await refresh(); }, [id, dados]);
const primeiro = page => page.evaluate(() => STATE.books[0].id);

test('editar: marca «Desisti», a ficha diz em que página ficou e o filtro encontra-o', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  const id = await primeiro(page);
  await mudar(page, id, { status: 'a-ler', pagesTotal: 300, pagesRead: 90 });
  await page.evaluate(i => { openModal(i); openEditModal(i); }, id);
  await page.locator('#ed-status').selectOption({ label: 'Desisti' });
  await page.locator('#ed-title').press('Enter');
  await expect(page.locator('.modal-badge')).toHaveText('Desisti');
  await expect(page.locator('.modal-progress')).toContainText('Onde ficou');
  await expect(page.locator('.modal-progress')).toContainText('90 / 300');
  await expect(page.locator('.reading-cta')).toHaveCount(0);   // já não se está a ler
  await page.keyboard.press('Escape');

  await page.locator('.filter-bar .fchip', { hasText: 'Desisti' }).click();
  await expect(page.locator('.bl-row')).toHaveCount(1);
  await expect(page.locator(`.bl-row[data-id="${id}"] .bl-st`)).toHaveText('Desisti');
  await semDeslizarParaOLado(page);
  await page.locator('.filter-bar .fchip', { hasText: 'Para ler' }).click();
  await expect(page.locator(`.bl-row[data-id="${id}"]`)).toHaveCount(0);

  // Voltar a editar não perde o estado.
  await page.evaluate(i => { openModal(i); openEditModal(i); }, id);
  await expect(page.locator('#ed-status')).toHaveValue('desisti');
});

test('vários de uma vez: «Mudar estado…» tem «Desisti»', async ({ page }) => {
  await entrarDemo(page);
  await lista(page);
  const dois = await page.evaluate(() => STATE.books.slice(0, 2).map(b => b.id));
  await page.locator('.bulk-toggle').click();
  for (const id of dois) await page.locator(`.bl-row[data-id="${id}"]`).click();
  await page.locator('#bulk-status').selectOption({ label: 'Desisti' });
  await page.locator('[data-action="applyBulkStatus"]').click();
  await expect(page.locator('#toast')).toContainText('Estado atualizado');
  expect(await page.evaluate(l => l.map(i => byId(i).status), dois)).toEqual(['desisti', 'desisti']);
});

test('Resumo: conta à parte, só soma as páginas lidas e não entra no desafio', async ({ page }) => {
  await entrarDemo(page);
  const id = await primeiro(page);
  const barra = nome => page.locator('.bar-row', { has: page.locator('.bar-lbl', { hasText: new RegExp(`^${nome}$`) }) }).locator('.bar-val');
  const paginas = () => page.locator('.note-metrics .nm-num').nth(1).innerText().then(t => Number(t.replace(/\D/g, '')));
  await page.evaluate(() => localStorage.setItem('readingGoal', '10'));
  await mudar(page, id, { status: 'lido', finishedAt: new Date().toISOString(), pagesTotal: 300, pagesRead: 90 });
  await irPara(page, 'stats');
  const lidos = Number(await barra('Lidos').innerText()), paraLer = await barra('Para ler').innerText();
  const antes = await paginas(), desafio = Number(await page.locator('.goal-num .nm-num').innerText());
  await expect(barra('Desisti')).toHaveText('0');

  await mudar(page, id, { status: 'desisti' });
  await expect(barra('Desisti')).toHaveText('1');
  await expect(barra('Lidos')).toHaveText(String(lidos - 1));
  await expect(barra('Para ler')).toHaveText(paraLer);
  expect(await paginas()).toBe(antes - 210);
  await expect(page.locator('.goal-num .nm-num')).toHaveText(String(desafio - 1));
});

test('exportar: o CSV diz «Desisti»', async ({ page }) => {
  await entrarDemo(page);
  await mudar(page, await primeiro(page), { status: 'desisti' });
  const [d] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => ACOES.exportCSV({}))]);
  expect(readFileSync(await d.path(), 'utf8').split('\n').filter(l => l.includes(',Desisti,'))).toHaveLength(1);
});

test('Goodreads: traz os «did not finish» e não desfaz um «Desisti» nem um «Lido»', async ({ page }) => {
  await entrarDemo(page);
  const [a, b, c] = await page.evaluate(async () => {
    const l = STATE.books.slice(0, 3);
    for (const [i, status] of ['desisti', 'lido', 'a-ler'].entries()) await DB.updateBook(l[i].id, { title: ['Romance azul', 'Manual de jardinagem', 'Viagem ao norte'][i], author: 'Ana Autora', isbn: '', status });
    await loadAll();
    return l.map(x => x.id);
  });
  const csv = ['Title,Author,ISBN,ISBN13,My Rating,Number of Pages,Date Read,Date Added,Exclusive Shelf',
    'Romance azul,Ana Autora,,,0,,,,currently-reading',
    'Manual de jardinagem,Ana Autora,,,0,,,,did-not-finish',
    'Viagem ao norte,Ana Autora,,,0,,,,did-not-finish',
    'Um livro deixado a meio,Rui Escritor,,,0,,,,dnf'].join('\n');
  await page.evaluate(() => openImport());
  await page.locator('#ext-csv').setInputFiles({ name: 'goodreads.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.locator('#ext-go').click();
  await expect(page.locator('#toast')).toContainText('Importação feita: 2 alterações');
  expect(await page.evaluate(() => STATE.books.find(x => x.title === 'Um livro deixado a meio')?.status)).toBe('desisti');
  expect(await page.evaluate(l => l.map(i => byId(i).status), [a, b, c])).toEqual(['desisti', 'lido', 'desisti']);
});

test('com servidor: fica gravado e o link público não diz «Por ler»', async ({ page }) => {
  await entrarServidor(page);
  const id = await page.evaluate(() => STATE.books[2].id);
  await page.evaluate(i => { openModal(i); openEditModal(i); }, id);
  await page.locator('#ed-status').selectOption('desisti');
  await page.locator('#ed-title').press('Enter');
  await expect(page.locator('.modal-badge')).toHaveText('Desisti');
  const r = await (await fetch(`${SERVIDOR}api/collections/books/records/${id}`, { headers: { Authorization: sessao().admin } })).json();
  expect(r.status).toBe('desisti');
  const publico = await page.evaluate(async i => {
    const s = await DB.createShare(), d = await fetchPublicShare(s.token);
    await DB.deleteShare(s.id);
    return publicShareHtml(d.books.filter(b => b.id === i), d.libs);
  }, id);
  expect(publico).toContain('Desisti');
  await page.evaluate(i => DB.updateBook(i, { status: 'nao-lido' }), id);
});
