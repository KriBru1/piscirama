// Tests du calcul de statut. Lancer avec : node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { statut, distanceKm, trier, prochaineOuverture } from "../site/statut.js";

const GENERE = "2026-12-21T04:00:00Z";
const MAINTENANT = new Date("2026-12-21T10:00:00Z");
const piscine = {
  jours: {
    "2026-12-21": { etat: "horaires", creneaux: [["07:00", "12:00"], ["14:00", "18:00"]] },
    "2026-12-22": { etat: "horaires", creneaux: [["08:00", "18:00"]] },
    "2026-12-23": { etat: "fermee", raison: "fermeture saisie : nettoyage" },
    "2026-12-24": { etat: "inconnu", raison: "non renseigné par paris.fr" },
    "2026-12-25": { etat: "horaires", creneaux: [["10:00", "18:00"]] },
  },
};
const s = (date, hhmm, opts = {}) => {
  const [h, m] = hhmm.split(":").map(Number);
  return statut(opts.piscine || piscine, opts.genere || GENERE, date, h * 60 + m, opts.maintenant || MAINTENANT);
};

test("ouverte en plein créneau", () => assert.equal(s("2026-12-21", "09:00").code, "ouverte"));
test("ferme bientôt 30 min avant la dernière entrée", () => assert.equal(s("2026-12-21", "10:50").code, "bientot"));
test("entrée terminée dans les 45 dernières minutes", () => {
  const r = s("2026-12-21", "11:20");
  assert.equal(r.code, "fermee");
  assert.equal(r.texte, "Entrée terminée");
});
test("dernière entrée propre à la piscine (Vallerey : 1 h avant)", () => {
  const p = { ...piscine, derniere_entree_min: 60 };
  assert.equal(s("2026-12-21", "11:05", { piscine: p }).texte, "Entrée terminée");
  assert.equal(s("2026-12-21", "11:05").code, "bientot"); // règle générale : 45 min
});
test("fermée entre deux créneaux, avec l'heure de réouverture", () => {
  const r = s("2026-12-21", "13:00");
  assert.equal(r.code, "fermee");
  assert.match(r.detail, /14 h/);
});
test("fermée après le dernier créneau, annonce demain", () => assert.match(s("2026-12-21", "19:00").detail, /demain à 8 h/));
test("fermeture saisie à la main", () => assert.equal(s("2026-12-23", "10:00").code, "fermee"));
test("case non renseignée → incertain", () => assert.equal(s("2026-12-24", "10:00").code, "incertain"));
test("jour férié avec horaires → incertain, jamais ouverte", () => assert.equal(s("2026-12-25", "12:00").code, "incertain"));
test("jour hors des données → incertain", () => assert.equal(s("2026-12-30", "10:00").code, "incertain"));
test("données de plus de 36 h → incertain même en plein créneau", () => {
  assert.equal(s("2026-12-21", "09:00", { genere: "2026-12-19T12:00:00Z" }).code, "incertain");
});
test("date de collecte illisible → incertain", () => {
  assert.equal(s("2026-12-21", "09:00", { genere: "n'importe quoi" }).code, "incertain");
});
test("pas de « demain » annoncé si demain est douteux", () => {
  assert.doesNotMatch(s("2026-12-22", "19:00").detail, /demain/); // le 23 est fermé
});

test("distance Hôtel de Ville → Les Halles ≈ 0,6 km", () => {
  const km = distanceKm([48.8566, 2.3522], [48.861794, 2.347165]);
  assert.ok(km > 0.5 && km < 0.8, `obtenu ${km}`);
});

test("tri : ouvertes d'abord, puis fermées, puis incertaines", () => {
  const l = trier([
    { nom: "F", km: 0.2, statut: { code: "fermee" } },
    { nom: "I", km: 0.1, statut: { code: "incertain" } },
    { nom: "O2", km: 3, statut: { code: "ouverte" } },
    { nom: "O1", km: 1, statut: { code: "bientot" } },
  ]);
  assert.deepEqual(l.map((x) => x.nom), ["O1", "O2", "F", "I"]);
});

// Règle d'or vérifiée sur les vraies données : aucune piscine « ouverte » un jour où la source dit autre chose.
test("vraies données : jamais « ouverte » si la case n'est pas un créneau confirmé", async () => {
  const { readFileSync } = await import("node:fs");
  const d = JSON.parse(readFileSync(new URL("../donnees/piscines.json", import.meta.url)));
  const maintenant = new Date(d.genere_le);
  for (const p of d.piscines) {
    for (const [date, j] of Object.entries(p.jours)) {
      for (let min = 0; min < 1440; min += 15) {
        const r = statut(p, d.genere_le, date, min, maintenant);
        if (r.code === "ouverte" || r.code === "bientot") assert.equal(j.etat, "horaires", `${p.nom} ${date}`);
      }
    }
  }
});

// ---------- Prochain moment utile, quand rien n'est ouvert ----------
const suite = (piscines, date, h, jours = Object.keys(piscine.jours)) => prochaineOuverture(piscines, GENERE, jours, date, h * 60, MAINTENANT);

test("le soir : première ouverture du lendemain", () =>
  assert.deepEqual(suite([piscine], "2026-12-21", 21), { date: "2026-12-22", min: 480, nb: 1 }));
test("tôt le matin : le jour même", () =>
  assert.deepEqual(suite([piscine], "2026-12-21", 5), { date: "2026-12-21", min: 420, nb: 1 }));
test("l'heure où le plus de piscines sont ouvertes, dans les 4 h", () => {
  const tardive = { jours: { "2026-12-22": { etat: "horaires", creneaux: [["10:00", "18:00"]] } } };
  assert.deepEqual(suite([piscine, tardive], "2026-12-21", 21), { date: "2026-12-22", min: 600, nb: 2 });
});
test("jours fermés, incertains ou fériés : jamais proposés", () =>
  assert.equal(suite([piscine], "2026-12-22", 21), null));
test("données périmées : rien à proposer", () =>
  assert.equal(prochaineOuverture([piscine], "2026-12-18T04:00:00Z", Object.keys(piscine.jours), "2026-12-21", 1260, MAINTENANT), null));
