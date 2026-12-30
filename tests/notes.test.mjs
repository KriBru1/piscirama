import test from "node:test";
import assert from "node:assert/strict";
import { lireNotes, modifierNote, ecrireNotes } from "../site/notes.js";

function memoire(initial) {
  const m = new Map(initial ? [["piscirama-notes", initial]] : []);
  const s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  return () => s;
}

test("une note enregistrée est retrouvée à l'ouverture suivante, avec ses retours à la ligne", () => {
  const s = memoire(), notes = new Map();
  modifierNote(notes, "2916", "  Casiers à code\nEau chaude « 28° » \n");
  assert.equal(ecrireNotes(s, notes), true);
  assert.deepEqual([...lireNotes(s)], [["2916", "Casiers à code\nEau chaude « 28° »"]]);
});

test("vider une note la supprime, sans toucher aux autres", () => {
  const notes = new Map([["1", "a"], ["2", "b"]]);
  modifierNote(notes, "1", " \n ");
  assert.deepEqual([...notes], [["2", "b"]]);
});

test("aucune note, ou contenu illisible : rien, pas d'erreur", () => {
  for (const contenu of [undefined, "pas du JSON", "null", "[1]", "3", '{"1":4,"2":" "}']) assert.equal(lireNotes(memoire(contenu)).size, 0);
});

test("stockage interdit par le navigateur : l'app continue et le sait", () => {
  const interdit = () => { throw new Error("SecurityError"); };
  assert.equal(lireNotes(interdit).size, 0);
  assert.equal(ecrireNotes(interdit, new Map([["1", "a"]])), false);
});
