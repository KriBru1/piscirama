// Tests du contrôle croisé avec les fiches paris.fr. Lancer avec : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireExceptions, lireHabituels, confirmerLibelles, completerHoraires, croiser } from "../scripts/controle-fiches.mjs";

// Extrait réel de la fiche de la piscine des Amiraux (paris.fr, 20/12/2026)
const html = readFileSync(new URL("./pages/fiche-amiraux-extrait.html", import.meta.url), "utf8");
const ex = lireExceptions(html);

test("lit les exceptions de la fiche : dates, motif, jours", () => {
  const travaux = ex.find((e) => e.debut === "2026-12-24");
  assert.deepEqual(travaux, { debut: "2026-12-24", fin: "2026-12-25", motif: "Travaux", jours: { Jeudi: "F", Vendredi: "F" } });
  assert.deepEqual(ex.find((e) => e.debut === "2026-12-23").jours, { Mercredi: [["11:30", "18:00"]] });
});

const piscine = (jours) => ({ nom: "Test", jours: structuredClone(jours) });

test("fiche « fermé » mais tableau avec horaires → fermée, avec le motif", () => {
  const p = piscine({ "2026-12-24": { etat: "horaires", creneaux: [["07:00", "15:00"]] } });
  const ecarts = croiser(p, ex);
  assert.equal(ecarts.length, 1);
  assert.equal(p.jours["2026-12-24"].etat, "fermee");
  assert.match(p.jours["2026-12-24"].raison, /Travaux/);
});

test("horaires différents entre fiche et tableau → statut inconnu", () => {
  const p = piscine({ "2026-12-23": { etat: "horaires", creneaux: [["07:00", "18:00"]] } });
  assert.equal(croiser(p, ex).length, 1);
  assert.equal(p.jours["2026-12-23"].etat, "inconnu");
});

test("sources d'accord → rien ne change", () => {
  const jours = {
    "2026-12-23": { etat: "horaires", creneaux: [["11:30", "18:00"]] },
    "2026-12-24": { etat: "fermee" },
    "2026-12-27": { etat: "horaires", creneaux: [["08:00", "18:00"]] }, // pas d'exception ce jour-là
  };
  const p = piscine(jours);
  assert.equal(croiser(p, ex).length, 0);
  assert.deepEqual(p.jours, jours);
});

test("une fermeture saisie à la main n'est jamais remise en cause", () => {
  const p = piscine({ "2026-12-23": { etat: "fermee", raison: "fermeture saisie : nettoyage" } });
  assert.equal(croiser(p, ex).length, 0);
  assert.equal(p.jours["2026-12-23"].etat, "fermee");
});

test("fiche sans bloc d'exceptions → aucune exception", () => assert.deepEqual(lireExceptions("<html></html>"), []));

// Hébert : libellé « horaires d'ouverture scolaire » (extrait réel de la fiche, 21/12/2026)
const hebert = readFileSync(new URL("./pages/fiche-hebert-extrait.html", import.meta.url), "utf8");
const douteux = (...creneaux) => ({ etat: "inconnu", raison: "libellé", creneaux, libelle: "ouverture scolaire", a_confirmer: true });

test("lit les horaires habituels de la fiche, par période", () => {
  const h = lireHabituels(hebert);
  assert.equal(h.length, 6);
  assert.deepEqual([h[0].debut, h[0].fin], ["2026-12-21", "2027-01-03"]);
  assert.deepEqual(h[0].jours.Jeudi, [["07:00", "18:00"]]); // et non l'exception du 24/12
  assert.deepEqual(h[1].jours.Mardi, [["07:00", "08:30"], ["11:30", "13:30"], ["16:30", "18:00"]]);
});

test("libellé scolaire confirmé par la fiche → horaires ; sinon reste inconnu", () => {
  const p = piscine({ "2026-12-22": douteux(["07:00", "18:00"]), "2026-12-23": douteux(["07:00", "20:00"]), "2027-07-20": douteux(["07:00", "18:00"]) });
  confirmerLibelles(p, lireHabituels(hebert));
  assert.equal(p.jours["2026-12-22"].etat, "horaires");
  assert.equal(p.jours["2026-12-23"].etat, "inconnu"); // créneaux différents
  assert.equal(p.jours["2027-07-20"].etat, "inconnu"); // hors des périodes de la fiche
});

test("libellé scolaire confirmé mais exception ce jour-là → jamais « ouverte »", () => {
  const p = piscine({ "2026-12-21": douteux(["11:30", "18:00"]) }); // travaux de 13 h 30 à 14 h 30
  confirmerLibelles(p, lireHabituels(hebert));
  croiser(p, lireExceptions(hebert));
  assert.equal(p.jours["2026-12-21"].etat, "inconnu");
});

test("fiche illisible → le doute reste", () => {
  const p = piscine({ "2026-12-22": douteux(["07:00", "18:00"]) });
  confirmerLibelles(p, lireHabituels("<html></html>"));
  assert.equal(p.jours["2026-12-22"].etat, "inconnu");
});

test("horaires saisis : complètent les jours vides, sans toucher au reste", () => {
  const vide = { etat: "inconnu", raison: "non renseigné par paris.fr" };
  const p = { id: "1", ...piscine({ "2026-12-21": vide, "2026-12-25": { etat: "fermee" }, "2027-01-04": vide }) };
  const l = (jour, creneaux, fin = "2027-01-03") => ({ id: "1", date_debut: "2026-12-21", date_fin: fin, jour, creneaux, source: "test" });
  assert.deepEqual(completerHoraires([p], [l("Lundi", "10:00-13:00,14:00-20:00"), l("Vendredi", "10:00-20:00")]), []);
  assert.deepEqual(p.jours["2026-12-21"].creneaux, [["10:00", "13:00"], ["14:00", "20:00"]]);
  assert.equal(p.jours["2026-12-25"].etat, "fermee");
  assert.equal(p.jours["2027-01-04"].etat, "inconnu"); // période terminée
  // Saisies fautives : refusées et signalées
  assert.equal(completerHoraires([p], [l("Lundi", "20:00-10:00"), l("lundi", "10:00-20:00"), l("Lundi", "10:00-20:00", "")]).length, 3);
});
