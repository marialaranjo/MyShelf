// Usar a app sem internet: abrir, ver as capas, e saber o que está por enviar.
import { test, expect } from '@playwright/test';
import { entrarServidor, simularInternet, vigiarErros, sessao, irPara, semDeslizarParaOLado, DEMO, SERVIDOR } from './ajuda.mjs';

const api = async (caminho, metodo = 'GET', dados) => {
  const r = await fetch(`${SERVIDOR}api/collections/${caminho}`, { method: metodo, headers: { Authorization: sessao().admin, 'Content-Type': 'application/json' }, body: dados ? JSON.stringify(dados) : undefined });
  return r.status === 204 ? null : r.json();
};
const procurar = async (coll, filtro) => (await api(`${coll}/records?filter=${encodeURIComponent(filtro)}`)).items;
const naFila = page => page.evaluate(() => outboxRead().length);
const voltarRede = async (page, context) => { await context.setOffline(false); await page.evaluate(() => window.dispatchEvent(new Event('online'))); };
const faixa = page => page.locator('#rede-faixa');

let erros;
test.beforeEach(({ page }) => { erros = vigiarErros(page); });
test.afterEach(() => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

test.describe('por enviar', () => {
  // Espera pelas leituras do arranque: uma resposta a chegar já «sem rede» fazia enviar a fila antes do tempo.
  test.beforeEach(async ({ page }) => { await simularInternet(page); await entrarServidor(page); await page.waitForLoadState('networkidle'); });

  test('a faixa e o painel mostram o que está por enviar, e descartar repõe o que estava', async ({ page, context }) => {
    await expect(faixa(page)).toBeHidden();
    const antes = await page.evaluate(() => ({ id: STATE.books[0].id, titulo: STATE.books[0].title, notas: STATE.books[0].notes || '' }));
    await context.setOffline(true);
    await expect(faixa(page)).toContainText('Sem ligação');
    await expect(page.locator('#rede-ver')).toBeHidden();
    await page.evaluate(async id => { await DB.updateBook(id, { notes: 'sem rede', rating: 3 }); await DB.updateBook(id, { lent: true, lentTo: 'Ana' }); await DB.addLoan({ book: id, who: 'Ana', returned: false }); await DB.addWish({ title: 'Desejo sem rede', status: 'desejado' }); }, antes.id);
    await expect(faixa(page)).toContainText('2 alterações por enviar');   // o livro (3 gravações) e o desejo
    await semDeslizarParaOLado(page);

    await page.locator('#rede-ver').click();
    const linhas = page.locator('#pe-lista li');
    await expect(linhas).toHaveCount(2);
    await expect(linhas.first()).toContainText(antes.titulo);
    await expect(linhas.first()).toContainText('Emprestado a Ana · Mudou: Notas, Avaliação');
    for (const quantas of [1, 0]) {
      await linhas.first().getByRole('button').click();
      await page.locator('#confirm-yes').click();
      await expect(linhas).toHaveCount(quantas);
    }
    await expect(page.locator('#pe-lista')).toContainText('Não há nada por enviar');
    expect(await page.evaluate(id => ({ notas: byId(id).notes || '', lent: !!byId(id).lent }), antes.id)).toEqual({ notas: antes.notas, lent: false });
    await voltarRede(page, context);
    await expect(faixa(page)).toBeHidden();
  });

  test('livro criado sem rede e emprestado: chega uma só vez, com o empréstimo certo, e a edição aberta não se perde', async ({ page, context }, info) => {
    const titulo = `Criado sem rede (${info.project.name})`;
    await context.setOffline(true);
    const tmp = await page.evaluate(async t => { const b = await DB.addBook({ title: t, author: 'A', status: 'nao-lido' }); await DB.addLoan({ book: b.id, who: 'Rui', returned: false }); return b.id; }, titulo);
    await voltarRede(page, context);
    await expect.poll(() => naFila(page)).toBe(0);
    await expect(faixa(page)).toBeHidden();
    const livros = await procurar('books', `title="${titulo}"`);
    expect(livros).toHaveLength(1);
    expect(await procurar('loans', `book="${livros[0].id}"`)).toHaveLength(1);
    // Um formulário aberto antes do envio ainda tem o id provisório.
    await page.evaluate(id => DB.updateBook(id, { notes: 'depois' }), tmp);
    expect((await api(`books/records/${livros[0].id}`)).notes).toBe('depois');
    for (const l of await procurar('loans', `book="${livros[0].id}"`)) await api(`loans/records/${l.id}`, 'DELETE');
    await api(`books/records/${livros[0].id}`, 'DELETE');
  });

  test('fechar a app a meio do envio não repete o que já chegou, e o que se faz entretanto não se perde', async ({ page, context }, info) => {
    const nome = i => `Envio a meio ${i} (${info.project.name})`;
    await context.setOffline(true);
    await page.evaluate(async t => { for (const x of t) await DB.addWish({ title: x, status: 'desejado' }); }, [nome(1), nome(2)]);
    // O primeiro passa; o segundo fica preso, como numa rede que cai a meio.
    let n = 0, soltar; const preso = new Promise(r => { soltar = r; });
    await page.route('**/api/collections/wishlist/records', async r => { if (r.request().method() === 'POST' && ++n === 2) { await preso; return r.abort(); } return r.continue(); });
    await voltarRede(page, context);
    await expect.poll(() => n).toBe(2);
    expect(await naFila(page), 'o que já chegou saiu logo da fila').toBe(1);
    await page.evaluate(() => outboxAdd({ coll: 'wishlist', type: 'delete', targetId: 'naoexiste000000' }));
    soltar();
    await page.evaluate(() => tentarLigar());
    await expect.poll(() => naFila(page)).toBe(0);
    for (const i of [1, 2]) {
      const l = await procurar('wishlist', `title="${nome(i)}"`);
      expect(l, nome(i)).toHaveLength(1);
      await api(`wishlist/records/${l[0].id}`, 'DELETE');
    }
  });

  test('o que o servidor recusa fica à vista, e pode-se tentar outra vez', async ({ page, context }, info) => {
    const titulo = `Recusado (${info.project.name})`;
    await context.setOffline(true);
    await page.evaluate(t => DB.addWish({ title: t, status: 'desejado' }), titulo);
    await page.route('**/api/collections/wishlist/records', r => r.request().method() === 'POST' ? r.fulfill({ status: 400, json: {} }) : r.continue());
    await voltarRede(page, context);
    await expect(faixa(page)).toContainText('1 alteração não aceite pelo servidor');
    await page.unroute('**/api/collections/wishlist/records');
    await page.locator('#rede-ver').click();
    await expect(page.locator('#pe-lista')).toContainText(titulo);
    await page.locator('[data-action="repetirRecusadas"]').click();
    await expect(faixa(page)).toBeHidden();
    await expect.poll(async () => (await procurar('wishlist', `title="${titulo}"`)).length).toBe(1);
    await api(`wishlist/records/${(await procurar('wishlist', `title="${titulo}"`))[0].id}`, 'DELETE');
  });

  test('servidor em baixo ao abrir: a app abre com a cópia; com a sessão fora de prazo, nada se perde', async ({ page }) => {
    const antes = await page.evaluate(() => STATE.books.length);
    await page.route('**/api/**', r => r.fulfill({ status: 503, body: '' }));
    await page.reload();
    await expect(page.locator('#login-gate')).toBeHidden();
    await expect(faixa(page)).toContainText('Sem ligação');
    expect(await page.evaluate(() => STATE.books.length)).toBe(antes);
    await page.evaluate(() => DB.addWish({ title: 'Feito com a sessão fora de prazo', status: 'desejado' }));
    // O servidor volta, mas já não aceita a sessão.
    const pedidos = [];
    await page.unroute('**/api/**');
    await page.route('**/api/collections/**', r => { pedidos.push(r.request().url()); return r.request().url().includes('auth-refresh') ? r.fulfill({ status: 401, json: {} }) : r.continue(); });
    const chaves = await page.evaluate(() => [offKey('outbox'), offKey('cache_books')]);
    await page.evaluate(() => tentarLigar());
    await expect(page.locator('#login-gate')).toBeVisible();
    expect(pedidos.filter(u => !/auth-refresh|auth-methods/.test(u)), 'nada se lê nem se grava sem sessão').toEqual([]);
    expect(await page.evaluate(k => k.map(x => offRead(x).length), chaves)).toEqual([1, antes]);
  });
});

test.describe('com o service worker', () => {
  test.use({ serviceWorkers: 'allow' });
  // No WebKit do Playwright, os pedidos do service worker não passam pela simulação de rede.
  test.skip(({ browserName }) => browserName !== 'chromium', 'só no Chromium');

  test('sem rede, a app abre e mostra as capas, também as que nunca apareceram no ecrã', async ({ page, context }) => {
    // Duas capas de «outro site» (outra porta): uma num livro, outra num desejo que não se chega a abrir.
    const capa = i => `${DEMO}icon.svg?capa=${i}`;
    await entrarServidor(page);
    const ids = await page.evaluate(async ([a, b]) => { await DB.updateBook(STATE.books[0].id, { cover: a }); return [STATE.books[0].id, (await DB.addWish({ title: 'Com capa', cover: b, status: 'desejado' })).id]; }, [capa(1), capa(2)]);
    const guardadas = () => page.evaluate(async () => (await (await caches.open('biblio-capas')).keys()).map(r => r.url).sort());
    await expect.poll(guardadas, { timeout: 20_000 }).toEqual([capa(1), capa(2)]);

    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.books.length > 0);
    await expect(page.locator('#login-gate')).toBeHidden();
    await expect(faixa(page)).toContainText('Sem ligação');
    await irPara(page, 'catalogo');
    await page.evaluate(() => setCatalogView('quadro'));
    const img = page.locator(`img[src="${capa(1)}"]`).first();
    await expect.poll(() => img.evaluate(i => i.complete && i.naturalWidth > 0)).toBe(true);
    expect(await page.evaluate(u => new Promise(r => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = u; }), capa(2))).toBe(true);

    // Voltar a ligar: um livro sem capa deixa de a ter guardada; terminar a sessão apaga as outras.
    await context.setOffline(false);
    await page.evaluate(() => tentarLigar());
    await expect(faixa(page)).toBeHidden();
    await page.evaluate(async ([l, d]) => { await DB.updateBook(l, { cover: '' }); afterSave(); }, ids);
    await expect.poll(guardadas, { timeout: 20_000 }).toEqual([capa(2)]);
    await page.evaluate(id => DB.deleteWish(id), ids[1]);
    await page.evaluate(() => apagarCapas());
    expect(await page.evaluate(() => caches.has('biblio-capas'))).toBe(false);
  });
});
