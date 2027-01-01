// Sessões de leitura. Funções puras (sem DOM, sem rede, sem estado, sem imports).
// Testadas pelo scripts/validate.js.
//
// Cada sessão é um registo de «reading_sessions»: { book, date, duration (ms), pagesStart, pagesEnd, manual }.
// Antes eram uma lista JSON em livro.readingSessions. A app já não escreve lá, mas continua a ler:
// pode haver sessões que só existem no livro (cópias antigas, ou enviadas por um aparelho atrasado).
const lista = v => {
  try { for (let i = 0; i < 2 && typeof v === 'string'; i++) v = JSON.parse(v || '[]'); } catch { return []; }
  return Array.isArray(v) ? v : [];
};

// Todas as sessões dos livros que existem, cada uma uma só vez, com o livro em `livro`.
export function juntarSessoes(livros, registos) {
  const porId = new Map(livros.map(b => [b.id, b])), vistas = new Set(), todas = [];
  const juntar = (s, livro) => {
    const t = Date.parse((s && s.date) || ''); if (!livro || isNaN(t)) return;
    const chave = livro.id + '|' + t; if (vistas.has(chave)) return;
    vistas.add(chave); todas.push({ ...s, livro });
  };
  for (const s of registos) juntar(s, porId.get(s.book));
  for (const b of livros) for (const s of lista(b.readingSessions)) juntar(s, b);
  return todas;
}

// O dia no relógio de quem lê: «2026-11-31» = 31 de dezembro (o mês conta a partir de 0).
export function diaLocal(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// A página escrita em «Li hoje»: { pagina } (0 = não disse) ou { erro }.
export function lerPagina(escrito, total) {
  const s = String(escrito == null ? '' : escrito).trim();
  if (!s) return { pagina: 0 };
  if (!/^\d+$/.test(s) || !+s) return { erro: 'Escreve só o número da página, por exemplo 120.' };
  if (total > 0 && +s > total) return { erro: `Este livro tem ${total} páginas.` };
  return { pagina: +s };
}
