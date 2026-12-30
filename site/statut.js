// Piscirama – calcul du statut d'une piscine à un instant donné.
//
// Principe : on n'affiche « Ouverte » que si la donnée le confirme.
// Au moindre doute, le statut est « Statut incertain », jamais « Ouverte ».
//
// Ce fichier ne dépend de rien : il tourne dans le navigateur et dans les tests (Node).

export const SEUIL_DONNEES_PERIMEES_H = 36; // tolère un échec isolé sur 2 collectes par jour
export const DERNIERE_ENTREE_MIN = 45; // paris.fr : « accueil des derniers baigneurs 45 min avant la fermeture » (sauf piscine.derniere_entree_min)
export const FERME_BIENTOT_MIN = 30; // on prévient 30 min avant la dernière entrée

// Jours fériés : paris.fr publie souvent des exceptions, mais pas toujours.
// Si une piscine affiche des horaires un jour férié, on reste prudent.
export const FERIES = [
  "2026-12-25", "2027-01-01", "2027-03-29", "2027-05-01", "2027-05-06", "2027-05-08",
  "2027-05-17", "2027-07-14", "2027-08-15", "2027-11-01", "2027-11-11", "2027-12-25",
];

const enMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
export const affHeure = (min) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`.replace(" h 00", " h");

// Jour suivant au format AAAA-MM-JJ
const lendemain = (date) => new Date(Date.parse(date + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);

const incertain = (raison) => ({ code: "incertain", texte: "Statut incertain", detail: raison });

// piscine    : une entrée de piscines.json
// genereLe   : date de la collecte (piscines.json → genere_le)
// date, min  : jour (AAAA-MM-JJ) et minute de la journée (0 à 1439), heure de Paris
// maintenant : instant réel, pour savoir si les données sont périmées
export function statut(piscine, genereLe, date, min, maintenant = new Date()) {
  // Règle 0 : piscine ajoutée à la main, dont les horaires ne sont pas collectés → jamais « Ouverte »
  if (piscine.ajoutee) return { code: "incertain", texte: "Horaires non suivis", detail: "voir le site de la piscine" };

  // Règle 1 : données trop vieilles
  const ageH = (maintenant - new Date(genereLe)) / 3600000;
  if (!(ageH <= SEUIL_DONNEES_PERIMEES_H)) return incertain("données trop anciennes, vérifiez sur paris.fr");

  const jour = piscine.jours?.[date];
  // Règle 2 : aucun horaire publié pour ce jour
  if (!jour) return incertain("pas d'horaires publiés pour ce jour");
  // Règles 3, 5 et 6 : la collecte a déjà classé la case comme douteuse
  if (jour.etat === "inconnu") return incertain(jour.raison || "donnée incertaine");
  if (jour.etat === "fermee") return { code: "fermee", texte: "Fermée", detail: jour.raison || "fermée ce jour" };
  if (jour.etat !== "horaires" || !jour.creneaux?.length) return incertain("donnée illisible");

  // Règle 4 : jour férié avec horaires affichés → à confirmer
  if (FERIES.includes(date)) return incertain("jour férié : horaires à confirmer sur paris.fr");

  const creneaux = jour.creneaux.map(([d, f]) => [enMin(d), enMin(f)]);
  const encours = creneaux.find(([d, f]) => min >= d && min < f);
  if (encours) {
    const derniereEntree = encours[1] - (piscine.derniere_entree_min || DERNIERE_ENTREE_MIN);
    if (min >= derniereEntree) {
      return { code: "fermee", texte: "Entrée terminée", detail: `dernière entrée ${affHeure(derniereEntree)}, fermeture ${affHeure(encours[1])}` };
    }
    if (min >= derniereEntree - FERME_BIENTOT_MIN) {
      return { code: "bientot", texte: "Ferme bientôt", detail: `dernière entrée ${affHeure(derniereEntree)}` };
    }
    return { code: "ouverte", texte: "Ouverte", detail: `jusqu'à ${affHeure(encours[1])} (dernière entrée ${affHeure(derniereEntree)})` };
  }

  const suivant = creneaux.find(([d]) => d > min);
  if (suivant) return { code: "fermee", texte: "Fermée", detail: `ouvre à ${affHeure(suivant[0])}` };

  // Plus de créneau aujourd'hui : on regarde demain, seulement si demain est confirmé
  const demain = piscine.jours?.[lendemain(date)];
  if (demain?.etat === "horaires" && demain.creneaux?.length && !FERIES.includes(lendemain(date))) {
    return { code: "fermee", texte: "Fermée", detail: `ouvre demain à ${affHeure(enMin(demain.creneaux[0][0]))}` };
  }
  return { code: "fermee", texte: "Fermée", detail: "plus de créneau aujourd'hui" };
}

// Ouverte à coup sûr (« Ferme bientôt » compris : on peut encore entrer)
export const estOuverte = (s) => s.code === "ouverte" || s.code === "bientot";

// Quand rien n'est ouvert : le prochain moment utile, à l'heure pile. Renvoie { date, min, nb } ou null.
// On prend le premier jour où une ouverture est confirmée, puis, dans les 4 heures qui suivent la première
// ouverture de ce jour, l'heure où le plus de piscines sont ouvertes (la plus tôt en cas d'égalité).
export function prochaineOuverture(piscines, genereLe, jours, date, min, maintenant = new Date()) {
  for (const jour of jours.filter((d) => d >= date)) {
    const debut = jour === date ? Math.floor(min / 60) + 1 : 0;
    let meilleur = null, limite = 24;
    for (let h = debut; h < limite; h++) {
      const nb = piscines.filter((p) => estOuverte(statut(p, genereLe, jour, h * 60, maintenant))).length;
      if (!nb) continue;
      if (!meilleur) limite = Math.min(24, h + 4);
      if (!meilleur || nb > meilleur.nb) meilleur = { date: jour, min: h * 60, nb };
    }
    if (meilleur) return meilleur;
  }
  return null;
}

// Distance à vol d'oiseau en km (formule de haversine), calculée sur le téléphone.
export function distanceKm([lat1, lon1], [lat2, lon2]) {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Ordre d'affichage : ouvertes d'abord, puis fermées, puis incertaines (choix du 27/12) ; par distance à l'intérieur.
const RANG = { ouverte: 0, bientot: 0, fermee: 1, incertain: 2 };
export function trier(lignes) {
  return [...lignes].sort((a, b) => RANG[a.statut.code] - RANG[b.statut.code] || a.km - b.km);
}
