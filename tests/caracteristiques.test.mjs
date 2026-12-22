// Tests de la lecture des bassins, et de leur affichage. Lancer avec : npm test
// Les pages sont des extraits réels de fiches paris.fr (22/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireBassins, lireDecouvrable, completerCaracteristiques } from "../scripts/caracteristiques.mjs";
import { texteLongueurs, correspond } from "../site/bassins.js";

const page = (nom) => readFileSync(new URL(`./pages/fiche-${nom}-bassins.html`, import.meta.url), "utf8");

test("bassins : chaque longueur est rattachée au bon bassin", () => {
  assert.deepEqual(lireBassins(page("keller")).map((b) => [b.nom, b.longueur_m]), [["Bassin apprentissage", 15], ["Bassin Sportif", 50]]);
  assert.deepEqual(lireBassins(page("pailleron")).map((b) => b.longueur_m), [33, null]); // bassins ludiques sans longueur
  assert.equal(lireDecouvrable(page("keller")), true);
  assert.equal(lireDecouvrable(page("pailleron")), false);
});

test("fiche absente ou illisible : valeurs précédentes gardées 30 jours, pas plus", () => {
  const avant = { bassins: [{ nom: "B", longueur_m: 25 }], bassins_le: "2026-12-01", type_bassin: "découvrable en été" };
  const p = { nom: "Test" };
  assert.deepEqual(completerCaracteristiques(p, null, avant, {}, "2026-12-22"), []);
  assert.equal(p.longueur_bassin_m, 25);
  assert.equal(p.bassins_le, "2026-12-01"); // la date reste celle de la dernière lecture réussie
  const q = { nom: "Test" };
  assert.equal(completerCaracteristiques(q, "<html></html>", avant, {}, "2027-01-15").length, 1);
  assert.equal(q.longueur_bassin_m, null);
});

test("saisie manuelle prioritaire", () => {
  const p = { nom: "Keller" };
  assert.deepEqual(completerCaracteristiques(p, page("keller"), null, { type_bassin: "bassin extérieur", longueur_bassin_m: "33" }, "2026-12-22"), []);
  assert.equal(p.type_bassin, "bassin extérieur");
  assert.equal(p.longueur_bassin_m, 33);
});

test("affichage et filtres", () => {
  const p = { bassins: [{ longueur_m: 12.5 }, { longueur_m: 50, modulable: true }], longueur_bassin_m: 50, type_bassin: "découvrable en été" };
  assert.equal(texteLongueurs(p), "Bassin de 25 ou 50 m + petit bassin de 12,5 m");
  assert.equal(texteLongueurs({ bassins: [{ longueur_m: 25 }, { longueur_m: 15 }] }), "Bassin de 25 m + petit bassin de 15 m"); // Jean Boiteux
  assert.equal(texteLongueurs({ bassins: [{ longueur_m: 33 }, { longueur_m: null }] }), "Bassin de 33 m"); // Pailleron
  assert.equal(texteLongueurs({ bassins: [{ longueur_m: 25 }, { longueur_m: 33 }] }), "Bassins de 33 m + 25 m");
  assert.equal(texteLongueurs({ longueur_bassin_m: 33 }), "Bassin de 33 m"); // saisie manuelle
  assert.equal(texteLongueurs({}), "");
  assert.ok(correspond(p, 50, true) && correspond(p, 25, true) && !correspond(p, 33, true)); // modulable : 25 et 50
  assert.ok(!correspond({ longueur_bassin_m: 33 }, 50, false));
  assert.ok(!correspond({}, 33, false)); // longueur inconnue : ne passe pas le filtre
  assert.ok(!correspond({ longueur_bassin_m: 33, type_bassin: null }, 0, true));
});
