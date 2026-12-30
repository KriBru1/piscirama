import test from "node:test";
import assert from "node:assert/strict";
import { lireAjoutees } from "../scripts/piscines-ajoutees.mjs";
import { statut } from "../site/statut.js";

const ligne = { id: "a1", nom: "Piscine Exemple", lat: "48.85", lon: "2.35", site: "https://www.exemple.fr/", longueur_bassin_m: "25", type_bassin: "" };

test("piscine validée : ajoutée, et jamais « ouverte » quelle que soit l'heure", () => {
  const { piscines, alertes } = lireAjoutees([ligne], ["2916"]);
  assert.deepEqual(alertes, []);
  assert.equal(piscines[0].longueur_bassin_m, 25);
  const genere = "2026-12-21T04:00:00Z", maintenant = new Date("2026-12-21T10:00:00Z");
  for (let min = 0; min < 1440; min += 60) {
    const s = statut(piscines[0], genere, "2026-12-21", min, maintenant);
    assert.equal(s.code, "incertain");
    assert.equal(s.texte, "Horaires non suivis");
  }
  // même si des horaires s'y trouvaient par erreur
  const forcee = { ...piscines[0], jours: { "2026-12-21": { etat: "horaires", creneaux: [["07:00", "22:00"]] } } };
  assert.equal(statut(forcee, genere, "2026-12-21", 600, maintenant).code, "incertain");
});

test("ligne incorrecte : écartée et signalée, les autres restent", () => {
  const mauvaises = [{ id: "2916" }, { nom: "" }, { lat: "" }, { lon: "7.2" }, { site: "" }, { site: "javascript:alert(1)" }, { longueur_bassin_m: "abc" }];
  const { piscines, alertes } = lireAjoutees([...mauvaises.map((m) => ({ ...ligne, ...m })), ligne, ligne], []);
  assert.equal(piscines.length, 1);
  assert.equal(alertes.length, mauvaises.length + 1); // + l'identifiant en double
});
