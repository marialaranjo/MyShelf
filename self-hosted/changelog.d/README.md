# changelog.d/

Entradas da versão `self-hosted`. Cada PR escreve aqui a sua entrada do CHANGELOG, num ficheiro **novo**. Assim, dois PRs abertos ao mesmo tempo nunca dão conflito no `CHANGELOG.md` da raiz.

## Como escrever uma entrada

Cria `self-hosted/changelog.d/<nome-curto>.md` (minúsculas, números e hífenes), por exemplo `changelog.d/wishlist-duplicados.md`:

```markdown
### Wishlist: procurar duplicados
- Novo botão «Procurar duplicados» na Wishlist.
- Nada muda sem rever e confirmar.
```

- A primeira linha é `### Título`.
- Depois, uma ou mais linhas `- …`, escritas para quem usa a app.
- Não escrevas no `CHANGELOG.md` diretamente: o GitHub recusa.

## Antes de cada versão

As entradas passam para o `CHANGELOG.md`, na secção «[Não lançado]», num PR pequeno:

```bash
node scripts/changelog.js ver      # mostra o que vai entrar, sem mudar nada
node scripts/changelog.js juntar   # escreve no CHANGELOG.md e apaga as entradas
```

## O que o GitHub verifica

- O formato de cada entrada (`scripts/validate.js`).
- Um PR que mude `frontend/`, `pocketbase/` ou `nginx/` (dentro de `self-hosted/`) tem de trazer uma entrada nova aqui.
- Um PR não pode escrever no `CHANGELOG.md`, exceto o que junta as entradas.
