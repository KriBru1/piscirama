// Tests du contrôle croisé avec les fiches paris.fr. Lancer avec : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireExceptions, croiser } from "../scripts/controle-fiches.mjs";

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
