import test from "node:test";
import assert from "node:assert/strict";
import { FORMULAIRE, lienSignalement } from "../site/signalement.js";

const formulaire = { adresse: "https://docs.google.com/forms/d/e/abc/viewform", piscine: "entry.1", affichage: "entry.2" };
const infos = {
  piscine: { nom: "Piscine Hébert & Cie", lat: 48.89, lon: 2.36 },
  statut: { code: "ouverte", texte: "Ouverte", detail: "jusqu'à 18:00" },
  date: "2026-12-22", min: 425, genereLe: "2026-12-22T11:34:51.337Z",
};

test("le lien contient la piscine et ce que l'app affichait", () => {
  const p = new URL(lienSignalement(formulaire, infos)).searchParams;
  assert.equal(p.get("entry.1"), "Piscine Hébert & Cie");
  assert.equal(p.get("entry.2"), "Ouverte · jusqu'à 18:00 | le 2026-12-22 à 07:05 | données du 2026-12-22T11:34:51.337Z");
});

test("rien d'autre ne part, même si l'app transmet par erreur la position ou la distance", () => {
  const lien = lienSignalement(formulaire, { ...infos, km: 1.234, depart: { pos: [48.8512, 2.3399], libelle: "12 rue X" } });
  assert.deepEqual([...new URL(lien).searchParams.keys()], ["usp", "entry.1", "entry.2"]);
});

test("sans formulaire configuré, pas de lien", () => assert.equal(lienSignalement({ adresse: "" }, infos), ""));

test("formulaire de l'app : complet, ou entièrement vide", () => {
  const { adresse, piscine, affichage } = FORMULAIRE;
  if (!adresse) return assert.equal(piscine + affichage, "");
  assert.match(adresse, /^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform$/);
  for (const champ of [piscine, affichage]) assert.match(champ, /^entry\.\d+$/);
});
