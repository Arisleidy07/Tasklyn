import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeId, pickHumanName, emailName } from "../../src/lib/userNames.ts";

test("ids are never treated as names", () => {
  for (const id of ["GGFMsbfSud6YMwqZgQGwX15xeyhr", "user_123abc", "a3f9c0d2e4b6a8c0d2e4f6a8b0c2d4e6", "Xy7Lk2pQ9rTz3mNa8vBc"]) {
    assert.equal(looksLikeId(id), true, id);
  }
  for (const name of ["Ana Dueña", "Pedro", "maria.perez", "José Antonio Rodríguez", "arisleidy0712"]) {
    assert.equal(looksLikeId(name), false, name);
  }
});

test("pickHumanName skips ids and placeholders", () => {
  assert.equal(pickHumanName("GGFMsbfSud6YMwqZgQGwX15xeyhr", "...", "Pedro Técnico"), "Pedro Técnico");
  assert.equal(pickHumanName(undefined, "Cargando...", ""), null);
  assert.equal(emailName("maria.perez@gmail.com"), "maria.perez");
});
