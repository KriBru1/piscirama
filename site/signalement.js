// Piscirama – lien « Signaler une erreur » vers un formulaire externe, déjà rempli avec ce que l'app affichait.
// Rien n'est envoyé tant que la personne n'a pas ouvert puis validé le formulaire.
// Ce fichier ne dépend de rien : il tourne dans le navigateur et dans les tests (Node).

// Adresse du formulaire. Vide : le lien n'apparaît nulle part dans l'app.
export const FORMULAIRE = "";

// Seules ces informations partent avec le lien. Ni la position, ni l'adresse cherchée, ni la distance :
// la distance à une piscine suffirait à situer la personne.
export function lienSignalement(formulaire, { piscine, statut, date, min, genereLe }) {
  if (!formulaire) return "";
  const heure = `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const url = new URL(formulaire);
  url.searchParams.set("piscine", piscine.nom);
  url.searchParams.set("affiche", `${statut.texte} · ${statut.detail}`);
  url.searchParams.set("moment", `${date} ${heure}`); // jour et heure étudiés, à l'heure de Paris
  url.searchParams.set("collecte", genereLe); // permet de savoir quelles données étaient affichées
  return url.href;
}
