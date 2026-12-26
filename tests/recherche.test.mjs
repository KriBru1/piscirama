import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chercherPiscines } from "../site/recherche.js";

const { piscines } = JSON.parse(readFileSync(new URL("../donnees/piscines.json", import.meta.url)));
const noms = (saisie) => chercherPiscines(piscines, saisie).map((p) => p.nom.trim());

test("accents, majuscules, tirets et apostrophes ne comptent pas", () => {
  assert.deepEqual(noms("chateau landon"), ["Piscine Château-Landon"]);
  assert.deepEqual(noms("HEBERT"), ["Piscine Hébert"]);
  assert.deepEqual(noms("piscine d’auteuil"), ["Piscine d'Auteuil"]);
});

test("un début de mot suffit, dans n'importe quel ordre", () => {
  assert.deepEqual(noms("pail"), ["Piscine Edouard Pailleron"]);
  assert.deepEqual(noms("vallerey geor"), ["Piscine Georges-Vallerey"]);
  assert.equal(noms("georges").length, 4);
});

test("l'ancien nom ou le quartier entre parenthèses fonctionne aussi", () => {
  assert.match(noms("champerret")[0], /Gestring/);
  assert.match(noms("les halles")[0], /Berlioux/);
});

test("chaque piscine se retrouve par son nom complet", () => {
  for (const p of piscines) assert.ok(chercherPiscines(piscines, p.nom).includes(p), p.nom);
});

test("une adresse, un mot courant ou une lettre seule ne proposent aucune piscine", () => {
  for (const s of ["", " ", "p", "piscine", "de la", "12 rue Georges Pitard", "place d'Italie"]) assert.deepEqual(noms(s), [], s);
});
