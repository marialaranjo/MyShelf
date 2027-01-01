#!/usr/bin/env node
/**
 * validate.js — verificações rápidas antes de fundir um PR (corre também no
 * GitHub Actions, em .github/workflows/validar.yml). Sem dependências.
 *
 *   node scripts/validate.js
 *
 * O que verifica:
 *  1. Sintaxe JavaScript: frontend/app.js, frontend/sw.js, pb_hooks e
 *     pb_migrations do PocketBase, scripts/*.mjs.
 *  2. O index.html carrega o app.js com um <script src> e não tem JavaScript
 *     inline nem atributos on…= (a CSP bloqueia-os em produção).
 *  3. Os ficheiros que o index.html e o service worker pedem existem
 *     (app.js, ícones, manifest, letras).
 *  4. Cada ficheiro JavaScript ganha versão no endereço (scripts/versoes.mjs, no nginx/Dockerfile)
 *     (procura exatamente src="/app.js").
 *  5. Não há chaves de API do Google no código (AIza…).
 *  6. O script das páginas decide bem nos casos conhecidos.
 *  7. O nº de páginas lê-se bem da descrição física («349, [3] p.»).
 *  8. O CSV do Goodreads/Calibre lê-se bem (aspas, vírgulas, quebras de linha).
 *  9. As leituras do PocketBase lêem todas as páginas, não só as primeiras 500.
 * 10. Catraca da dívida técnica: os números guardados em scripts/catraca.json
 *     (linhas do app.js, variáveis globais, cores escritas à mão, catch vazios,
 *     inserções em HTML sem escape) só podem descer. Quando descem, fixa-se o
 *     ganho com:  node scripts/validate.js --baixar-catraca
 * 11. As entradas em changelog.d/ têm o formato certo («### Título» + «- …»).
 * 12. Modelos seguros: html`…` escapa o que insere e safeUrl recusa «javascript:».
 * 13. Leitor de códigos alojado: o ficheiro de ZXING_SRC existe, tem licença e não usa eval.
 * 14. Comparar títulos e separar título/autor (lib/texto.js).
 * 15. No Nginx, cada bloco com um add_header próprio inclui os cabeçalhos de segurança.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const raiz = path.join(__dirname, '..');
const rel = (p) => path.relative(raiz, p);
let falhas = 0;
const ok = (msg) => console.log(`  ✓ ${msg}`);
const erro = (msg) => { console.error(`  ✗ ${msg}`); falhas++; };
const ler = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');
const lista = (dir, re) => fs.existsSync(path.join(raiz, dir))
  ? fs.readdirSync(path.join(raiz, dir)).filter((f) => re.test(f)).map((f) => path.join(raiz, dir, f))
  : [];

// Carrega as funções de um módulo de frontend/lib/ (funções puras, sem imports) para as testar aqui.
const doModulo = (rel, nomes) => new Function(ler(rel).replace(/^export /gm, '') + `; return { ${nomes} };`)();

// 1) Sintaxe
console.log('1. Sintaxe JavaScript');
const ficheirosJs = [
  path.join(raiz, 'frontend/app.js'),
  path.join(raiz, 'frontend/sw.js'),
  ...lista('pocketbase/pb_hooks', /\.js$/),
  ...lista('pocketbase/pb_migrations', /\.js$/),
  ...lista('scripts', /\.(mjs|js)$/),
];
for (const f of ficheirosJs) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); ok(rel(f)); }
  catch (e) { erro(`${rel(f)}\n${(e.stderr || '').toString().trim()}`); }
}
// Os módulos de frontend/lib/ e frontend/views/ verificam-se como módulos (com import/export).
for (const f of [...lista('frontend/lib', /\.js$/), ...lista('frontend/views', /\.js$/)]) {
  const copia = path.join(require('os').tmpdir(), `validar-${path.basename(f, '.js')}-${process.pid}.mjs`);
  try { fs.copyFileSync(f, copia); execFileSync(process.execPath, ['--check', copia], { stdio: 'pipe' }); ok(`${rel(f)} (módulo)`); }
  catch (e) { erro(`${rel(f)}\n${(e.stderr || '').toString().trim()}`); }
  finally { fs.rmSync(copia, { force: true }); }
}

// 2) index.html compatível com a CSP
console.log('2. index.html e CSP');
const html = ler('frontend/index.html');
if (/<script[^>]+src="\/app\.js"/.test(html) && /<script type="module" src="\/lib\/ponte\.js"/.test(html)) ok('carrega /lib/ponte.js (módulo) e /app.js com <script src>');
else erro('o index.html deixou de carregar <script type="module" src="/lib/ponte.js"> e <script src="/app.js">');
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].filter((m) => m[1].trim());
if (!inline.length) ok('sem JavaScript inline'); else erro(`${inline.length} bloco(s) <script> inline — a CSP bloqueia-os`);
const handlers = html.match(/\son[a-z]+\s*=\s*["']/gi) || [];
if (!handlers.length) ok('sem atributos on…= (usa data-action)'); else erro(`atributos de evento inline: ${[...new Set(handlers)].join(', ')}`);

// 3) Ficheiros pedidos existem
console.log('3. Ficheiros pedidos pelo index.html e pelo service worker');
const pedidos = new Set();
for (const m of html.matchAll(/(?:src|href)="(\/[^"?#]+)/g)) pedidos.add(m[1]);
const sw = ler('frontend/sw.js');
const shell = (sw.match(/SHELL_FILES\s*=\s*\[([^\]]*)\]/) || [])[1] || '';
for (const m of shell.matchAll(/'([^']+)'/g)) if (m[1] !== '/') pedidos.add('/' + m[1].replace(/^\//, ''));
for (const p of pedidos) {
  if (p === '/' || p.startsWith('/api/') || p.startsWith('/c/')) continue;
  if (fs.existsSync(path.join(raiz, 'frontend', p))) ok(p); else erro(`${p} não existe em frontend/`);
}

// 4) Versão em cada ficheiro JavaScript (scripts/versoes.mjs, corrido pelo nginx/Dockerfile)
console.log('4. Versão em cada ficheiro JavaScript');
{
  const df = ['nginx/Dockerfile', 'nginx/dockerfile'].find((f) => fs.existsSync(path.join(raiz, f)));
  if (df && /RUN node scripts\/versoes\.mjs frontend/.test(ler(df)) && /COPY --from=versoes /.test(ler(df))) ok(`${df} corre scripts/versoes.mjs e usa o resultado`);
  else erro('o Dockerfile do nginx já não corre scripts/versoes.mjs (sem ele, os .js ficam sem versão)');
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'versoes-'));
  try {
    fs.cpSync(path.join(raiz, 'frontend'), tmp, { recursive: true });
    execFileSync(process.execPath, [path.join(raiz, 'scripts/versoes.mjs'), tmp], { stdio: 'pipe' });
    const lerT = (r) => fs.readFileSync(path.join(tmp, r), 'utf8');
    const semVersao = [];
    for (const m of lerT('index.html').matchAll(/<script\b[^>]*\bsrc="(\/[^"]+\.js[^"]*)"/g)) if (!/\?v=[0-9a-f]{10}$/.test(m[1])) semVersao.push(`index.html: ${m[1]}`);
    const modulos = [];
    const andar = (d) => { for (const f of fs.readdirSync(path.join(tmp, d), { withFileTypes: true })) { const r = path.posix.join(d, f.name); if (f.isDirectory()) andar(r); else if (r.endsWith('.js')) modulos.push(r); } };
    andar('lib'); if (fs.existsSync(path.join(tmp, 'views'))) andar('views');
    for (const r of modulos) for (const m of lerT(r).matchAll(/\b(?:from|import)\s*\(?\s*['"]((?:\.{1,2})?\/[^'"]+)['"]/g)) if (!/\?v=[0-9a-f]{10}$/.test(m[1])) semVersao.push(`${r}: ${m[1]}`);
    const shell = (lerT('sw.js').match(/SHELL_FILES = \[([^\]]*)\]/) || [])[1] || '';
    for (const m of shell.matchAll(/'([^']+\.js(?:\?[^']*)?)'/g)) if (!/\?v=[0-9a-f]{10}$/.test(m[1])) semVersao.push(`sw.js: ${m[1]}`);
    if (!/CACHE_NAME = '[^']+-[0-9a-f]{10}'/.test(lerT('sw.js'))) semVersao.push('sw.js: CACHE_NAME sem impressão');
    if (semVersao.length) erro(`sem versão: ${semVersao.join(', ')}`);
    else ok(`index.html, ${modulos.length} módulo(s) de lib/ e views/ e a lista do service worker, todos com versão`);
  } catch (e) { erro(`scripts/versoes.mjs falhou: ${(e.stderr || e.message).toString().trim()}`); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// 4b) Scripts do PowerShell com BOM UTF-8 (sem ele, o PowerShell 5.1 estraga os acentos)
for (const f of lista('scripts', /\.ps1$/)) {
  const b = fs.readFileSync(f);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) ok(`${rel(f)} tem BOM UTF-8`); else erro(`${rel(f)} sem BOM UTF-8 — os acentos aparecem mal no PowerShell 5.1`);
}

// 5) Segredos
console.log('5. Chaves de API');
const suspeitos = [];
const percorrer = (dir) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', 'fonts'].includes(f.name)) continue;
    const p = path.join(dir, f.name);
    if (f.isDirectory()) percorrer(p);
    else if (/\.(js|mjs|html|json|yml|yaml|md|template|conf)$/.test(f.name) && /AIza[0-9A-Za-z_-]{30,}/.test(fs.readFileSync(p, 'utf8'))) suspeitos.push(rel(p));
  }
};
percorrer(raiz);
if (!suspeitos.length) ok('nenhuma chave Google (AIza…) no código'); else erro(`possível chave em: ${suspeitos.join(', ')}`);

// 6) Script das páginas
console.log('6. Script das páginas (decisões)');
const casos = `
  import { decidir, isbn13 } from ${JSON.stringify(path.join(raiz, 'scripts/backfill-pages.mjs'))};
  const t = [
    [decidir({title:'Ensaio sobre a Cegueira',isbn:'9722111349'},{title:'Ensaio Sobre a Cegueira',number_of_pages:310,isbn_13:['9789722111348']}).decisao,'gravar'],
    [decidir({title:'Os Maias',isbn:'9789720046123'},{title:'Os Maias',number_of_pages:700,isbn_13:['9789720000000']}).decisao,'rever'],
    [decidir({title:'O Evangelho',isbn:'9789722035637'},{title:'Outro livro',number_of_pages:200,isbn_13:['9789722035637']}).decisao,'rever'],
    [decidir({title:'X',isbn:'9789896655555'},{title:'X',isbn_13:['9789896655555']}).decisao,'manual'],
    [decidir({title:'X',isbn:'9789999999990'},null).decisao,'manual'],
    [isbn13('0141036141'),'9780141036144'],
  ];
  const mal = t.filter(([a,b]) => a !== b);
  if (mal.length) { console.error(JSON.stringify(mal)); process.exit(1); }`;
try { execFileSync(process.execPath, ['--input-type=module', '-e', casos], { stdio: 'pipe' }); ok('6 casos certos'); }
catch (e) { erro(`casos errados: ${(e.stderr || '').toString().trim()}`); }

// 7) Nº de páginas a partir da descrição física (UNIMARC 215 / Open Library «pagination»)
console.log('7. Páginas a partir de «349, [3] p.» e semelhantes');
{
  let pagesFromExtent;
  try { ({ pagesFromExtent } = doModulo('frontend/lib/livros.js', 'pagesFromExtent')); } catch (e) { erro(`frontend/lib/livros.js: ${e.message}`); }
  if (!pagesFromExtent) erro('pagesFromExtent não encontrada em frontend/lib/livros.js');
  else {
    const t = [['349, [3] p.',349],['XII, 258 p.',258],['[36] p.',36],['p. 183-207',null],['1 v.',null],['2 vol., pag. var.',null],
               ['887 p',887],['[1] p. il.: 169, [1] p.',169],['[2], IV, 182 p.',182],['1 microficha',null],['320 p. ; 23 cm',320],['',null]];
    const mal = t.filter(([a, e]) => pagesFromExtent(a) !== e);
    if (mal.length) erro(`casos errados: ${JSON.stringify(mal)}`); else ok(`${t.length} casos certos`);
  }
}

// 8) Importar CSV (Goodreads/Calibre): aspas, vírgulas e quebras de linha; ISBN-10 → 13
console.log('8. Importar CSV (Goodreads/Calibre)');
{
  let parseCsv, isbnNorm;
  try { ({ parseCsv, isbnNorm } = doModulo('frontend/lib/livros.js', 'parseCsv, isbnNorm')); } catch (e) { erro(`frontend/lib/livros.js: ${e.message}`); }
  if (!parseCsv || !isbnNorm) erro('parseCsv/isbnNorm não encontradas em frontend/lib/livros.js');
  else {
    const csv = '\uFEFFTitle,ISBN13,My Review\r\n"Um, dois","=""9780141036144""","linha 1\nlinha ""2"""\r\n\r\n';
    const r = parseCsv(csv);
    const t = [[r.length, 1], [r[0].Title, 'Um, dois'], [isbnNorm(r[0].ISBN13), '9780141036144'], [r[0]['My Review'], 'linha 1\nlinha "2"'],
               [isbnNorm('0141036141'), '9780141036144'], [isbnNorm('972-21-1134-9'), '9789722111348'], [isbnNorm('123'), '']];
    const mal = t.filter(([a, e]) => a !== e);
    if (mal.length) erro(`casos errados: ${JSON.stringify(mal)}`); else ok(`${t.length} casos certos`);
  }
}

// 9) Leituras do PocketBase lêem todas as páginas (o servidor devolve no máximo 500 por pedido)
console.log('9. Leituras do PocketBase com paginação');
{
  const src = fs.readFileSync(path.join(raiz, 'frontend/app.js'), 'utf8');
  const i = src.indexOf('async getAll(col)');
  const corpo = i < 0 ? '' : src.slice(i, src.indexOf('\n  },', i));
  if (!corpo) erro('PB.getAll não encontrado no app.js');
  else if (!/page=\$\{page\}/.test(corpo) || !/totalPages/.test(corpo)) erro('PB.getAll só lê a primeira página: a partir de 500 registos, os mais antigos desaparecem');
  else ok('PB.getAll pede página a página até totalPages');
}

// 10) Catraca: a dívida técnica só pode descer
console.log('10. Catraca da dívida técnica (só pode descer)');
{
  const app = ler('frontend/app.js');
  const idx = ler('frontend/index.html');
  // Os módulos (lib/ e views/) contam como o app.js: passar código para um módulo não pode esconder dívida.
  const modulos = [...lista('frontend/lib', /\.js$/), ...lista('frontend/views', /\.js$/)].map((f) => fs.readFileSync(f, 'utf8'));
  const js = [app, ...modulos].join('\n');
  // Variáveis globais: declarações let/var no topo do app.js (coluna 0), contando
  // cada nome de «let a=1, b=2;» em separado.
  let globais = 0;
  for (const m of app.matchAll(/^(?:let|var)\s+([^;\n]*)/gm)) {
    let d = 0, n = 1;
    for (const c of m[1]) { if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; else if (c === ',' && !d) n++; }
    globais += n;
  }
  // Cores escritas à mão (#rgb, #rrggbb, #rrggbbaa), sem contar entidades como &#039;
  const cores = (s) => (s.match(/(?<![&\w])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g) || []).length;
  // Inserções ${…} em linhas com HTML que não passam por escHtml/escAttr.
  // É uma aproximação (também conta números e modelos encaixados), mas é estável:
  // serve para ver se o número sobe, não para provar que há uma falha.
  // Os modelos html`…` escapam por omissão: as inserções lá dentro não contam.
  const semHtmlSeguro = (src) => {
    let out = '', i = 0;
    const saltarModelo = (k) => {          // k aponta para depois do ` de abertura; devolve o índice depois do ` de fecho
      while (k < src.length) {
        if (src[k] === '\\') { k += 2; continue; }
        if (src[k] === '`') return k + 1;
        if (src[k] === '$' && src[k + 1] === '{') {
          let d = 1; k += 2;
          while (k < src.length && d) {
            if (src[k] === '`') { k = saltarModelo(k + 1); continue; }
            if (src[k] === '{') d++; else if (src[k] === '}') d--;
            k++;
          }
          continue;
        }
        k++;
      }
      return k;
    };
    while (i < src.length) {
      const j = src.indexOf('html`', i);
      if (j < 0 || /[\w$]/.test(src[j - 1] || '')) { if (j < 0) { out += src.slice(i); break; } out += src.slice(i, j + 5); i = j + 5; continue; }
      const fim = saltarModelo(j + 5);
      out += src.slice(i, j) + src.slice(j, fim).replace(/[^\n]/g, ' ');   // mantém as quebras de linha
      i = fim;
    }
    return out;
  };
  let semEscape = 0;
  for (const l of semHtmlSeguro(js).split('\n')) {
    if (!/<\/?[a-zA-Z]/.test(l)) continue;
    for (const m of l.matchAll(/\$\{\s*([^}]*)/g)) if (!/^esc(?:Html|Attr)\(/.test(m[1])) semEscape++;
  }
  const agora = {
    'linhas do app.js': (app.match(/\n/g) || []).length,
    'variáveis globais': globais,
    'cores escritas à mão (index.html + JS)': cores(idx) + cores(js),
    'catch vazios': (js.match(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/g) || []).length,
    'inserções em HTML sem escHtml/escAttr': semEscape,
  };
  const fich = path.join(raiz, 'scripts/catraca.json');
  const guardado = fs.existsSync(fich) ? JSON.parse(fs.readFileSync(fich, 'utf8')) : null;
  if (!guardado) erro('scripts/catraca.json não existe');
  else {
    let subiu = 0, desceu = 0;
    for (const [nome, valor] of Object.entries(agora)) {
      const limite = guardado.limites[nome];
      if (limite === undefined) { erro(`${nome}: sem limite em scripts/catraca.json`); subiu++; }
      else if (valor > limite) { erro(`${nome}: ${valor} (o limite é ${limite}; subiu ${valor - limite})`); subiu++; }
      else if (valor < limite) { ok(`${nome}: ${valor} (desceu ${limite - valor} — bom trabalho)`); desceu++; }
      else ok(`${nome}: ${valor}`);
    }
    if (process.argv.includes('--baixar-catraca')) {
      if (subiu) erro('a catraca não baixa enquanto algum número estiver acima do limite');
      else if (!desceu) ok('nada a baixar: os números estão iguais aos limites');
      else {
        guardado.limites = agora;
        guardado.atualizado = new Date().toISOString().slice(0, 10);
        fs.writeFileSync(fich, JSON.stringify(guardado, null, 2) + '\n');
        ok('scripts/catraca.json atualizado com os números mais baixos: inclui-o no commit');
      }
    } else if (desceu && !subiu) {
      console.log('  → Para fixar o ganho: node scripts/validate.js --baixar-catraca (e faz commit do scripts/catraca.json)');
    }
  }
}

// 11) Entradas do changelog em changelog.d/
console.log('11. Entradas em changelog.d/');
{
  const { problemas, entradas } = require('./changelog.js');
  const mal = problemas();
  if (mal.length) mal.forEach(erro);
  else ok(`${entradas().length} entrada(s) com o formato certo`);
}

// 12) Modelos seguros: html`…`, raw() e safeUrl()
console.log('12. Modelos seguros (html`…` e safeUrl)');
{
  let html, raw, safeUrl;
  try { ({ html, raw, safeUrl } = doModulo('frontend/lib/html.js', 'html, raw, safeUrl')); } catch (e) { erro(`frontend/lib/html.js: ${e.message}`); }
  if (!html || !raw || !safeUrl) erro('html/raw/safeUrl não encontradas em frontend/lib/html.js');
  else {
    const mau = `"'><img src=x onerror=alert(1)>`;
    const t = [
      [String(html`<b title="${mau}">${mau}</b>`), '<b title="&quot;&#39;&gt;&lt;img src=x onerror=alert(1)&gt;">&quot;&#39;&gt;&lt;img src=x onerror=alert(1)&gt;</b>'],
      [String(html`<i>${raw('<b>ok</b>')}</i>`), '<i><b>ok</b></i>'],
      [String(html`<ul>${['a<', 'b'].map((x) => html`<li>${x}</li>`)}</ul>`), '<ul><li>a&lt;</li><li>b</li></ul>'],
      [String(html`${null}${undefined}${false}${0}`), '0'],
      [safeUrl('javascript:alert(1)'), ''], [safeUrl(' JaVa\tScRiPt:alert(1)'), ''], [safeUrl('data:text/html,x'), ''], [safeUrl('//mau.example'), ''],
      [safeUrl('https://covers.openlibrary.org/b/id/1-M.jpg'), 'https://covers.openlibrary.org/b/id/1-M.jpg'],
      [safeUrl('/c/capa.jpg'), '/c/capa.jpg'], [safeUrl('data:image/png;base64,AA'), 'data:image/png;base64,AA'],
    ];
    const mal = t.filter(([a, e]) => a !== e);
    if (mal.length) erro(`casos errados: ${JSON.stringify(mal)}`); else ok(`${t.length} casos certos`);
  }
}

// 13) Leitor de códigos de barras alojado (o iPhone não tem BarcodeDetector)
console.log('13. Leitor de códigos alojado (ZXing)');
{
  const m = ler('frontend/app.js').match(/const ZXING_SRC\s*=\s*'\/(vendor\/[^']+)'/);
  const f = m && path.join(raiz, 'frontend', m[1]);
  if (!m) erro('ZXING_SRC não encontrado no app.js');
  else if (!fs.existsSync(f)) erro(`frontend/${m[1]} não existe (o ZXING_SRC aponta para ele)`);
  else {
    const js = fs.readFileSync(f, 'utf8');
    if (/\beval\(|new Function\(/.test(js)) erro(`frontend/${m[1]} usa eval/new Function, que a CSP recusa`);
    else if (!fs.existsSync(path.join(raiz, 'frontend/vendor/zxing-LICENSE.txt'))) erro('falta frontend/vendor/zxing-LICENSE.txt');
    else ok(`frontend/${m[1]} existe, com licença, sem eval`);
  }
}

// 14) Comparar títulos e separar título/autor (lib/texto.js)
console.log('14. Comparar títulos e separar título e autor');
{
  let t0;
  try { t0 = doModulo('frontend/lib/texto.js', 'normTitle, sameTitle, titleSimilar, proposeWishSplit'); } catch (e) { erro(`frontend/lib/texto.js: ${e.message}`); }
  if (t0) {
    const { normTitle, sameTitle, titleSimilar, proposeWishSplit } = t0;
    const p = proposeWishSplit({ id: 'w1', title: 'A Biblioteca da Meia-Noite Matt Haig', author: '' }, [{ title: 'A Biblioteca da Meia-Noite', authors: ['Matt Haig'] }], 'Google Books');
    const t = [
      [normTitle('  Ensaio sobre a Cegueira!  '), 'ensaio sobre a cegueira'], [sameTitle('Os Maias', 'os maias: episódios'), true],
      [titleSimilar('Klara e o Sol', 'Klara e o Sol (edição especial)'), true], [titleSimilar('Os Maias', 'A Cidade e as Serras'), false],
      [p && `${p.after.title} | ${p.after.author}`, 'A Biblioteca da Meia-Noite | Matt Haig'],
      [proposeWishSplit({ id: 'w2', title: 'Yellowface', author: 'R.F. Kuang' }, [{ title: 'Yellowface', authors: ['R.F. Kuang'] }], 'x'), null],
    ];
    const mal = t.filter(([a, e]) => a !== e);
    if (mal.length) erro(`casos errados: ${JSON.stringify(mal)}`); else ok(`${t.length} casos certos`);
  }
}

// 15) No Nginx, um add_header dentro de um bloco anula todos os que vêm de fora:
// cada bloco que tenha um tem de incluir também o cabecalhos.conf.
console.log('15. Cabeçalhos de segurança do Nginx');
{
  const conf = ler('nginx/nginx.conf.template').replace(/#.*$/gm, '').replace(/\$\{\w+\}/g, 'VAR');
  const pilha = [{ nome: 'raiz', txt: '' }], sem = [];
  let nServer = 0;
  for (const p of conf.split(/([{};])/)) {
    const topo = pilha[pilha.length - 1];
    if (p === '{') { const nome = topo.txt.split(';').pop().trim(); pilha.push({ nome, txt: '' }); }
    else if (p === '}') {
      const b = pilha.pop();
      const inclui = /include\s+\/etc\/nginx\/cabecalhos\.conf/.test(b.txt);
      if (b.nome === 'server' && inclui) nServer++;
      if (/\badd_header\s/.test(b.txt) && !inclui) sem.push(b.nome);
      pilha[pilha.length - 1].txt += ';';
    } else topo.txt += p;
  }
  if (sem.length) erro(`com add_header mas sem cabecalhos.conf: ${sem.join(', ')}`);
  else if (!nServer) erro('o bloco server do nginx.conf.template não inclui o cabecalhos.conf');
  else if (!/COPY nginx\/cabecalhos\.conf /.test(ler('nginx/Dockerfile'))) erro('o nginx/Dockerfile não copia o cabecalhos.conf');
  else if (!['Content-Security-Policy', 'Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options'].every((h) => ler('nginx/cabecalhos.conf').includes(`add_header ${h} `))) erro('falta um cabeçalho essencial no cabecalhos.conf');
  else ok('todos os blocos com add_header incluem os cabeçalhos de segurança');
}

console.log(falhas ? `\n✗ ${falhas} problema(s)` : '\n✓ Tudo certo');
process.exit(falhas ? 1 : 0);
