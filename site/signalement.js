// Piscirama – lien « Signaler une erreur » vers un formulaire Google, déjà rempli avec ce que l'app affichait.
// Google reçoit ces informations à l'ouverture du formulaire ; la réponse n'est enregistrée que si la personne l'envoie.
// Ce fichier ne dépend de rien : il tourne dans le navigateur et dans les tests (Node).

// adresse : celle du formulaire. Vide : le lien n'apparaît nulle part dans l'app.
// piscine, affichage : numéros des deux questions préremplies (« entry.123 »), lus dans un « lien prérempli » Google.
export const FORMULAIRE = {
  adresse: "https://docs.google.com/forms/d/e/1FAIpQLSc5Wk4GELrBjQgb0WWeF7ADMQ3qsfVu4u5Qrnlwrmr3qySIzg/viewform",
  piscine: "entry.46772263",
  affichage: "entry.1827686061",
};

// Formulaire « Proposer une piscine », ouvert vide : rien n'est transmis depuis l'app. Sans adresse, le lien n'apparaît pas.
export const PROPOSITION = "";

// Seules ces informations partent avec le lien. Ni la position, ni l'adresse cherchée, ni la distance :
// la distance à une piscine suffirait à situer la personne.
export function lienSignalement(formulaire, { piscine, statut, date, min, genereLe }) {
  if (!formulaire.adresse) return "";
  const heure = `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const url = new URL(formulaire.adresse);
  url.searchParams.set("usp", "pp_url"); // demande à Google de préremplir les réponses
  url.searchParams.set(formulaire.piscine, piscine.nom);
  // Jour et heure étudiés (Paris), puis date de collecte : permet de retrouver les données affichées.
  url.searchParams.set(formulaire.affichage, `${statut.texte} · ${statut.detail} | le ${date} à ${heure} | données du ${genereLe}`);
  return url.href;
}
