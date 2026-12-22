import test from "node:test";
import assert from "node:assert/strict";
import { lienSignalement } from "../site/signalement.js";

const infos = {
  piscine: { nom: "Piscine Hébert & Cie", lat: 48.89, lon: 2.36 },
  statut: { code: "ouverte", texte: "Ouverte", detail: "jusqu'à 18:00" },
  date: "2026-12-22", min: 425, genereLe: "2026-12-22T11:34:51.337Z",
};

test("le lien contient la piscine et ce que l'app affichait", () => {
  const p = new URL(lienSignalement("https://exemple.org/r/abc", infos)).searchParams;
  assert.equal(p.get("piscine"), "Piscine Hébert & Cie");
  assert.equal(p.get("affiche"), "Ouverte · jusqu'à 18:00");
  assert.equal(p.get("moment"), "2026-12-22 07:05");
  assert.equal(p.get("collecte"), "2026-12-22T11:34:51.337Z");
});

test("rien d'autre ne part, même si l'app transmet par erreur la position ou la distance", () => {
  const lien = lienSignalement("https://exemple.org/r/abc", { ...infos, km: 1.234, depart: { pos: [48.8512, 2.3399], libelle: "12 rue X" } });
  assert.deepEqual([...new URL(lien).searchParams.keys()], ["piscine", "affiche", "moment", "collecte"]);
});

test("sans formulaire configuré, pas de lien", () => assert.equal(lienSignalement("", infos), ""));
