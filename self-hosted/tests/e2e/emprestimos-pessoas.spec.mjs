// Empréstimos por pessoa: quem levou o quê, o que está por devolver e os nomes sugeridos.
import { test, expect } from '@playwright/test';
import { entrarDemo, entrarServidor, irPara, simularInternet, vigiarErros, semDeslizarParaOLado } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => { erros = vigiarErros(page); await simularInternet(page); });
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

const verPessoas = async page => { await irPara(page, 'stats'); await page.locator('[data-action="setLoanTab"][data-arg="pessoas"]').click(); };

test('Resumo › Pessoas: junta os empréstimos de cada pessoa e abre o histórico', async ({ page }) => {
  await entrarDemo(page);
  await page.evaluate(async () => {
    await DB.addLoan({ book: STATE.books[0].id, who: 'CONVIDADO 2', lentDate: '2026-01-10', dueDate: '2026-02-10', returnedDate: '2026-02-15', returned: true });
  });
  await verPessoas(page);
  await expect(page.locator('.pes')).toHaveCount(3);   // «CONVIDADO 2» não é outra pessoa
  const ines = page.locator('.pes', { hasText: 'Convidado 2' });
  await expect(ines).toContainText('2 empréstimos, 1 por devolver');
  await expect(ines).toContainText('1 em atraso');
  await semDeslizarParaOLado(page);

  await ines.click();
  await expect(page.locator('#modal-body h2')).toHaveText('Convidado 2');
  await expect(page.locator('.lend-book')).toHaveText('2 empréstimos · 1 por devolver · 1 devolvido depois da data');
  await expect(page.locator('.pes-item')).toHaveCount(2);
  await expect(page.locator('.pes-item').nth(1)).toContainText('Devolvido 5 dias depois');
  await semDeslizarParaOLado(page);
  await page.locator('#pes-fechar').click();
  await expect(page.locator('#book-modal')).not.toHaveClass(/open/);
});

test('apagar um livro não apaga o que se sabe do empréstimo', async ({ page }) => {
  await entrarDemo(page);
  await page.evaluate(() => DB.deleteBook(STATE.loans.find(l => l.who === 'Convidado 3').book));
  await verPessoas(page);
  await page.locator('.pes', { hasText: 'Convidado 3' }).click();
  await expect(page.locator('.pes-item')).toContainText('Livro já apagado da estante');
});

test('emprestar: sugere os nomes já usados e escreve-os da mesma maneira', async ({ page }) => {
  await entrarDemo(page);
  const id = await page.evaluate(() => STATE.books.find(b => !b.lent).id);
  await page.evaluate(i => { openModal(i); openLendModal(i); }, id);
  await expect(page.locator('.pes-sug .etq')).toHaveText(['Convidado 1', 'Convidado 2', 'Convidado 3']);   // o mais recente primeiro
  await page.locator('.pes-sug .etq', { hasText: 'Convidado 3' }).click();
  await expect(page.locator('#ln-who')).toHaveValue('Convidado 3');
  await expect(page.locator('#ln-who')).toBeFocused();
  await page.locator('#ln-who').fill(' convidado 2 ');
  await page.locator('#ln-who').press('Enter');
  await expect(page.locator('.lend-done')).toContainText('Convidado 2');
  expect(await page.evaluate(i => [byId(i).lentTo, STATE.loans.find(l => l.book === i && !l.returned).who], id)).toEqual(['Convidado 2', 'Convidado 2']);
});

test('com servidor: devolver um empréstimo antigo, sem registo, guarda quem o levou; recusado, nada muda', async ({ page }) => {
  await entrarServidor(page);
  const id = await page.evaluate(async () => {
    // O servidor é o mesmo em todos os aparelhos: tira o que uma corrida anterior deixou.
    for (const l of STATE.loans.filter(x => x.who === 'Amiga antiga')) await PB.remove('loans', l.id);
    STATE.loans = STATE.loans.filter(l => l.who !== 'Amiga antiga');
    const b = STATE.books.find(x => !x.lent);
    await DB.updateBook(b.id, { lent: true, lentTo: 'Amiga antiga', lentDate: '2026-01-05' });
    return b.id;
  });
  const estado = () => page.evaluate(i => [byId(i).lent, byId(i).lentTo, STATE.loans.filter(l => l.who === 'Amiga antiga').length], id);
  const devolverNoResumo = async () => { await irPara(page, 'stats'); await page.locator('.loan-card', { hasText: 'Amiga antiga' }).locator('[data-action="returnLoan"]').click(); };

  const loans = '**/api/collections/loans/records';
  await page.route(loans, r => r.request().method() === 'POST' ? r.fulfill({ status: 400, json: { message: 'recusado' } }) : r.fallback());
  await devolverNoResumo();
  await expect(page.locator('#toast')).toContainText('Não foi guardado');
  await expect.poll(estado).toEqual([true, 'Amiga antiga', 0]);

  await page.unroute(loans);
  await devolverNoResumo();
  await expect(page.locator('#toast')).toContainText('Devolução registada');
  expect(await estado()).toEqual([false, '', 1]);

  await page.reload();   // ficou mesmo no servidor
  await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.books.length > 0);
  await verPessoas(page);
  await page.locator('.pes', { hasText: 'Amiga antiga' }).click();
  await expect(page.locator('.pes-item')).toHaveCount(1);
  await expect(page.locator('.pes-item .loan-pill')).toHaveText('Devolvido');
});

test('com servidor: se só o livro falhou, a segunda tentativa de devolver não repete o registo', async ({ page }) => {
  await entrarServidor(page);
  const id = await page.evaluate(async () => {
    const b = STATE.books.find(x => !x.lent);
    await emprestar(b.id, 'Quem repete', '2026-03-0' + (1 + STATE.loans.length % 9), '2026-04-01');
    return b.id;
  });
  const registos = () => page.evaluate(() => STATE.loans.filter(l => l.who === 'Quem repete').length);
  const antes = await registos(), livro = `**/api/collections/books/records/${id}`;
  await page.route(livro, r => r.request().method() === 'PATCH' ? r.fulfill({ status: 400, json: { message: 'recusado' } }) : r.fallback());
  expect(await page.evaluate(i => devolver(i), id)).toBe(false);
  await page.unroute(livro);
  expect(await page.evaluate(i => devolver(i), id)).toBe(true);
  expect(await registos()).toBe(antes);
  expect(await page.evaluate(i => byId(i).lent, id)).toBe(false);
});
