// Piscirama – texte et filtres sur les bassins et les tarifs.
// Ce fichier ne dépend de rien : il tourne dans le navigateur et dans les tests (Node).
// Une donnée inconnue n'est pas affichée ; elle ne passe jamais un filtre.

const nombre = (n) => String(n).replace(".", ",");
const euros = (n) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(".", ",")} €`;

// « 50 m (parfois divisé en 2 × 25 m) + 15 m · découvrable en été »
export function texteBassins(p) {
  const connus = (p.bassins || []).filter((b) => b.longueur_m).sort((a, b) => b.longueur_m - a.longueur_m);
  const morceaux = connus.length
    ? connus.map((b) => `${nombre(b.longueur_m)} m${b.modulable && b.longueur_m === 50 ? " (parfois divisé en 2 × 25 m)" : ""}`)
    : p.longueur_bassin_m ? [`${nombre(p.longueur_bassin_m)} m`] : [];
  const longueurs = morceaux.length ? `Bassin${morceaux.length > 1 ? "s" : ""} ${morceaux.join(" + ")}` : "";
  return [longueurs, p.type_bassin].filter(Boolean).join(" · ");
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

// longueurMin : 0 (toutes), 33 ou 50 ; decouvert : true = bassin extérieur ou toit ouvrant seulement
export const correspond = (p, longueurMin, decouvert) =>
  (!longueurMin || (p.longueur_bassin_m || 0) >= longueurMin) && (!decouvert || Boolean(p.type_bassin));
