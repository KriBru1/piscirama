// Piscirama – texte et filtres sur les bassins.
// Ce fichier ne dépend de rien : il tourne dans le navigateur et dans les tests (Node).
// Une donnée inconnue n'est pas affichée ; elle ne passe jamais un filtre.

const nombre = (n) => String(n).replace(".", ",");

// Longueurs de nage d'une piscine : bassins de 25 m et plus. Un 50 m à mur amovible compte pour 25 ET 50.
const grands = (p) => (p.bassins || []).filter((b) => b.longueur_m >= 25).sort((a, b) => b.longueur_m - a.longueur_m);
const modulable = (b) => b.modulable && b.longueur_m === 50;
function longueursNage(p) {
  const l = grands(p).flatMap((b) => (modulable(b) ? [25, 50] : [b.longueur_m]));
  return l.length ? l : [p.longueur_bassin_m].filter(Boolean); // longueur saisie à la main, sans détail des bassins
}

// « Bassin de 33 m », « Bassin de 25 ou 50 m », « Bassins de 50 m + 25 m », « Bassin de 25 m + petit bassin de 15 m »
export function texteLongueurs(p) {
  const textes = grands(p).map((b) => (modulable(b) ? "25 ou 50 m" : `${nombre(b.longueur_m)} m`));
  if (!textes.length) textes.push(...longueursNage(p).map((l) => `${nombre(l)} m`));
  if (!textes.length) return "";
  const uniques = [...new Set(textes)];
  const petits = (p.bassins || []).filter((b) => b.longueur_m && b.longueur_m < 25).map((b) => `petit bassin de ${nombre(b.longueur_m)} m`);
  return [`Bassin${uniques.length > 1 ? "s" : ""} de ${uniques.join(" + ")}`, ...petits].join(" + ");
}

// longueur : 0 (toutes), 25, 33 ou 50 ; decouvert : true = bassin extérieur ou toit ouvrant seulement
export const correspond = (p, longueur, decouvert) =>
  (!longueur || longueursNage(p).includes(longueur)) && (!decouvert || Boolean(p.type_bassin));
