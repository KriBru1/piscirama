import test from "node:test";
import assert from "node:assert/strict";
import { lireFavoris, ecrireFavoris } from "../site/favoris.js";

function memoire(initial) {
  const m = new Map(initial ? [["piscirama-favoris", initial]] : []);
  const s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  return () => s;
}

test("un favori enregistré est retrouvé à l'ouverture suivante", () => {
  const s = memoire();
  assert.equal(ecrireFavoris(s, new Set(["2916", "2939"])), true);
  assert.deepEqual([...lireFavoris(s)], ["2916", "2939"]);
});

test("aucun favori, ou contenu illisible : liste vide, pas d'erreur", () => {
  for (const contenu of [undefined, "pas du JSON", "null", '{"a":1}', "3"]) assert.equal(lireFavoris(memoire(contenu)).size, 0);
});

test("stockage interdit par le navigateur : l'app continue et le sait", () => {
  const interdit = () => { throw new Error("SecurityError"); };
  assert.equal(lireFavoris(interdit).size, 0);
  assert.equal(ecrireFavoris(interdit, new Set(["2916"])), false);
});
