#!/usr/bin/env node
/**
 * changelog.js — entradas do CHANGELOG em ficheiros separados (changelog.d/).
 *
 * Cada PR escreve a sua entrada num ficheiro novo em changelog.d/, em vez de
 * escrever no topo do CHANGELOG.md. Assim, dois PRs em paralelo nunca dão
 * conflito. Antes de cada versão, as entradas são juntadas.
 *
 *   node scripts/changelog.js ver               mostra o que vai entrar
 *   node scripts/changelog.js juntar            passa as entradas para o CHANGELOG.md
 *                                               (secção «[Não lançado]») e apaga-as
 *   node scripts/changelog.js verificar-pr BASE regras de um PR face a BASE
 *                                               (usado no GitHub: origin/main)
 *
 * Formato de cada entrada (changelog.d/<nome-curto>.md):
 *
 *   ### Título curto do que mudou
 *   - O que muda, escrito para quem usa a app.
 *   - …
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const raiz = path.join(__dirname, '..');
const pasta = path.join(raiz, 'changelog.d');
const changelog = path.join(raiz, '..', 'CHANGELOG.md');   // o CHANGELOG é comum às duas versões, na raiz do repositório
const MARCA = '## [Não lançado]\n';

/** Lista as entradas (sem o README), por ordem de nome. */
function entradas() {
  if (!fs.existsSync(pasta)) return [];
  return fs.readdirSync(pasta)
    .filter((f) => f !== 'README.md' && !f.startsWith('.'))
    .sort()
    .map((f) => ({ nome: f, texto: fs.readFileSync(path.join(pasta, f), 'utf8').replace(/\r\n/g, '\n') }));
}

/** Devolve a lista de problemas de formato (vazia se estiver tudo bem). */
function problemas() {
  const p = [];
  for (const { nome, texto } of entradas()) {
    if (!/^[a-z0-9][a-z0-9-]*\.md$/.test(nome)) p.push(`changelog.d/${nome}: o nome deve ser minúsculas, números e hífenes, e acabar em .md`);
    const linhas = texto.trim().split('\n');
    if (!/^### \S/.test(linhas[0] || '')) p.push(`changelog.d/${nome}: a primeira linha deve ser «### Título»`);
    if (!linhas.slice(1).some((l) => /^\s*- \S/.test(l))) p.push(`changelog.d/${nome}: falta pelo menos uma linha «- …»`);
    if (linhas.some((l) => /^#{1,2} /.test(l))) p.push(`changelog.d/${nome}: não uses títulos «#» nem «##» (só «###» e abaixo)`);
  }
  return p;
}

function juntar({ escrever }) {
  const lista = entradas();
  const mal = problemas();
  if (mal.length) { mal.forEach((m) => console.error(`✗ ${m}`)); return 1; }
  if (!lista.length) { console.log('Nada a juntar: changelog.d/ não tem entradas.'); return 0; }
  const atual = fs.readFileSync(changelog, 'utf8').replace(/\r\n/g, '\n');
  const i = atual.indexOf(MARCA);
  if (i < 0) { console.error('✗ O CHANGELOG.md não tem a secção «## [Não lançado]».'); return 1; }
  const bloco = lista.map((e) => e.texto.trim() + '\n').join('\n');
  // Entra logo a seguir ao título «[Não lançado]», antes das entradas que já lá estavam.
  const depois = atual.slice(i + MARCA.length).replace(/^\n+/, '');
  const novo = atual.slice(0, i) + MARCA + '\n' + bloco + '\n' + depois;
  if (!escrever) { process.stdout.write(bloco); console.log(`\n(${lista.length} entrada(s); nada foi alterado)`); return 0; }
  fs.writeFileSync(changelog, novo);
  for (const e of lista) fs.unlinkSync(path.join(pasta, e.nome));
  console.log(`✓ ${lista.length} entrada(s) passaram para o CHANGELOG.md: ${lista.map((e) => e.nome).join(', ')}`);
  console.log('  Faz commit do CHANGELOG.md e dos ficheiros apagados em changelog.d/.');
  return 0;
}

/**
 * Regras de um PR (comparado com a base):
 *  - não escreve diretamente no CHANGELOG.md (a não ser no PR que junta as entradas,
 *    que apaga ficheiros de changelog.d/);
 *  - se mexe na app, no servidor ou no nginx, traz uma entrada nova em changelog.d/.
 */
function verificarPr(base) {
  const diff = execFileSync('git', ['diff', '--name-status', '--no-renames', `${base}...HEAD`], { cwd: raiz, encoding: 'utf8' })
    .trim().split('\n').filter(Boolean).map((l) => { const [estado, ficheiro] = l.split('\t'); return { estado, ficheiro: ficheiro.replace(/^self-hosted\//, '') }; });
  const eEntrada = (f) => f.startsWith('changelog.d/') && f !== 'changelog.d/README.md';
  const novas = diff.filter((d) => eEntrada(d.ficheiro) && d.estado === 'A');
  const apagadas = diff.filter((d) => eEntrada(d.ficheiro) && d.estado === 'D');
  const mexeNoChangelog = diff.some((d) => d.ficheiro === 'CHANGELOG.md');
  const mexeNaApp = diff.some((d) => /^(frontend|pocketbase|nginx)\//.test(d.ficheiro));
  let falhas = 0;
  if (mexeNoChangelog && !apagadas.length) {
    console.error('✗ Este PR escreve diretamente no CHANGELOG.md. Põe a entrada num ficheiro novo em changelog.d/ (ver changelog.d/README.md).');
    falhas++;
  }
  if (mexeNaApp && !novas.length && !apagadas.length) {
    console.error('✗ Este PR muda a app, o servidor ou o nginx, mas não traz uma entrada nova em changelog.d/.');
    falhas++;
  }
  if (!falhas) {
    if (apagadas.length) console.log(`✓ PR que junta ${apagadas.length} entrada(s) ao CHANGELOG.md`);
    else if (novas.length) console.log(`✓ Entrada(s) nova(s): ${novas.map((d) => d.ficheiro).join(', ')}`);
    else console.log('✓ Sem mudanças na app: não precisa de entrada no changelog');
  }
  return falhas ? 1 : 0;
}

if (require.main === module) {
  const [cmd, arg] = process.argv.slice(2);
  let codigo;
  if (cmd === 'ver') codigo = juntar({ escrever: false });
  else if (cmd === 'juntar') codigo = juntar({ escrever: true });
  else if (cmd === 'verificar-pr' && arg) codigo = verificarPr(arg);
  else { console.error('Uso: node scripts/changelog.js ver | juntar | verificar-pr <base>'); codigo = 2; }
  process.exit(codigo);
}

module.exports = { problemas, entradas };
