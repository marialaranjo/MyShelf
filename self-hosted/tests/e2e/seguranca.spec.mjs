// Segurança: texto vindo de fora (CSV do Goodreads/Calibre, PORBASE, Google Books,
// ou escrito à mão) nunca pode virar HTML. Um título como
//   "><img src=x onerror=…>
// tem de aparecer como texto em todas as vistas, e um link «javascript:» nunca
// pode chegar a um href ou a um src.
//
// Como se verifica: o texto malicioso cria um elemento com o atributo data-xss.
// Se esse elemento aparecer na página, o escape falhou nesse ecrã.
import { test, expect } from '@playwright/test';
import { entrarDemo, simularInternet, vigiarErros, irPara } from './ajuda.mjs';
import { ESTADOS } from './estados.mjs';

const TEXTO = `"'><b data-xss="1">X</b><img src=x data-xss="1">`;
const LINK = 'javascript:window.__xss=1';

// Procura sinais de HTML injetado no ecrã atual.
const injecoes = page => page.evaluate(() => {
  const r = [];
  document.querySelectorAll('[data-xss]').forEach(e => r.push(`elemento <${e.tagName.toLowerCase()} data-xss>`));
  document.querySelectorAll('[href],[src],[action],[formaction]').forEach(e => {
    for (const a of ['href', 'src', 'action', 'formaction']) {
      const v = (e.getAttribute(a) || '').replace(/[\s\u0000-\u001f]/g, '').toLowerCase();
      if (v.startsWith('javascript:')) r.push(`${a}="javascript:…" em <${e.tagName.toLowerCase()}>`);
    }
  });
  if (window.__xss) r.push('código executado (window.__xss)');
  return r;
});

async function percorrerTudo(page) {
  const falhas = [];
  for (const estado of ESTADOS) {
    await estado.abrir(page);
    for (const f of await injecoes(page)) falhas.push(`${estado.nome}: ${f}`);
    if (estado.fechar) await estado.fechar(page);
  }
  return falhas;
}

let erros;
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(8000);
  erros = vigiarErros(page);
  await simularInternet(page);
  await entrarDemo(page);
});
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

test('texto malicioso em todos os campos aparece como texto em todas as vistas', async ({ page }) => {
  test.setTimeout(120_000);
  // Envenena todos os campos de texto de todos os registos (livros, bibliotecas,
  // desejos, empréstimos), como se tivessem vindo de uma importação.
  const n = await page.evaluate(([texto, link]) => {
    const fixos = new Set(['id', 'owner', 'status', 'library', 'book', 'priority', 'color', 'created', 'updated',
      'readingSessions', 'goodreadsData', 'goodreadsEnrichedAt', 'icon', 'cor', 'tipo', 'kind']);
    const eLink = k => /url|cover|capa|link|href/i.test(k);
    let campos = 0;
    for (const col of ['books', 'libs', 'wish', 'loans']) {
      const lista = LOCAL.get(col).map(r => {
        const novo = { ...r };
        for (const [k, v] of Object.entries(r)) {
          if (fixos.has(k) || typeof v !== 'string' || /^\d{4}-\d\d/.test(v)) continue;
          novo[k] = eLink(k) ? link : (v || 'x') + texto;
          campos++;
        }
        // Campos de texto que o registo ainda não tinha.
        if (col === 'books') Object.assign(novo, { notes: texto, publisher: texto, cover: link, lentTo: texto });
        if (col === 'wish') Object.assign(novo, { notes: texto, url: link, cover: link, author: texto, isbn: texto });
        return novo;
      });
      LOCAL.set(col, lista);
    }
    return campos;
  }, [TEXTO, LINK]);
  expect(n, 'devia haver campos para envenenar').toBeGreaterThan(20);
  await page.evaluate(() => loadAll());

  const falhas = await percorrerTudo(page);
  expect(falhas, `HTML injetado em ${falhas.length} sítio(s)`).toEqual([]);
});

test('título malicioso importado de um CSV do Goodreads aparece como texto', async ({ page }) => {
  test.setTimeout(120_000);
  const q = s => '"' + s.replace(/"/g, '""') + '"';
  const csv = [
    'Book Id,Title,Author,ISBN,ISBN13,My Rating,Number of Pages,Year Published,Date Read,Date Added,Exclusive Shelf,My Review,Publisher',
    `1,${q('Livro ' + TEXTO)},${q('Autora ' + TEXTO)},"=""""","=""9789720000017""",4,210,2021,2025/02/10,2025/01/05,read,${q(TEXTO)},${q(TEXTO)}`,
    `2,${q('Desejo ' + TEXTO)},${q('Autor ' + TEXTO)},"=""""","=""""",0,,2020,,2025/03/01,to-read,,`,
  ].join('\n');
  await page.locator('#top-reader').click();
  await page.locator('[data-action="openImport"]').click();
  await page.locator('#ext-csv').setInputFiles({ name: 'goodreads_library_export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#ext-body')).toContainText('Goodreads');
  expect(await injecoes(page), 'no plano de importação').toEqual([]);
  await page.locator('#ext-go').click();
  await expect.poll(() => page.evaluate(() => ({
    livro: STATE.books.some(b => b.title.startsWith('Livro "')),
    desejo: STATE.wish.some(w => w.title.startsWith('Desejo "')),
  }))).toEqual({ livro: true, desejo: true });

  // Põe os importados em primeiro lugar, para as janelas de livro e de desejo os abrirem.
  await page.evaluate(() => {
    const i = STATE.books.findIndex(b => b.title.startsWith('Livro "')); STATE.books.unshift(...STATE.books.splice(i, 1));
    const j = STATE.wish.findIndex(w => w.title.startsWith('Desejo "')); STATE.wish.unshift(...STATE.wish.splice(j, 1));
  });
  const falhas = await percorrerTudo(page);
  expect(falhas, `HTML injetado em ${falhas.length} sítio(s)`).toEqual([]);

  // E o título aparece mesmo, como texto.
  await irPara(page, 'catalogo');
  await page.evaluate(() => setCatalogView('lista'));
  await expect(page.getByText('Livro "\'><b data-xss="1">X</b>', { exact: false }).first()).toBeVisible();
});
