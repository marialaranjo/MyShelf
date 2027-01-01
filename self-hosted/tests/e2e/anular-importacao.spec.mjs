// Anular uma importação: os livros novos saem, os que já lá estavam voltam ao que eram, e
// nada do que se escreveu depois se perde sem se pedir.
import { test, expect } from '@playwright/test';
import { entrarDemo, entrarServidor, simularInternet, vigiarErros, semDeslizarParaOLado, sessao, SERVIDOR } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => { erros = vigiarErros(page); await simularInternet(page); });
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

const CAB = 'Title,Author,ISBN,ISBN13,My Rating,Number of Pages,Date Read,Date Added,Exclusive Shelf';
// Abre «Importar», escolhe o ficheiro e confirma.
async function importar(page, linhas) {
  await page.evaluate(() => openImport());
  await page.locator('#ext-csv').setInputFiles({ name: 'goodreads.csv', mimeType: 'text/csv', buffer: Buffer.from([CAB, ...linhas].join('\n')) });
  await page.locator('#ext-go').click();
  await expect(page.locator('#book-modal')).not.toHaveClass(/open/);
}
const abrirAnular = async page => {
  await page.evaluate(() => openImport());
  await page.locator('[data-action="openUndoImport"]').first().click();
  await expect(page.locator('#undo-go')).toBeVisible();
};
const anular = async page => {
  await page.locator('#undo-go').click();
  await expect(page.locator('#book-modal')).not.toHaveClass(/open/);
};
const titulos = page => page.evaluate(() => STATE.books.map(b => b.title));
// Um livro que já estava no catálogo e que a importação vai completar.
const prepararLivro = (page, dados = {}) => page.evaluate(async d => {
  const id = STATE.books[0].id;
  await DB.updateBook(id, { title: 'Livro que já tinha', author: 'Ana Autora', isbn: '', status: 'nao-lido', rating: 0, finishedAt: '', pagesTotal: 0, notes: 'as minhas notas', ...d });
  return id;
}, dados);
const JA_TINHA = 'Livro que já tinha,Ana Autora,,9789720000017,5,210,2025/02/10,,read';

test('os livros e desejos novos saem, e o livro que já existia volta ao que era', async ({ page }) => {
  await entrarDemo(page);
  const id = await prepararLivro(page);
  const retrato = () => page.evaluate(i => ({ livros: STATE.books.map(b => b.id).sort(), desejos: STATE.wish.map(w => w.id).sort(),
    b: (({ status, rating, finishedAt, pagesTotal, isbn, notes }) => [status, rating || 0, finishedAt || '', pagesTotal || 0, isbn || '', notes])(byId(i)) }), id);
  const antes = await retrato();
  await page.evaluate(() => openImport());
  await expect(page.locator('[data-action="openUndoImport"]')).toHaveCount(0);   // nada para anular
  await importar(page, [JA_TINHA, 'Novo um,Rui Escritor,,,4,,,,read', 'Novo dois,Rui Escritor,,,0,,,,currently-reading', 'Desejo novo,Rui Escritor,,,0,,,,to-read']);
  expect(await page.evaluate(i => byId(i).status, id)).toBe('lido');
  expect(await titulos(page)).toEqual(expect.arrayContaining(['Novo um', 'Novo dois']));

  await page.reload();   // também depois de fechar e voltar a abrir a app
  if (await page.locator('#g-btn').isVisible()) await page.locator('#g-btn').click();
  await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.books.length > 0);
  await abrirAnular(page);
  await expect(page.locator('#modal-body')).toContainText('2 livros novos saem do catálogo');
  await expect(page.locator('#modal-body')).toContainText('1 desejo sai da Wishlist');
  await expect(page.locator('#modal-body')).toContainText('1 livro que já tinhas volta ao que era');
  await expect(page.locator('[name="undo-mexidos"]')).toHaveCount(0);
  await semDeslizarParaOLado(page);
  await anular(page);
  await expect(page.locator('#toast')).toContainText('Importação anulada');
  expect(await retrato()).toEqual(antes);

  await page.evaluate(() => openImport());
  await expect(page.locator('[data-action="openUndoImport"]')).toHaveCount(0);   // já foi anulada
});

for (const escolha of ['ficam', 'saem']) {
  test(`um livro novo em que se mexeu depois: a app avisa, e ${escolha === 'ficam' ? 'por omissão fica' : 'sai se se pedir'}`, async ({ page }) => {
    await entrarDemo(page);
    await importar(page, ['Novo um,Rui Escritor,,,0,,,,to-read', 'Novo dois,Rui Escritor,,,0,,,,read', 'Novo três,Rui Escritor,,,0,,,,read']);
    await page.evaluate(async () => {
      await DB.updateBook(STATE.books.find(b => b.title === 'Novo dois').id, { notes: 'escrito depois' });
      await DB.updateWish(STATE.wish.find(w => w.title === 'Novo um').id, { notes: 'loja da esquina' });
    });
    await abrirAnular(page);
    await expect(page.locator('#modal-body')).toContainText('1 livro novo sai do catálogo');
    await expect(page.locator('#modal-body')).toContainText('Mexeste depois em 2');
    await expect(page.locator('[name="undo-mexidos"][value="ficam"]')).toBeChecked();
    await page.locator(`[name="undo-mexidos"][value="${escolha}"]`).check();
    await anular(page);
    const t = await titulos(page);
    expect(t).not.toContain('Novo três');
    expect(t.includes('Novo dois')).toBe(escolha === 'ficam');
    expect(await page.evaluate(() => STATE.wish.some(w => w.title === 'Novo um'))).toBe(escolha === 'ficam');
  });
}

test('um livro novo que já foi emprestado e devolvido conta como mexido', async ({ page }) => {
  await entrarDemo(page);
  await importar(page, ['Novo emprestado,Rui Escritor,,,0,,,,read']);
  await page.evaluate(async () => {
    const id = STATE.books.find(b => b.title === 'Novo emprestado').id;
    await DB.addLoan({ book: id, bookTitle: 'Novo emprestado', person: 'Rui', returned: true });
  });
  await abrirAnular(page);
  await expect(page.locator('#modal-body')).toContainText('Mexeste depois em 1');
});

test('num livro que já existia, o que se mudou depois fica e o resto volta', async ({ page }) => {
  await entrarDemo(page);
  const id = await prepararLivro(page);
  await importar(page, [JA_TINHA]);
  await page.evaluate(i => DB.updateBook(i, { rating: 2, notes: 'notas novas' }), id);
  await abrirAnular(page);
  await expect(page.locator('#modal-body')).toContainText('avaliação');
  await anular(page);
  const b = await page.evaluate(i => byId(i), id);
  expect([b.rating, b.notes, b.status, b.isbn || '', b.pagesTotal || 0]).toEqual([2, 'notas novas', 'nao-lido', '', 0]);
});

test('lista de ISBNs: anular tira o livro novo e o exemplar somado a um que já existia', async ({ page }) => {
  await simularInternet(page, { olPesquisa: { docs: [{ title: 'Livro por ISBN' }] } });
  await entrarDemo(page);
  const id = await page.evaluate(async () => { const i = STATE.books[0].id; await DB.updateBook(i, { isbn: '9789720000031', quantity: 1 }); return i; });
  const n = await page.evaluate(() => STATE.books.length);
  await page.evaluate(() => openImport());
  await page.locator('#batch-isbns').fill('9789720000024\n9789720000031');
  await page.locator('[data-action="runImport"]').click();
  await expect(page.locator('#toast')).toContainText('Importados: 2');
  expect(await page.evaluate(i => [STATE.books.length, byId(i).quantity], id)).toEqual([n + 1, 2]);
  await abrirAnular(page);
  await anular(page);
  expect(await page.evaluate(i => [STATE.books.length, byId(i).quantity], id)).toEqual([n, 1]);
});

test('o mesmo livro duas vezes no ficheiro não parece mexido', async ({ page }) => {
  await entrarDemo(page);
  const n = await page.evaluate(() => STATE.books.length);
  await importar(page, ['Repetido,Rui Escritor,,9789720000048,0,,,,read', 'Repetido,Rui Escritor,,9789720000048,0,,,,read']);
  expect(await page.evaluate(() => STATE.books.find(b => b.title === 'Repetido').quantity)).toBe(2);
  await abrirAnular(page);
  await expect(page.locator('[name="undo-mexidos"]')).toHaveCount(0);
  await anular(page);
  expect(await page.evaluate(() => STATE.books.length)).toBe(n);
});

test('lista colada na Wishlist: também se anula', async ({ page }) => {
  await entrarDemo(page);
  const n = await page.evaluate(() => STATE.wish.length);
  await page.evaluate(() => ACOES.gotoWishImport({}));
  await page.locator('#wish-import-text').fill('Desejo colado — Rui Escritor\nOutro desejo colado');
  await page.locator('#wish-import-btn').click();
  await expect.poll(() => page.evaluate(() => STATE.wish.length)).toBe(n + 2);
  await expect(page.locator('#toast')).toContainText('afixados');
  await abrirAnular(page);
  await expect(page.locator('#modal-body')).toContainText('2 desejos saem da Wishlist');
  await anular(page);
  expect(await page.evaluate(() => STATE.wish.length)).toBe(n);
});

test('se um livro não sai, a app avisa e pode-se tentar outra vez', async ({ page }) => {
  await entrarDemo(page);
  await importar(page, ['Novo um,Rui Escritor,,,0,,,,read', 'Novo dois,Rui Escritor,,,0,,,,read']);
  await page.evaluate(() => {
    const alvo = STATE.books.find(b => b.title === 'Novo dois').id, orig = DB.deleteBook;
    DB.deleteBook = i => i === alvo ? Promise.reject(new Error('recusado')) : orig.call(DB, i);
    window.voltarAoNormal = () => { DB.deleteBook = orig; };
  });
  await abrirAnular(page);
  await anular(page);
  await expect(page.locator('#toast')).toContainText('1 alteração falhou');
  expect(await titulos(page)).toContain('Novo dois');
  await page.evaluate(() => window.voltarAoNormal());
  await abrirAnular(page);
  await anular(page);
  expect(await titulos(page)).not.toContain('Novo dois');
});

test('títulos maliciosos aparecem como texto', async ({ page }) => {
  await entrarDemo(page);
  await importar(page, ['<img data-xss=1>,Rui Escritor,,,0,,,,read']);
  await abrirAnular(page);
  await expect(page.locator('#modal-body')).toContainText('<img data-xss=1>');
  await expect(page.locator('[data-xss]')).toHaveCount(0);
});

const noServidor = async id => (await fetch(`${SERVIDOR}api/collections/books/records/${id}`, { headers: { Authorization: sessao().admin } }));

test('com servidor: anula na base de dados, e deteta o que se mudou noutro aparelho', async ({ page }, info) => {
  await entrarServidor(page);
  const [a, b] = [`Servidor um ${info.project.name}`, `Servidor dois ${info.project.name}`];
  const id = await prepararLivro(page);
  await importar(page, [JA_TINHA, `${a},Rui Escritor,,,4,,2025/01/02,,read`, `${b},Rui Escritor,,,0,,,,read`]);
  const [ia, ib] = await page.evaluate(l => l.map(t => STATE.books.find(x => x.title === t).id), [a, b]);
  expect((await (await noServidor(id)).json()).status).toBe('lido');
  await fetch(`${SERVIDOR}api/collections/books/records/${ib}`, { method: 'PATCH', headers: { Authorization: sessao().admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ notes: 'no telemóvel' }) });
  await abrirAnular(page);
  await expect(page.locator('#modal-body')).toContainText('Mexeste depois em 1');
  await anular(page);
  expect((await noServidor(ia)).status).toBe(404);
  expect((await noServidor(ib)).status).toBe(200);
  const r = await (await noServidor(id)).json();
  expect([r.status, r.rating, r.finishedAt, r.pagesTotal, r.isbn, r.notes]).toEqual(['nao-lido', 0, '', 0, '', 'as minhas notas']);
  await page.evaluate(i => DB.deleteBook(i), ib);
});

test('importar sem rede e anular depois de a rede voltar', async ({ page, context }, info) => {
  await entrarServidor(page);
  const t = `Sem rede ${info.project.name}`;
  await page.evaluate(() => openImport());
  await page.locator('#ext-csv').setInputFiles({ name: 'g.csv', mimeType: 'text/csv', buffer: Buffer.from(`${CAB}\n${t},Rui Escritor,,,3,,2025/01/02,,read`) });
  await context.setOffline(true);
  await page.locator('#ext-go').click();
  await expect(page.locator('#book-modal')).not.toHaveClass(/open/);
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => page.evaluate(x => { const b = STATE.books.find(y => y.title === x); return !!b && !isTempId(b.id); }, t), { timeout: 15_000 }).toBe(true);
  const id = await page.evaluate(x => STATE.books.find(b => b.title === x).id, t);
  await abrirAnular(page);
  await expect(page.locator('#modal-body')).toContainText('1 livro novo sai do catálogo');
  await expect(page.locator('[name="undo-mexidos"]')).toHaveCount(0);
  await anular(page);
  expect((await noServidor(id)).status).toBe(404);
});
