// Tests de la lecture des bassins et des tarifs, et de leur affichage. Lancer avec : npm test
// Les pages sont des extraits réels de fiches paris.fr (22/12/2026), choisis parce que leurs tableaux diffèrent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireBassins, lireTarifs, lireDecouvrable, completerCaracteristiques } from "../scripts/caracteristiques.mjs";
import { etiquetteLongueur, texteBassins, texteTarif, correspond } from "../site/bassins.js";

const page = (nom) => readFileSync(new URL(`./pages/fiche-${nom}-bassins-tarifs.html`, import.meta.url), "utf8");
const tarif = (plein, reduit, ete_plein = null, ete_reduit = null, nocturne = null) => ({ plein, reduit, ete_plein, ete_reduit, nocturne });

test("bassins : chaque longueur est rattachée au bon bassin", () => {
  assert.deepEqual(lireBassins(page("keller")).map((b) => [b.nom, b.longueur_m]), [["Bassin apprentissage", 15], ["Bassin Sportif", 50]]);
  assert.deepEqual(lireBassins(page("pailleron")).map((b) => b.longueur_m), [33, null]); // bassins ludiques sans longueur
  assert.equal(lireDecouvrable(page("keller")), true);
  assert.equal(lireDecouvrable(page("pailleron")), false);
});

test("tarifs : tableaux à deux ou trois colonnes, prix dans une seule cellule", () => {
  assert.deepEqual(lireTarifs(page("keller")), tarif(3.5, 2));
  assert.deepEqual(lireTarifs(page("brule")), tarif(3.5, 2));
});

test("tarifs : haute saison et nocturne à part, entrées fitness ignorées", () => {
  assert.deepEqual(lireTarifs(page("pailleron")), tarif(4.1, 2.85, 5.05, 3.7));
  assert.deepEqual(lireTarifs(page("pontoise")), tarif(5.2, 3.1, null, null, 11.5));
});

test("deux prix différents pour la même entrée → tarif inconnu", () => {
  const html = `disclosure--header" id="tarifs"><table><tr><th>a</th><th>b</th></tr><tr><td>1 entrée</td><td>3,50 €</td></tr><tr><td>1 entrée</td><td>4,00 €</td></tr></table>`;
  assert.equal(lireTarifs(html), null);
});

test("fiche absente ou illisible : valeurs précédentes gardées 30 jours, pas plus", () => {
  const avant = { bassins: [{ nom: "B", longueur_m: 25 }], bassins_le: "2026-12-01", tarif: tarif(3.5, 2), tarif_le: "2026-12-01", type_bassin: "découvrable en été" };
  const p = { nom: "Test" };
  assert.deepEqual(completerCaracteristiques(p, null, avant, {}, "2026-12-22"), []);
  assert.equal(p.longueur_bassin_m, 25);
  assert.equal(p.tarif.plein, 3.5);
  assert.equal(p.tarif_le, "2026-12-01"); // la date reste celle de la dernière lecture réussie
  const q = { nom: "Test" };
  assert.equal(completerCaracteristiques(q, "<html></html>", avant, {}, "2027-01-15").length, 2);
  assert.equal(q.longueur_bassin_m, null);
  assert.equal(q.tarif, null);
});

test("saisie manuelle prioritaire, changement de prix signalé", () => {
  const p = { nom: "Keller" };
  const anomalies = completerCaracteristiques(p, page("keller"), { tarif: tarif(3.4, 2), tarif_le: "2026-12-21" }, { type_bassin: "bassin extérieur" }, "2026-12-22");
  assert.equal(p.type_bassin, "bassin extérieur");
  assert.match(anomalies[0], /3.4 € à 3.5 €/);
});

test("affichage et filtres", () => {
  const p = { bassins: [{ longueur_m: 12.5 }, { longueur_m: 50, modulable: true }], longueur_bassin_m: 50, type_bassin: "découvrable en été", tarif: tarif(4.1, 2, 5.05, 3.7) };
  assert.equal(etiquetteLongueur(p), "25 ou 50 m");
  assert.equal(texteBassins(p), "petit bassin 12,5 m · découvrable en été");
  assert.equal(etiquetteLongueur({ bassins: [{ longueur_m: 25 }, { longueur_m: 33 }, { longueur_m: 25 }] }), "33 m + 25 m");
  assert.equal(etiquetteLongueur({ longueur_bassin_m: 33 }), "33 m"); // saisie manuelle
  assert.equal(etiquetteLongueur({}), "");
  assert.equal(texteTarif(p), "Entrée 4,10 €, réduit 2 € · tarif d'été 5,05 €, réduit 3,70 €");
  assert.equal(texteBassins({}) + texteTarif({}), "");
  assert.ok(correspond(p, 50, true) && correspond(p, 25, true) && !correspond(p, 33, true)); // modulable : 25 et 50
  assert.ok(!correspond({ longueur_bassin_m: 33 }, 50, false));
  assert.ok(!correspond({}, 33, false)); // longueur inconnue : ne passe pas le filtre
  assert.ok(!correspond({ longueur_bassin_m: 33, type_bassin: null }, 0, true));
});
