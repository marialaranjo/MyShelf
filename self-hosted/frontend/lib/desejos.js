// Filtrar a Wishlist por prioridade e por autor. Funções puras (sem DOM, sem rede, sem estado,
// sem imports). Testadas pelo scripts/validate.js.
export const PRIORIDADES = [['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']];
export const SEM = '-';   // «Sem prioridade» e «Sem autor»

const chave = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Os desejos antigos têm «média», com acento.
export function chavePrioridade(p) { const k = chave(p); return PRIORIDADES.some(([v]) => v === k) ? k : SEM; }
// «Neil Gaiman, Terry Pratchett» são dois autores: o desejo aparece em ambos.
export function autoresDoDesejo(w) {
  const m = new Map();
  for (const parte of String(w.author || '').split(/[,;]/)) { const k = chave(parte); if (k && !m.has(k)) m.set(k, parte.trim().replace(/\s+/g, ' ')); }
  return m.size ? [...m].map(([k, nome]) => ({ chave: k, nome })) : [{ chave: SEM, nome: 'Sem autor' }];
}
export function filtrarDesejos(lista, { prioridade = '', autor = '' } = {}) {
  return lista.filter(w => (!prioridade || chavePrioridade(w.priority) === prioridade) && (!autor || autoresDoDesejo(w).some(a => a.chave === autor)));
}
// [{ chave, nome, n }] por ordem alfabética, com «Sem autor» no fim.
export function autoresDosDesejos(lista) {
  const m = new Map();
  for (const w of lista) for (const a of autoresDoDesejo(w)) { const x = m.get(a.chave); if (x) x.n++; else m.set(a.chave, { ...a, n: 1 }); }
  return [...m.values()].sort((a, b) => (a.chave === SEM) - (b.chave === SEM) || a.nome.localeCompare(b.nome, 'pt', { sensitivity: 'base' }));
}
