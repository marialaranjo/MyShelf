// Câmara: no iPhone (Safari) não há BarcodeDetector, por isso a app usa o leitor ZXing
// alojado em frontend/vendor/. Aqui não há câmara a sério: desenha-se um código de barras
// EAN-13 num canvas e confirma-se que o leitor o lê. Corre nos três aparelhos, sempre
// pelo caminho do ZXing (o BarcodeDetector é posto de parte), que é o do iPhone.
import { test, expect } from '@playwright/test';
import { entrarDemo, irPara, simularInternet, vigiarErros } from './ajuda.mjs';

let erros;
test.beforeEach(async ({ page }) => {
  erros = vigiarErros(page);
  await page.addInitScript(() => { delete window.BarcodeDetector; });
  await simularInternet(page);
  await entrarDemo(page);
});
test.afterEach(async () => { expect(erros, 'a app não deve lançar exceções').toEqual([]); });

// Desenha um EAN-13 (com as margens brancas) num canvas, na página.
const desenharEan13 = (page, codigo, { escala = 3, rodar = 0 } = {}) => page.evaluate(([c, k, r]) => {
  const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const R = L.map(p => [...p].map(b => b === '1' ? '0' : '1').join(''));
  const G = R.map(p => [...p].reverse().join(''));
  const PAR = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
  const d = [...c].map(Number);
  let bits = '101';
  for (let i = 1; i <= 6; i++) bits += (PAR[d[0]][i - 1] === 'L' ? L : G)[d[i]];
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += R[d[i]];
  bits += '101';
  const margem = 12, w = (bits.length + 2 * margem) * k, h = 80 * k;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2); g.rotate(r * Math.PI / 180); g.translate(-w / 2, -h / 2);
  g.fillStyle = '#000';
  [...bits].forEach((b, i) => { if (b === '1') g.fillRect((margem + i) * k, 8 * k, k, 64 * k); });
  window.__codigo = cv;
}, [codigo, escala, rodar]);

test('o leitor alojado na app lê um código EAN-13 (o caminho do iPhone)', async ({ page }) => {
  await desenharEan13(page, '9789720000026');
  const lido = await page.evaluate(async () => { const d = await leitorDeCodigos(); return [d.nativo, await d.detect(window.__codigo)]; });
  expect(lido).toEqual([false, [{ rawValue: '9789720000026' }]]);

  // Um pouco torto, como numa fotografia, também se lê.
  await desenharEan13(page, '9789722111348', { rodar: 4 });
  expect(await page.evaluate(async () => (await leitorDeCodigos()).detect(window.__codigo))).toEqual([{ rawValue: '9789722111348' }]);

  // Sem código nenhum: não encontra, e não rebenta.
  expect(await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 100; return (await leitorDeCodigos()).detect(c); })).toEqual([]);
});

test('sem BarcodeDetector, «Ler com a câmara» lê o código que a câmara mostra', async ({ page }) => {
  // A «câmara» é um canvas com o código desenhado, passado como vídeo.
  await desenharEan13(page, '9789722111348');
  await page.evaluate(() => {
    // Um canvas parado não dá imagens ao vídeo: é preciso redesenhá-lo, como uma câmara.
    const src = window.__codigo, cv = document.createElement('canvas');
    cv.width = src.width; cv.height = src.height;
    // Até o teste «apontar» ao código, só se vê branco: senão a app podia ler e fechar a
    // câmara antes de o teste ver que ela abriu.
    const g = cv.getContext('2d'); window.__apontar = false;
    setInterval(() => { if (window.__apontar) g.drawImage(src, 0, 0); else { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); } }, 50);
    // No protótipo, e não em navigator.mediaDevices: o WebKit pode recriar esse objeto, e a
    // troca perdia-se (a app pedia então a câmara a sério, que nos testes não existe).
    MediaDevices.prototype.getUserMedia = async () => cv.captureStream(20);
    // O procScan vive no módulo do Adicionar: vigia-se a pesquisa que ele faz a seguir
    // (lookupISBN, global do app.js), sem ir à internet nem gravar nada.
    window.__lidos = []; window.lookupISBN = async isbn => { window.__lidos.push(isbn); return null; };
  });
  await irPara(page, 'adicionar');
  await page.locator('#cam-scan-btn').click();
  await expect(page.locator('#cam-scan')).toHaveClass(/open/);
  await page.evaluate(() => { window.__apontar = true; });
  await expect.poll(() => page.evaluate(() => window.__lidos), { timeout: 10_000 }).toEqual(['9789722111348']);
  await expect(page.locator('#cam-scan')).not.toHaveClass(/open/);
  await expect(page.getByText('Câmara não suportada')).toHaveCount(0);
});
