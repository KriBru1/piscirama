// Piscirama – notes personnelles, une par piscine, enregistrées sur le téléphone (localStorage), jamais envoyées ailleurs.
// Ce fichier ne dépend de rien : il tourne dans le navigateur et dans les tests (Node).

const CLE = "piscirama-notes"; // contenu : le texte par identifiant de piscine, ex. {"2916":"Casiers à code"}

// Un stockage illisible ou interdit ne doit jamais empêcher l'app de s'afficher : on repart sans note.
export function lireNotes(stockage) {
  try {
    const o = JSON.parse(stockage().getItem(CLE));
    if (!o || typeof o !== "object" || Array.isArray(o)) return new Map();
    return new Map(Object.entries(o).filter(([, texte]) => typeof texte === "string" && texte.trim()));
  } catch {
    return new Map();
  }
}

// Une note vide est supprimée.
export function modifierNote(notes, id, texte) {
  if (texte.trim()) notes.set(id, texte.trim());
  else notes.delete(id);
}

// Renvoie false si le navigateur refuse l'enregistrement : la note ne vaut alors que jusqu'à la fermeture de l'app.
export function ecrireNotes(stockage, notes) {
  try {
    stockage().setItem(CLE, JSON.stringify(Object.fromEntries(notes)));
    return true;
  } catch {
    return false;
  }
}
