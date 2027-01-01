/// <reference path="../pb_data/types.d.ts" />

// ════════════════════════════════════════════════════════════════════
//  Migração: coleção `reading_sessions`, um registo por sessão de leitura
//
//  Antes, as sessões eram uma lista JSON dentro do livro
//  (books.readingSessions), reescrita inteira a cada sessão: dois
//  aparelhos a registar no mesmo livro podiam apagar a sessão um do outro.
//
//    • book       — o livro (apagar o livro apaga as suas sessões, como antes)
//    • date       — quando acabou (texto ISO, como as outras datas)
//    • duration   — milissegundos no cronómetro (0 = «Li hoje»)
//    • pagesStart — página em que estava antes
//    • pagesEnd   — página em que ficou (0 = não foi dita)
//    • manual     — marcada em «Li hoje», sem cronómetro
//    • owner      — o dono; só ele lê e escreve
//
//  Copia o histórico de cada livro. NÃO apaga nem altera
//  books.readingSessions: fica como cópia, e a app continua a lê-lo para
//  mostrar o que lá esteja e não tenha passado para aqui.
//
//  Idempotente: não recria a coleção nem repete uma sessão já copiada
//  (mesmo livro e mesma data). Seguro repetir.
// ════════════════════════════════════════════════════════════════════

migrate((db) => {
  const dao = new Dao(db);

  let col;
  try {
    col = dao.findCollectionByNameOrId("reading_sessions");
  } catch (e) {
    const regra = '@request.auth.id != "" && owner = @request.auth.id';
    col = new Collection({
      name: "reading_sessions",
      type: "base",
      listRule: regra,
      viewRule: regra,
      createRule: regra,
      updateRule: regra,
      deleteRule: regra,
      schema: [
        {
          name: "book",
          type: "relation",
          required: true,
          options: {
            collectionId: dao.findCollectionByNameOrId("books").id,
            cascadeDelete: true,
            minSelect: null,
            maxSelect: 1,
            displayFields: null,
          },
        },
        { name: "date",       type: "text", required: true },
        { name: "duration",   type: "number" },
        { name: "pagesStart", type: "number" },
        { name: "pagesEnd",   type: "number" },
        { name: "manual",     type: "bool" },
        { name: "owner",      type: "text" },
      ],
      indexes: [
        "CREATE INDEX idx_reading_sessions_book  ON reading_sessions (book)",
        "CREATE INDEX idx_reading_sessions_owner ON reading_sessions (owner)",
      ],
    });
    dao.saveCollection(col);
  }

  const inteiro = (v) => Math.max(0, Math.round(Number(v) || 0));
  let copiadas = 0, semData = 0;
  for (const livro of dao.findRecordsByFilter("books", "id != ''", "", 0, 0)) {
    let lista = [];
    try {
      lista = JSON.parse(livro.getString("readingSessions") || "[]");
      if (typeof lista === "string") lista = JSON.parse(lista || "[]");   // codificado duas vezes
    } catch (e) {
      console.log("[sessões] livro " + livro.id + ": histórico ilegível, fica como está");
    }
    if (!Array.isArray(lista) || !lista.length) continue;

    const vistas = {};
    for (const s of dao.findRecordsByFilter("reading_sessions", "book = {:b}", "", 0, 0, { b: livro.id })) {
      vistas[Date.parse(s.getString("date"))] = true;
    }
    for (const s of lista) {
      const quando = Date.parse((s && s.date) || "");
      if (isNaN(quando)) { semData++; continue; }
      if (vistas[quando]) continue;
      vistas[quando] = true;
      const rec = new Record(col);
      rec.set("book", livro.id);
      rec.set("date", String(s.date));
      rec.set("duration", inteiro(s.duration));
      rec.set("pagesStart", inteiro(s.pagesStart));
      rec.set("pagesEnd", inteiro(s.pagesEnd));
      rec.set("manual", !!s.manual);
      rec.set("owner", livro.getString("owner"));
      dao.saveRecord(rec);
      copiadas++;
    }
  }
  console.log("[sessões] copiadas: " + copiadas + (semData ? "; sem data válida (ficam só no livro): " + semData : ""));

}, (db) => {
  // Reverter não apaga a coleção: perdiam-se as sessões registadas depois da
  // migração, que já não estão no livro. A versão anterior da app ignora-a.
});
