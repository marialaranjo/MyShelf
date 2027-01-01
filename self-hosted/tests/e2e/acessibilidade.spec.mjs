// Acessibilidade (WCAG 2.1 AA, com o axe): todas as secções, vistas, separadores
// e janelas, nos quatro ambientes. Hoje não há nenhuma falha; este teste garante
// que continua assim. Se falhar, a mensagem diz o ambiente, o ecrã, a regra e o
// elemento — e a regra tem uma explicação em https://dequeuniversity.com/rules/axe/
//
// No iPhone (WebKit) corre só no ambiente Outono: o contraste não depende do
// motor do browser, e os quatro ambientes já são vistos no Chromium.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { entrarDemo, simularInternet, vigiarErros } from './ajuda.mjs';
import { ESTADOS, AMBIENTES } from './estados.mjs';

const NORMAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

let erros;
test.beforeEach(async ({ page }) => {
  page.setDefaultTimeout(8000);
  erros = vigiarErros(page);
  await simularInternet(page);
  await entrarDemo(page);
});
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

for (const ambiente of AMBIENTES) {
  test(`sem falhas de acessibilidade · ambiente ${ambiente}`, async ({ page }, info) => {
    test.skip(info.project.name === 'webkit-iphone' && ambiente !== 'outono', 'no iPhone basta um ambiente');
    test.setTimeout(180_000);
    await page.evaluate(a => setAmbiente(a), ambiente);
    const falhas = [];
    for (const estado of ESTADOS) {
      await estado.abrir(page);
      // Espera que as animações de entrada acabem: a meio, o texto ainda está
      // meio transparente e o contraste medido seria falso.
      await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
      const { violations } = await new AxeBuilder({ page }).withTags(NORMAS).analyze();
      for (const v of violations) {
        for (const n of v.nodes) falhas.push(`${estado.nome} · ${v.id} (${v.impact}) · ${n.target.join(' ')}\n    ${(n.any[0]?.message || n.failureSummary || '').split('\n')[0]}`);
      }
      if (estado.fechar) await estado.fechar(page);
    }
    expect(falhas, `falhas de acessibilidade no ambiente ${ambiente}:\n${falhas.join('\n')}`).toEqual([]);
  });
}

test('com uma janela aberta, o resto da página fica inerte, e volta ao fechar', async ({ page }) => {
  const inerte = () => page.evaluate(() => document.getElementById('main').inert);
  expect(await inerte()).toBe(false);
  await page.evaluate(() => openModal(STATE.books[0].id));
  await expect(page.locator('#book-modal.open')).toBeVisible();
  expect(await inerte()).toBe(true);
  // O teclado não sai da janela.
  for (let i = 0; i < 15; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement.closest('#book-modal'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#book-modal')).not.toHaveClass(/open/);
  expect(await inerte()).toBe(false);
});
