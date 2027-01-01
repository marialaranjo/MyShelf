/// <reference path="../pb_data/types.d.ts" />

// ── GET /api/copia-seguranca — quando foi feita a última cópia? ──────────
// Para a área de Administração da app. Só responde a quem está na coleção
// "admins", e só diz a data: não dá nomes nem deixa descarregar, criar,
// apagar ou restaurar cópias. Isso continua só no painel /_/.
// Conta a cópia mais recente que está em Settings → Backups.
//
// Nota: no PocketBase 0.22 cada handler corre isolado, por isso tudo o que
// a rota usa está dentro dela.

routerAdd("GET", "/api/copia-seguranca", (c) => {
  const eu = c.get("authRecord");
  try {
    $app.dao().findFirstRecordByFilter("admins", "user = {:id}", { id: eu.id });
  } catch (_) {
    throw new ForbiddenError("Só para quem administra.");
  }

  let ultima = 0;
  const pasta = $app.newBackupsFilesystem();
  try {
    for (const f of pasta.list("")) {
      if (String(f.key).endsWith(".zip")) ultima = Math.max(ultima, f.modTime.unixMilli());
    }
  } finally {
    pasta.close();
  }

  c.response().header().set("Cache-Control", "no-store");
  return c.json(200, { ultima: ultima ? new Date(ultima).toISOString() : null });
}, $apis.requireRecordAuth("users"));
