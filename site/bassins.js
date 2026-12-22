// Piscirama – texte et filtres sur les bassins et les tarifs.
// Ce fichier ne dépend de rien : il tourne dans le navigateur et dans les tests (Node).
// Une donnée inconnue n'est pas affichée ; elle ne passe jamais un filtre.

const nombre = (n) => String(n).replace(".", ",");
const euros = (n) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(".", ",")} €`;

// Longueurs de nage d'une piscine : bassins de 25 m et plus. Un 50 m à mur amovible compte pour 25 ET 50.
const grands = (p) => (p.bassins || []).filter((b) => b.longueur_m >= 25).sort((a, b) => b.longueur_m - a.longueur_m);
const modulable = (b) => b.modulable && b.longueur_m === 50;
function longueursNage(p) {
  const l = grands(p).flatMap((b) => (modulable(b) ? [25, 50] : [b.longueur_m]));
  return l.length ? l : [p.longueur_bassin_m].filter(Boolean); // longueur saisie à la main, sans détail des bassins
}

// Étiquette mise en évidence : « 25 m », « 33 m », « 25 ou 50 m », « 33 m + 25 m »
export function etiquetteLongueur(p) {
  const textes = grands(p).map((b) => (modulable(b) ? "25 ou 50 m" : `${nombre(b.longueur_m)} m`));
  return [...new Set(textes.length ? textes : longueursNage(p).map((l) => `${nombre(l)} m`))].join(" + ");
}

// Complément : « petit bassin 12,5 m · découvrable en été »
export function texteBassins(p) {
  const petits = (p.bassins || []).filter((b) => b.longueur_m && b.longueur_m < 25).map((b) => `petit bassin ${nombre(b.longueur_m)} m`);
  return [...petits, p.type_bassin].filter(Boolean).join(" · ");
}

// « Entrée 4,10 €, réduit 2,85 € · tarif d'été 5,05 €, réduit 3,70 € »
export function texteTarif(p) {
  const t = p.tarif;
  if (!t?.plein) return "";
  const paire = (plein, reduit) => euros(plein) + (reduit ? `, réduit ${euros(reduit)}` : "");
  return [
    `Entrée ${paire(t.plein, t.reduit)}`,
    t.ete_plein && `tarif d'été ${paire(t.ete_plein, t.ete_reduit)}`,
    t.nocturne && `nocturne ${euros(t.nocturne)}`,
  ].filter(Boolean).join(" · ");
}

// longueur : 0 (toutes), 25, 33 ou 50 ; decouvert : true = bassin extérieur ou toit ouvrant seulement
export const correspond = (p, longueur, decouvert) =>
  (!longueur || longueursNage(p).includes(longueur)) && (!decouvert || Boolean(p.type_bassin));
