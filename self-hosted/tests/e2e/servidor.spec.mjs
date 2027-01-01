// Fluxos que só existem com o servidor a sério (PocketBase de teste, ver servidor/).
import { test, expect } from '@playwright/test';
import { entrarServidor, irPara, simularInternet, vigiarErros, sessao, SERVIDOR } from './ajuda.mjs';
import { DESEJOS } from '../servidor/preparar.mjs';

let erros;
test.beforeEach(async ({ page }) => {
  erros = vigiarErros(page);
  await simularInternet(page);
  await entrarServidor(page);
});
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

test(`mostra todos os ${DESEJOS} desejos, não só os primeiros 500 (#37)`, async ({ page }) => {
  const r = await page.evaluate(() => ({ total: STATE.wish.length, unicos: new Set(STATE.wish.map(w => w.id)).size }));
  expect(r.total).toBeGreaterThanOrEqual(DESEJOS);
  expect(r.unicos).toBe(r.total);
  await irPara(page, 'wishlist');
  await expect(page.locator('.wish-check, .note-wish').first()).toBeAttached();
});

test('sem rede: a alteração fica na fila e é enviada quando a rede volta (#24)', async ({ page, context }, info) => {
  const titulo = `Editado sem rede (${info.project.name})`;
  const id = await page.evaluate(() => STATE.books[0].id);

  await context.setOffline(true);
  await page.evaluate(async ([i, t]) => { await DB.updateBook(i, { title: t }); }, [id, titulo]);
  const naFila = await page.evaluate(() => {
    const k = Object.keys(localStorage).find(x => x.endsWith('_outbox'));
    return k ? JSON.parse(localStorage.getItem(k)).length : 0;
  });
  expect(naFila, 'a alteração deve ficar na fila').toBeGreaterThan(0);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => {
    const r = await fetch(`${SERVIDOR}api/collections/books/records/${id}`, { headers: { Authorization: sessao().admin } });
    return (await r.json()).title;
  }, { timeout: 15_000 }).toBe(titulo);
});

test('o ISBN de um desejo fica guardado no servidor, ao adicionar e ao editar', async ({ page }, info) => {
  const titulo = `Desejo com ISBN (${info.project.name})`;
  const id = await page.evaluate(async t => (await DB.addWish({ title: t, isbn: '9789722107501', status: 'desejado' })).id, titulo);
  const lerIsbn = async () => {
    const r = await fetch(`${SERVIDOR}api/collections/wishlist/records/${id}`, { headers: { Authorization: sessao().admin } });
    return (await r.json()).isbn;
  };
  expect(await lerIsbn()).toBe('9789722107501');
  await page.evaluate(async i => { await DB.updateWish(i, { isbn: '9789720000024' }); }, id);
  expect(await lerIsbn()).toBe('9789720000024');
  // E volta a aparecer na app depois de recarregar.
  await page.evaluate(() => loadAll());
  expect(await page.evaluate(i => STATE.wish.find(w => w.id === i)?.isbn, id)).toBe('9789720000024');
  await page.evaluate(async i => { await DB.deleteWish(i); }, id);
});

// ── Conflitos e erros (PR 7) ─────────────────────────────────────────────────
// «Outro aparelho» = uma alteração feita diretamente no servidor enquanto esta página está sem rede.
const noServidor = async (id, dados) => {
  const r = await fetch(`${SERVIDOR}api/collections/books/records/${id}`, {
    method: dados ? 'PATCH' : 'GET', headers: { Authorization: sessao().admin, 'Content-Type': 'application/json' },
    body: dados ? JSON.stringify(dados) : undefined });
  return r.json();
};
const filaVazia = page => page.evaluate(() => { const k = Object.keys(localStorage).find(x => x.endsWith('_outbox')); return !k || JSON.parse(localStorage.getItem(k)).length === 0; });
// A página fica sem rede até voltarRede(): se a rede voltasse antes da alteração do «outro
// aparelho», o browser enviava logo a fila e não havia conflito (corrida vista no iPhone).
async function editarSemRede(page, context, id, dados) {
  await context.setOffline(true);
  await page.evaluate(async ([i, d]) => { await DB.updateBook(i, d); }, [id, dados]);
}
const voltarRede = async (page, context) => {
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
};

for (const escolha of ['deste', 'outro']) {
  test(`conflito: o mesmo campo mudado nos dois aparelhos gera uma pergunta (fica a do ${escolha} aparelho)`, async ({ page, context }, info) => {
    const id = await page.evaluate(() => STATE.books[1].id);
    const aqui = `Aqui sem rede (${info.project.name} ${escolha})`, outro = `No outro aparelho (${info.project.name} ${escolha})`;
    await editarSemRede(page, context, id, { title: aqui });
    await noServidor(id, { title: outro });
    await voltarRede(page, context);

    const caixa = page.locator('#confirm-dlg');
    await expect(caixa).toBeVisible();
    await expect(caixa).toContainText('alterado noutro aparelho');
    await expect(caixa).toContainText(aqui);
    await expect(caixa).toContainText(outro);
    await page.locator(escolha === 'deste' ? '#confirm-yes' : '#confirm-no').click();

    await expect.poll(async () => (await noServidor(id)).title, { timeout: 15_000 }).toBe(escolha === 'deste' ? aqui : outro);
    await expect.poll(() => filaVazia(page)).toBe(true);
  });
}

test('sem conflito: campos diferentes mudados nos dois aparelhos juntam-se sem pergunta', async ({ page, context }, info) => {
  const id = await page.evaluate(() => STATE.books[2].id);
  const titulo = `Título sem rede (${info.project.name})`, notas = `Notas do outro aparelho (${info.project.name})`;
  await editarSemRede(page, context, id, { title: titulo });
  await noServidor(id, { notes: notas });
  await voltarRede(page, context);
  await expect.poll(async () => { const r = await noServidor(id); return [r.title, r.notes]; }, { timeout: 15_000 }).toEqual([titulo, notas]);
  await expect(page.locator('#confirm-dlg')).toBeHidden();
});

test('erros: o servidor a recusar não vai para a fila; o servidor em baixo (503) vai', async ({ page, context }) => {
  const id = await page.evaluate(() => STATE.books[0].id);
  // 400: quantidade 0 é recusada pela validação do PocketBase (mínimo 1).
  const recusado = await page.evaluate(async i => { try { await DB.updateBook(i, { quantity: 0 }); return 'gravou'; } catch (e) { return e.name; } }, id);
  expect(recusado).toBe('PBError');
  expect(await filaVazia(page)).toBe(true);
  await expect(page.locator('#toast')).toContainText('o servidor recusou (erro 400)');

  // 503: o Nginx não chega ao PocketBase. É temporário: fica na fila.
  await page.route(`**/api/collections/books/records/${id}`, r => r.request().method() === 'PATCH' ? r.fulfill({ status: 503, body: '' }) : r.continue());
  await page.evaluate(async i => { await DB.updateBook(i, { notes: 'em fila' }); }, id);
  expect(await filaVazia(page)).toBe(false);
  await page.unroute(`**/api/collections/books/records/${id}`);
  await voltarRede(page, context);
  await expect.poll(async () => (await noServidor(id)).notes, { timeout: 15_000 }).toBe('em fila');
});

// ── Gravar sem recarregar (PR 8) ─────────────────────────────────────────────
// Antes, cada gravação era seguida de uma leitura das cinco coleções (com 1200 desejos,
// são várias páginas). Agora só vai ao servidor o pedido da própria gravação.
function contarPedidos(page) {
  const pedidos = [];
  const ouvir = r => { if (r.url().includes('/api/collections/')) pedidos.push(`${r.method()} ${new URL(r.url()).pathname}`); };
  page.on('request', ouvir);
  return { pedidos, parar: () => page.off('request', ouvir) };
}

test('editar um livro na ficha faz 1 pedido ao servidor e a lista fica certa', async ({ page }, info) => {
  const titulo = `Editado com 1 pedido (${info.project.name})`;
  await irPara(page, 'catalogo');
  await page.evaluate(() => setCatalogView('lista'));
  await page.locator('.bl-row').first().click();
  await page.locator('#book-modal [data-action="openEditModal"]').click();
  await page.locator('#ed-title').fill(titulo);
  const c = contarPedidos(page);
  await page.locator('#ed-title').press('Enter');
  await expect(page.locator('#book-modal')).toContainText(titulo);
  await page.waitForTimeout(500);
  c.parar();
  expect(c.pedidos).toEqual([expect.stringMatching(/^PATCH \/api\/collections\/books\/records\//)]);
  await page.keyboard.press('Escape');
  await expect(page.locator('.bl-t', { hasText: titulo })).toHaveCount(1);
});

test('avançar um desejo faz 1 pedido ao servidor, mesmo com 1200 desejos', async ({ page }, info) => {
  const titulo = `Desejo a avançar (${info.project.name})`;
  const id = await page.evaluate(async t => (await DB.addWish({ title: t, status: 'desejado' })).id, titulo);
  expect(await page.evaluate(i => STATE.wish.some(w => w.id === i), id), 'o desejo novo entra logo na lista').toBe(true);
  await irPara(page, 'wishlist');
  await page.waitForLoadState('networkidle');   // a leitura inicial (várias páginas) já acabou
  const c = contarPedidos(page);
  await page.locator(`.note-wish[data-wish-id="${id}"] [data-action="advanceWish"]`).click();
  await expect(page.locator(`.note-wish[data-wish-id="${id}"]`)).toBeVisible();   // passou para «Comprados»
  await page.waitForTimeout(500);
  c.parar();
  expect(c.pedidos).toEqual([`PATCH /api/collections/wishlist/records/${id}`]);
  expect(await page.evaluate(i => STATE.wish.find(w => w.id === i).status, id)).toBe('comprado');
  await page.evaluate(async i => { await DB.deleteWish(i); }, id);
  expect(await page.evaluate(i => STATE.wish.some(w => w.id === i), id), 'apagado sai logo da lista').toBe(false);
});
