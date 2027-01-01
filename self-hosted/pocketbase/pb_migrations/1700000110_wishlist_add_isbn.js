/// <reference path="../pb_data/types.d.ts" />

// ─────────────────────────────────────────────────────────
// Migração: adicionar campo `isbn` à coleção `wishlist`
// ─────────────────────────────────────────────────────────
// O frontend já envia o ISBN ao adicionar, editar e importar
// desejos (Goodreads/Calibre), mas a coleção não tinha o campo:
// o PocketBase ignorava-o e o ISBN perdia-se ao gravar.
//
// Com o campo, o ISBN fica guardado e passa a servir para:
//   • procurar duplicados na Wishlist pelo ISBN;
//   • levar o ISBN para o livro ao «Arrumar na estante»;
//   • comparar preços pelo ISBN (Wook, Bertrand, Amazon).
//
// Só acrescenta um campo opcional de texto. Não mexe em
// registos existentes (os ISBN antigos não chegaram a ser
// guardados, por isso não há nada para recuperar).
// ─────────────────────────────────────────────────────────

migrate((db) => {
  const dao = new Dao(db);
  const collection = dao.findCollectionByNameOrId("wishlist");

  // Idempotência: não duplicar se a migração já correu
  if (collection.schema.getFieldByName("isbn")) {
    return;
  }

  collection.schema.addField(new SchemaField({
    name: "isbn",
    type: "text",
    required: false,
    options: { max: 20 },
  }));

  dao.saveCollection(collection);

}, (db) => {
  const dao = new Dao(db);
  const collection = dao.findCollectionByNameOrId("wishlist");
  const field = collection.schema.getFieldByName("isbn");
  if (field) {
    collection.schema.removeField(field.id);
    dao.saveCollection(collection);
  }
});
