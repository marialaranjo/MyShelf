// Funções partilhadas pelos testes.
import { expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEMO = 'http://127.0.0.1:4173/';
export const SERVIDOR = 'http://127.0.0.1:8095/';
const SESSAO = join(dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'sessao.json');
export const sessao = () => JSON.parse(readFileSync(SESSAO, 'utf8'));

// Nada sai para a internet: as fontes de livros são simuladas e o resto é bloqueado.
// `fontes` permite a cada teste dizer o que a Open Library, a PORBASE e o Google devolvem.
export async function simularInternet(page, fontes = {}) {
  const cors = { 'Access-Control-Allow-Origin': '*' };   // o WebKit (Safari) exige-o também nas respostas simuladas
  const json = (route, corpo, status = 200) => route.fulfill({ status, headers: cors, json: corpo });
  // Só http(s): no WebKit, ler um ficheiro escolhido (blob:) também passa pelas rotas,
  // e bloqueá-lo dava NotReadableError na importação de CSV.
  await page.route(url => /^https?:$/.test(url.protocol) && !/^(127\.0\.0\.1|localhost)$/.test(url.hostname), route => {
    const u = route.request().url();
    if (u.includes('openlibrary.org/search.json')) return json(route, fontes.olPesquisa || { docs: [] });
    if (u.includes('openlibrary.org/isbn/')) {
      const isbn = u.match(/isbn\/([0-9X]+)/)[1];
      const d = (fontes.olIsbn || {})[isbn];
      return d ? json(route, d) : json(route, {}, 404);
    }
    if (u.includes('googleapis.com')) return json(route, { totalItems: 0, items: [] });
    return route.abort();
  });
  // BiblioReads de desenvolvimento (localhost:3000): nos testes não existe.
  await page.route('http://localhost:3000/**', route => route.fulfill({ status: 503, headers: cors, body: '' }));
  await page.route('**/api/porbase-unimarc**', route => {
    const isbn = new URL(route.request().url()).searchParams.get('id');
    const t = (fontes.porbase || {})[isbn];
    return route.fulfill({ contentType: 'text/plain', body: t || '<urn-response><error>Registo inexistente</error></urn-response>' });
  });
  await page.route('**/api/google-books**', route => json(route, { totalItems: 0, items: [] }));
}

// Junta erros da página: um teste falha se a app lançar uma exceção.
export function vigiarErros(page) {
  const erros = [];
  page.on('pageerror', e => erros.push(e.message));
  return erros;
}

export async function entrarDemo(page) {
  await page.goto(DEMO);
  await page.locator('#g-btn').click();
  await expect(page.locator('.nav-btn[data-arg="catalogo"]').locator('visible=true').first()).toBeVisible();
  await page.waitForFunction(() => typeof STATE !== 'undefined' && STATE.books.length > 0);
}

export async function entrarServidor(page) {
  const s = sessao();
  await page.addInitScript(([token, record]) => {
    if (!sessionStorage.getItem('sessao-posta')) {
      localStorage.setItem('pb_auth_token', token);
      localStorage.setItem('pb_auth_user', JSON.stringify(record));
      sessionStorage.setItem('sessao-posta', '1');
    }
  }, [s.token, s.record]);
  await page.goto(SERVIDOR);
  await page.waitForFunction(() => typeof usePocketBase !== 'undefined' && usePocketBase === true && STATE.books.length > 0, null, { timeout: 20_000 });
}

export async function irPara(page, secao) {
  await page.locator(`.nav-btn[data-arg="${secao}"]`).locator('visible=true').first().click();
}

// No telemóvel, os controlos de vista e ordenação estão dentro de «Mais opções».
export async function abrirControlos(page) {
  const mais = page.locator('.cat-more > summary');
  if (await mais.isVisible() && !(await page.locator('.cat-more[open]').count())) await mais.click();
}

export async function semDeslizarParaOLado(page) {
  const a = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(a, 'a página não deve deslizar para o lado').toBeLessThanOrEqual(1);
}
