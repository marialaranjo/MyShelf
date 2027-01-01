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


// TEMPORÁRIO: diagnóstico da falha no iPhone (WebKit). Sai antes do merge.
for (const modo of ['objeto', 'prototipo']) test(`diagnóstico da câmara (${modo})`, async ({ page }, info) => {
  const linhas = []; page.on('console', m => linhas.push(m.text()));
  await desenharEan13(page, '9789722111348');
  await page.evaluate(m => {
    const src = window.__codigo, cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height;
    setInterval(() => cv.getContext('2d').fillRect(0, 0, 9, 9), 50);
    window.__chamadas = [];
    const falso = async () => { window.__chamadas.push('falso'); try { const st = cv.captureStream(20); window.__chamadas.push('stream ' + st.getTracks().length); return st; } catch (e) { window.__chamadas.push('erro ' + e); throw e; } };
    if (m === 'objeto') navigator.mediaDevices.getUserMedia = falso; else MediaDevices.prototype.getUserMedia = falso;
  }, modo);
  const ver = () => page.evaluate(() => ({ proprio: Object.hasOwn(navigator.mediaDevices, 'getUserMedia'), fonte: String(navigator.mediaDevices.getUserMedia).slice(0, 40), chamadas: window.__chamadas, aberto: document.getElementById('cam-scan')?.className, toast: document.getElementById('toast')?.textContent, online: navigator.onLine }));
  const a = await ver(); await irPara(page, 'adicionar'); const b = await ver();
  await page.locator('#cam-scan-btn').click(); await page.waitForTimeout(300); const c = await ver(); await page.waitForTimeout(3000); const e = await ver();
  console.log('DIAG', info.project.name, modo, JSON.stringify({ a, b, c, e, linhas }));
  await page.evaluate(() => closeCameraScan?.()).catch(() => {});
});
