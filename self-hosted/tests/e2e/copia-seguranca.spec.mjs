// Administração: data da última cópia de segurança (pb_hooks/copias.pb.js, lib/copias.js).
import { test, expect } from '@playwright/test';
import { readdirSync, utimesSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entrarDemo, entrarServidor, simularInternet, vigiarErros, semDeslizarParaOLado, sessao, SERVIDOR } from './ajuda.mjs';

// Pasta onde o PocketBase de teste guarda as cópias (servidor/arrancar.mjs).
const PASTA = join(dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'pb_data', 'backups');
const ROTA = `${SERVIDOR}api/copia-seguranca`;
const comoPainel = async (metodo, caminho, corpo) => {
  const r = await fetch(`${SERVIDOR}api/${caminho}`, {
    method: metodo, headers: { Authorization: sessao().admin, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  expect(r.ok, `${metodo} ${caminho} → ${r.status}`).toBe(true);
  return r.status === 204 ? null : r.json();
};
const apagarCopias = async () => { for (const c of await comoPainel('GET', 'backups')) await comoPainel('DELETE', `backups/${c.key}`); };
const deixarDeAdministrar = async () => { for (const a of (await comoPainel('GET', 'collections/admins/records')).items) await comoPainel('DELETE', `collections/admins/records/${a.id}`); };
const administrar = () => comoPainel('POST', 'collections/admins/records', { user: sessao().record.id });
const painelCopia = page => page.locator('.adm-panel', { has: page.getByRole('heading', { name: 'Cópia de segurança' }) });

let erros;
test.beforeEach(async ({ page }) => { erros = vigiarErros(page); await simularInternet(page); await apagarCopias(); await deixarDeAdministrar(); });
test.afterEach(async () => {
  await apagarCopias(); await deixarDeAdministrar();
  expect(erros, 'a app não deve lançar exceções').toEqual([]);
});

test('só quem administra pode saber a data da última cópia', async () => {
  expect((await fetch(ROTA)).status, 'sem sessão').toBe(401);
  const pedir = () => fetch(ROTA, { headers: { Authorization: sessao().token } });
  expect((await pedir()).status, 'com sessão, mas sem administrar').toBe(403);
  await administrar();
  const r = await pedir();
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ ultima: null });
});

test('mostra a cópia mais recente, e avisa quando não há nenhuma ou é antiga', async ({ page }) => {
  await administrar();
  await entrarServidor(page);
  await page.evaluate(() => openAdmin());
  const painel = painelCopia(page);
  await expect(painel.locator('.adm-warn')).toHaveText('Ainda não há nenhuma cópia');

  await comoPainel('POST', 'backups', { name: 'antiga.zip' });
  const haDezDias = new Date(Date.now() - 10 * 86400e3);
  expect(readdirSync(PASTA)).toContain('antiga.zip');
  utimesSync(join(PASTA, 'antiga.zip'), haDezDias, haDezDias);
  await painel.getByRole('button', { name: 'Ver de novo' }).click();
  await expect(painel.locator('.adm-warn')).toContainText('Há 10 dias');

  // O nome vem antes por ordem alfabética: conta a data, não o nome.
  await comoPainel('POST', 'backups', { name: 'a-nova.zip' });
  await painel.getByRole('button', { name: 'Ver de novo' }).click();
  await expect(painel.locator('.adm-ok')).toContainText('Hoje');
  await expect(painel.locator('.adm-warn')).toHaveCount(0);
  await semDeslizarParaOLado(page);
});

test('se o servidor não responder, diz que não sabe, em vez de dizer que não há cópias', async ({ page }) => {
  await administrar();
  await page.route('**/api/copia-seguranca', r => r.fulfill({ status: 404, json: {} }));
  await entrarServidor(page);
  await page.evaluate(() => openAdmin());
  await expect(painelCopia(page).locator('.adm-bad')).toHaveText('Não foi possível saber a data');
  await expect(painelCopia(page)).not.toContainText('nenhuma cópia');
});

test('na demonstração mostra uma data de exemplo', async ({ page }) => {
  await entrarDemo(page);
  await page.evaluate(() => openAdmin());
  await expect(painelCopia(page).locator('.adm-ok')).toContainText('Há 2 dias');
});
