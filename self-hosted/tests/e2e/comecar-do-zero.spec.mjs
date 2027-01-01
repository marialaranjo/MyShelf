// «Começar do zero»: sai tudo o que é desta conta, nada do que é das outras, e o que estava
// por enviar neste aparelho não volta a criar livros. Usa uma conta só para isto.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { simularInternet, vigiarErros, semDeslizarParaOLado, sessao, SERVIDOR } from './ajuda.mjs';

const COLECOES = ['books', 'wishlist', 'loans', 'libraries', 'shares', 'reading_sessions'];
const pedir = async (metodo, caminho, corpo, token = sessao().admin) => {
  const r = await fetch(`${SERVIDOR}api/collections/${caminho}`, { method: metodo, headers: { Authorization: token, 'Content-Type': 'application/json' }, body: corpo && JSON.stringify(corpo) });
  if (!r.ok) throw new Error(`${metodo} ${caminho} → ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};
const quantos = async (coll, dono) => (await pedir('GET', `${coll}/records?perPage=1&filter=${encodeURIComponent(`owner="${dono}"`)}`)).totalItems;
const todos = dono => Promise.all(COLECOES.map(c => quantos(c, dono)));

let erros, eu;
test.beforeEach(async ({ page }, info) => {
  erros = vigiarErros(page); await simularInternet(page);
  const email = `zero-${info.project.name}-${Date.now()}@teste.local`, password = 'Teste-zero-12345';
  await pedir('POST', 'invites/records', { email });
  const u = await pedir('POST', 'users/records', { email, password, passwordConfirm: password, name: 'Zero', readingGoal: 12 });
  const lib = await pedir('POST', 'libraries/records', { name: 'Casa', owner: u.id });
  for (const t of ['Um', 'Dois', 'Três']) {
    const b = await pedir('POST', 'books/records', { title: `Zero ${t}`, owner: u.id, status: 'lido', quantity: 1, library: lib.id });
    if (t !== 'Um') continue;
    await pedir('POST', 'loans/records', { book: b.id, who: 'Ana', owner: u.id });
    await pedir('POST', 'reading_sessions/records', { book: b.id, date: new Date().toISOString(), duration: 60000, pagesStart: 0, pagesEnd: 10, owner: u.id });
  }
  await pedir('POST', 'wishlist/records', { title: 'Desejo zero', owner: u.id, status: 'desejado' });
  await pedir('POST', 'shares/records', { token: crypto.randomUUID(), active: true, owner: u.id });
  eu = await pedir('POST', 'users/auth-with-password', { identity: email, password });
  await page.addInitScript(([token, record]) => {
    if (sessionStorage.getItem('sessao-posta')) return;
    localStorage.setItem('pb_auth_token', token); localStorage.setItem('pb_auth_user', JSON.stringify(record));
    localStorage.setItem('ambiente', 'noturna'); sessionStorage.setItem('sessao-posta', '1');
  }, [eu.token, eu.record]);
  await page.goto(SERVIDOR);
  await page.waitForFunction(() => typeof usePocketBase !== 'undefined' && usePocketBase === true && STATE.books.length === 3, null, { timeout: 20_000 });
});
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

const abrir = async page => {
  await page.locator('#top-reader').click();
  await page.locator('[data-action="openComecarDoZero"]').click();
  await expect(page.locator('#zero-go')).toBeVisible();
};

test('apaga tudo desta conta, descarrega antes o ficheiro e não toca nas outras pessoas', async ({ page }) => {
  const outra = sessao().record.id, antes = await todos(outra);
  await abrir(page);
  await expect(page.locator('#modal-body')).toContainText('1 empréstimo, 1 sessão de leitura, 3 livros, 1 desejo, 1 coleção, 1 link público');
  await semDeslizarParaOLado(page);
  await expect(page.locator('#zero-go')).toBeDisabled();
  await page.locator('#zero-palavra').fill('apaga');
  await expect(page.locator('#zero-go')).toBeDisabled();
  await page.locator('#zero-palavra').fill('apagar');
  const ficheiro = page.waitForEvent('download');
  await page.locator('#zero-go').click();
  const copia = JSON.parse(readFileSync(await (await ficheiro).path(), 'utf8'));
  expect([copia.books.length, copia.wish.length, copia.loans.length, copia.libs.length, copia.sessions.length, copia.readingGoal]).toEqual([3, 1, 1, 1, 1, 12]);
  await expect(page.locator('#toast')).toContainText('A tua conta está a zero');
  expect(await todos(eu.record.id)).toEqual([0, 0, 0, 0, 0, 0]);
  expect(await todos(outra)).toEqual(antes);
  expect((await pedir('GET', `users/records/${eu.record.id}`)).readingGoal).toBe(0);
  expect(await page.evaluate(() => [STATE.books, STATE.wish, STATE.loans, STATE.libs, STATE.sessions].map(l => l.length))).toEqual([0, 0, 0, 0, 0]);
  expect(await page.evaluate(() => [localStorage.getItem('ambiente'), !!localStorage.getItem('pb_auth_token')])).toEqual(['noturna', true]);
  await page.reload();   // continua dentro, e a zero
  await page.waitForFunction(() => typeof usePocketBase !== 'undefined' && usePocketBase === true && !!lastSessionRefresh);
  expect(await page.evaluate(() => STATE.books.length)).toBe(0);
});

test('o que estava por enviar não volta, e pode-se manter as coleções', async ({ page }) => {
  await page.evaluate(() => {
    offWrite(offKey('refused'), [{ op: { coll: 'books', type: 'add', tempId: 'tmp_r', data: { title: 'Recusado' } } }]);
    offWrite(offKey('outbox'), [{ n: 'x', coll: 'books', type: 'add', tempId: 'tmp_x', data: { title: 'Fantasma', quantity: 1, owner: AUTH.user.id } }]);
  });
  await abrir(page);
  await expect(page.locator('#modal-body')).toContainText('também se perde');
  await page.locator('#zero-libs').check();
  await page.locator('#zero-palavra').fill('APAGAR');
  await page.locator('#zero-go').click();
  await expect(page.locator('#toast')).toContainText('A tua conta está a zero');
  await page.evaluate(() => tentarLigar());
  expect(await todos(eu.record.id)).toEqual([0, 0, 0, 1, 0, 0]);
  expect(await page.evaluate(() => [offRead(offKey('outbox')).length, offRead(offKey('refused')).length])).toEqual([0, 0]);
});

test('se a rede falha a meio, a app diz que ficou a meio e deixa acabar', async ({ page }) => {
  let n = 0;
  const rota = r => r.request().method() === 'DELETE' && ++n > 2 ? r.abort() : r.continue();
  await page.route('**/api/collections/*/records/*', rota);
  await abrir(page);
  await page.locator('#zero-palavra').fill('APAGAR');
  await page.locator('#zero-go').click();
  await expect(page.locator('#zero-status')).toContainText('Ficou a meio: saíram 2 registos');
  expect(await page.evaluate(() => pendingCount())).toBe(0);
  await page.unroute('**/api/collections/*/records/*', rota);
  await page.locator('#zero-go').click();
  await expect(page.locator('#toast')).toContainText('A tua conta está a zero');
  expect(await todos(eu.record.id)).toEqual([0, 0, 0, 0, 0, 0]);
});

test('sem rede não abre nem apaga nada', async ({ page, context }) => {
  await context.setOffline(true);
  await page.evaluate(() => ACOES.openComecarDoZero({}));
  await expect(page.locator('#toast')).toContainText('Não há ligação');
  await expect(page.locator('#zero-go')).toHaveCount(0);
  await context.setOffline(false);
  expect(await todos(eu.record.id)).toEqual([3, 1, 1, 1, 1, 1]);
});

test('num ecrã baixo, chega-se a todas as opções do menu da conta', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.locator('#top-reader').click();
  for (const item of await page.locator('#account-menu .am-item:visible').all()) await item.click({ trial: true, timeout: 3000 });
  const fundo = await page.locator('#account-menu').evaluate(m => m.getBoundingClientRect().bottom);
  const barra = await page.locator('.bottom-baseboard').evaluate(b => b.getBoundingClientRect().top);
  expect(fundo).toBeLessThanOrEqual(barra);
});
