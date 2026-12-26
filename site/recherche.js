// Piscirama – recherche d'une piscine par son nom, faite sur le téléphone : rien n'est envoyé.
// Ce fichier ne dépend de rien : il tourne dans le navigateur et dans les tests (Node).

// Mots trop courants pour distinguer une piscine d'une autre.
const VIDES = new Set(["piscine", "piscines", "de", "du", "des", "d", "la", "le", "les", "l", "et"]);

// « Château-Landon » → ["chateau", "landon"] : sans accents, majuscules, tirets ni apostrophes.
const mots = (texte) =>
  String(texte ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Piscines dont le nom contient tous les mots tapés, dans n'importe quel ordre ; un début de mot suffit (« pail » → Pailleron).
// L'ordre de la liste reçue est conservé. Moins de 2 lettres utiles : aucun résultat.
export function chercherPiscines(piscines, saisie) {
  const cherches = mots(saisie).filter((m) => !VIDES.has(m));
  if (cherches.join("").length < 2) return [];
  return piscines.filter((p) => {
    const nom = mots(p.nom).filter((m) => !VIDES.has(m));
    return cherches.every((c) => nom.some((m) => m.startsWith(c)));
  });
}
