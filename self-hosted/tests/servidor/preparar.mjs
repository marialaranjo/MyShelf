// Prepara o PocketBase de teste antes dos testes: uma conta com convite,
// 3 livros e 1200 desejos (mais do dobro do limite antigo de 500 por pedido).
// A sessão fica em tests/.cache/sessao.json, para os testes entrarem sem Google.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PB = 'http://127.0.0.1:8095/api';
export const DESEJOS = 1200;
const SESSAO = join(dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'sessao.json');

async function pedido(metodo, caminho, corpo, token) {
  const r = await fetch(PB + caminho, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!r.ok) throw new Error(`${metodo} ${caminho} → ${r.status} ${await r.text()}`);
  return r.json();
}

export default async function preparar() {
  const adm = (await pedido('POST', '/admins/auth-with-password', { identity: 'admin@teste.local', password: 'Teste-admin-12345' })).token;

  // Entrar com email e palavra-passe só existe aqui, nos testes (em produção é só Google).
  const users = await pedido('GET', '/collections/users', null, adm);
  await pedido('PATCH', '/collections/users', { options: { ...users.options, allowEmailAuth: true } }, adm);

  const email = 'leitora@teste.local', password = 'Teste-leitora-12345';
  const u = await pedido('POST', '/collections/users/records', { email, password, passwordConfirm: password, name: 'Leitora' }, adm);
  await pedido('POST', '/collections/invites/records', { email, suspended: false, note: 'testes' }, adm);

  for (let i = 1; i <= 3; i++) {
    await pedido('POST', '/collections/books/records', { title: `Livro do servidor ${i}`, author: 'Autora', owner: u.id, status: 'nao-lido', quantity: 1 }, adm);
  }
  const lote = 25;
  for (let i = 0; i < DESEJOS; i += lote) {
    await Promise.all(Array.from({ length: Math.min(lote, DESEJOS - i) }, (_, k) =>
      pedido('POST', '/collections/wishlist/records', { title: `Desejo ${String(i + k + 1).padStart(4, '0')}`, author: 'Autor', status: 'desejado', priority: 'media', owner: u.id }, adm)));
  }

  const sessao = await pedido('POST', '/collections/users/auth-with-password', { identity: email, password });
  writeFileSync(SESSAO, JSON.stringify({ token: sessao.token, record: sessao.record, admin: adm }));
}
