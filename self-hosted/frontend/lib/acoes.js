// Ações dos botões (data-action) registadas pelos módulos de views/.
// O app.js consulta ACOES antes do seu switch: cada ecrã que passa a módulo regista
// aqui as suas ações, e o switch encolhe.
//   registar({ openWishDups: () => openWishDups(), setWishTab: ({ id }) => setWishTab(id) })
// Cada ação recebe { id, id2, arg, idx, el, e } do botão carregado.
export const ACOES = Object.create(null);

export function registar(acoes) {
  for (const [nome, fn] of Object.entries(acoes)) {
    if (ACOES[nome]) throw new Error(`ação «${nome}» registada duas vezes`);
    ACOES[nome] = fn;
  }
}
