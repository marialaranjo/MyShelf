// Sessões de leitura: «Li hoje» (com página opcional), o cronómetro, o histórico antigo e a migração.
import { test, expect } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entrarDemo, entrarServidor, irPara, sessao, simularInternet, vigiarErros, semDeslizarParaOLado, SERVIDOR } from './ajuda.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '../..');
let erros;
test.beforeEach(async ({ page }) => { erros = vigiarErros(page); await simularInternet(page); });
test.afterEach(() => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

// Deixa só `n` livros em «A ler», com 300 páginas e na página 40. Devolve os ids.
const aLer = (page, n) => page.evaluate(async quantos => {
  for (const b of STATE.books.filter(x => x._shelf === 'a-ler')) await DB.updateBook(b.id, { status: 'nao-lido' });
  const ids = STATE.books.slice(0, quantos).map(b => b.id);
  for (const id of ids) await DB.updateBook(id, { status: 'a-ler', pagesTotal: 300, pagesRead: 40 });
  return ids;
}, n);
const ver = (page, id) => page.evaluate(i => ({ sessoes: STATE.sessions.filter(s => s.book === i).map(s => [s.manual, s.pagesStart, s.pagesEnd]), pagina: byId(i).pagesRead, estado: byId(i).status }), id);
const botao = page => page.locator('.lihoje [data-action="liHoje"]');

test('«Li hoje» com um livro: marca logo o dia, uma só vez, e a página é opcional', async ({ page }) => {
  await entrarDemo(page);
  const [id] = await aLer(page, 1);
  await irPara(page, 'stats');
  await botao(page).click();
  await expect(page.locator('#lihoje-feito')).toBeFocused();
  expect(await ver(page, id)).toEqual({ sessoes: [[true, 40, 0]], pagina: 40, estado: 'a-ler' });
  await expect(page.locator('.cal-day.is-today')).toHaveClass(/is-read/);
  await page.locator('[data-action="liHojeCancel"]').click();
  await expect(botao(page)).toBeFocused();

  // Outra vez no mesmo dia: não repete a sessão, mas aceita a página.
  await botao(page).click();
  const campo = page.locator('#lihoje-pag');
  await campo.fill('301');
  await campo.press('Enter');
  await expect(page.locator('#lihoje-erro')).toHaveText('Este livro tem 300 páginas.');
  await expect(campo).toBeFocused();
  await semDeslizarParaOLado(page);
  await campo.fill('75');
  await campo.press('Enter');
  await expect(botao(page)).toBeFocused();
  expect(await ver(page, id)).toEqual({ sessoes: [[true, 40, 75]], pagina: 75, estado: 'a-ler' });

  await botao(page).click();
  await campo.fill('300');
  await page.locator('[data-action="liHojeConfirm"]').click();
  await expect.poll(async () => (await ver(page, id)).estado).toBe('lido');
});

test('«Li hoje» com vários livros: escolhe-se o livro e a página de uma vez', async ({ page }) => {
  await entrarDemo(page);
  const [a, b] = await aLer(page, 2);
  await irPara(page, 'stats');
  await botao(page).click();
  await expect(page.locator('.lihoje-form')).toBeFocused();
  await page.locator('#lihoje-book').selectOption(b);
  await page.locator('#lihoje-pag').fill('60');
  await page.locator('[data-action="liHojeConfirm"]').click();
  await expect.poll(() => ver(page, b)).toEqual({ sessoes: [[true, 40, 60]], pagina: 60, estado: 'a-ler' });
  expect((await ver(page, a)).sessoes).toEqual([]);
  await botao(page).click();
  await expect(page.locator(`#lihoje-book option[value="${b}"]`)).toContainText('já registado hoje');

  // Um título comprido não alarga a lista para fora do ecrã.
  await page.evaluate(i => DB.updateBook(i, { title: 'Um título muito comprido, '.repeat(6) }), a);
  await irPara(page, 'stats');
  const cabe = await page.locator('#lihoje-book').evaluate(l => l.getBoundingClientRect().right <= l.closest('.note').getBoundingClientRect().right);
  expect(cabe, 'a lista cabe no cartão').toBe(true);
  await semDeslizarParaOLado(page);
});

test('o histórico que só está no livro continua no calendário', async ({ page }) => {
  await entrarDemo(page);
  const [id] = await aLer(page, 1);
  await page.evaluate(i => DB.updateBook(i, { readingSessions: JSON.stringify([{ date: new Date().toISOString(), duration: 60000 }]) }), id);
  await irPara(page, 'stats');
  await expect(page.locator('.cal-day.is-today')).toHaveClass(/is-read/);
  await botao(page).click();
  expect((await ver(page, id)).sessoes, 'hoje já estava marcado').toEqual([]);
});

test('com servidor: o cronómetro grava um registo próprio, e o que se lê sem rede chega depois', async ({ page, context }) => {
  await entrarServidor(page);
  const [id] = await aLer(page, 1);
  const noServidor = async () => (await (await fetch(`${SERVIDOR}api/collections/reading_sessions/records?filter=${encodeURIComponent(`book="${id}"`)}&sort=created`, { headers: { Authorization: sessao().admin } })).json()).items;
  try {
    await page.evaluate(i => openModal(i), id);
    await page.locator('[data-action="handleReadingBtn"]').click();
    await page.evaluate(() => closeModal());
    await page.evaluate(() => openReadingPanel());
    await page.locator('[data-action="updateReadingPages"][data-arg="1"]').click();
    // O servidor recusa a sessão: nada se perde, e pode-se terminar outra vez.
    await page.route('**/api/collections/reading_sessions/records', r => r.request().method() === 'POST' ? r.fulfill({ status: 400, json: {} }) : r.continue());
    await page.locator('#modal-body [data-action="stopReadingSession"]').click();
    await expect(page.locator('#toast')).toContainText('Não foi guardado');
    await expect(page.locator('#reading-float')).toHaveClass(/visible/);
    await page.unroute('**/api/collections/reading_sessions/records');
    await page.locator('#modal-body [data-action="stopReadingSession"]').click();
    await expect(page.locator('#reading-float')).not.toHaveClass(/visible/);
    const [s, ...mais] = await noServidor();
    expect(mais).toEqual([]);
    expect([s.manual, s.pagesStart, s.pagesEnd, s.owner]).toEqual([false, 40, 41, sessao().record.id]);

    await context.setOffline(true);
    await page.evaluate(i => DB.addSession({ book: i, date: new Date().toISOString(), duration: 0, manual: true, pagesEnd: 50 }), id);
    await expect(page.locator('#rede-faixa')).toContainText('1 alteração por enviar');
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(async () => (await noServidor()).map(x => x.pagesEnd)).toEqual([41, 50]);

    // Sem sessão iniciada, ninguém lê.
    expect((await (await fetch(`${SERVIDOR}api/collections/reading_sessions/records`)).json()).items || []).toEqual([]);
  } finally {
    await context.setOffline(false);
    for (const s of await noServidor()) await fetch(`${SERVIDOR}api/collections/reading_sessions/records/${s.id}`, { method: 'DELETE', headers: { Authorization: sessao().admin } });
    await page.evaluate(i => DB.updateBook(i, { status: 'nao-lido', pagesTotal: 0, pagesRead: 0 }), id);
  }
});

test('migração: copia o histórico sem mexer nos livros, e repetir não duplica', async ({}, info) => {
  test.skip(info.project.name !== 'chromium', 'não depende do browser');
  const pasta = mkdtempSync(join(tmpdir(), 'biblio-migracao-')), migr = join(pasta, 'migr'), dados = join(pasta, 'dados');
  const cache = join(raiz, 'tests/.cache'), bin = join(cache, readdirSync(cache).find(f => f.startsWith('pocketbase-')));
  const origem = join(raiz, 'pocketbase/pb_migrations'), NOVA = '1700000120_reading_sessions.js';
  const args = [`--dir=${dados}`, `--migrationsDir=${migr}`], API = 'http://127.0.0.1:8096/api';
  const pedir = async (metodo, caminho, corpo, token) => {
    const r = await fetch(API + caminho, { method: metodo, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) }, body: corpo && JSON.stringify(corpo) });
    if (!r.ok) throw new Error(`${metodo} ${caminho} → ${r.status}`);
    return r.status === 204 ? null : r.json();
  };
  const comServidor = async fn => {
    const pb = spawn(bin, ['serve', '--http=127.0.0.1:8096', ...args, `--hooksDir=${join(pasta, 'sem-hooks')}`], { stdio: 'ignore' });
    try {
      await expect.poll(() => fetch(API + '/health').then(r => r.ok, () => false)).toBe(true);
      return await fn((await pedir('POST', '/admins/auth-with-password', { identity: 'admin@teste.local', password: 'Teste-admin-12345' })).token);
    } finally { const fim = new Promise(r => pb.once('exit', r)); pb.kill(); await fim; }
  };
  const ler = adm => Promise.all(['books', 'reading_sessions'].map(async c => (await pedir('GET', `/collections/${c}/records?perPage=100&sort=created`, null, adm)).items));
  try {
    cpSync(origem, migr, { recursive: true, filter: f => !f.endsWith(NOVA) });
    execFileSync(bin, ['migrate', 'up', ...args]);
    execFileSync(bin, ['admin', 'create', 'admin@teste.local', 'Teste-admin-12345', `--dir=${dados}`]);
    const d = n => `2026-11-0${n}T20:00:00.000Z`;
    const antes = await comServidor(async adm => {
      const livro = (title, readingSessions) => pedir('POST', '/collections/books/records', { title, quantity: 1, owner: 'dono', readingSessions }, adm);
      await livro('Lista', [{ date: d(1), duration: 61234.5, pagesStart: 3, pagesEnd: 20 }, { date: d(2), duration: 0, manual: true }, { date: 'x' }]);
      await livro('Texto', JSON.stringify([{ date: d(3), duration: 1000 }]));
      await livro('Texto duas vezes', JSON.stringify(JSON.stringify([{ date: d(4), duration: 2000 }])));
      await livro('Ilegível', { a: 1 }); await livro('Vazio', null);
      return (await pedir('GET', '/collections/books/records?sort=created', null, adm)).items;
    });

    cpSync(join(origem, NOVA), join(migr, NOVA));
    execFileSync(bin, ['migrate', 'up', ...args]);
    const [livros, sessoes] = await comServidor(ler);
    expect(livros, 'os livros ficam exatamente como estavam').toEqual(antes);
    const nome = Object.fromEntries(livros.map(b => [b.id, b.title]));
    const resumo = l => l.map(s => [nome[s.book], s.date, s.duration, s.pagesStart, s.pagesEnd, s.manual, s.owner]).sort((a, b) => a[1].localeCompare(b[1]));
    expect(resumo(sessoes)).toEqual([
      ['Lista', d(1), 61235, 3, 20, false, 'dono'], ['Lista', d(2), 0, 0, 0, true, 'dono'],
      ['Texto', d(3), 1000, 0, 0, false, 'dono'], ['Texto duas vezes', d(4), 2000, 0, 0, false, 'dono'],
    ]);

    // Voltar atrás não apaga nada, e correr outra vez não repete.
    execFileSync(bin, ['migrate', 'down', '1', ...args], { input: 'y\n' });
    execFileSync(bin, ['migrate', 'up', ...args]);
    await comServidor(async adm => {
      expect((await ler(adm))[1]).toEqual(sessoes);
      await pedir('DELETE', `/collections/books/records/${livros[0].id}`, null, adm);
      expect((await ler(adm))[1], 'apagar o livro apaga as suas sessões').toHaveLength(2);
    });
  } finally { rmSync(pasta, { recursive: true, force: true }); }
});
