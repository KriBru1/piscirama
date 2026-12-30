// Piscirama – piscines ajoutées à la main (proposées par le formulaire, validées par Kristel).
// Leurs horaires ne sont pas collectés : l'app ne les affiche jamais « Ouverte » (voir statut.js).
// Une ligne incorrecte est écartée et signalée, sans bloquer la publication des autres piscines.

// lignes : contenu de piscines-ajoutees.csv ; idsConnus : identifiants des piscines lues sur paris.fr
export function lireAjoutees(lignes, idsConnus) {
  const piscines = [], alertes = [], vus = new Set(idsConnus);
  for (const l of lignes) {
    const lat = Number(l.lat), lon = Number(l.lon), longueur = Number(l.longueur_bassin_m || 0);
    const probleme =
      !/^a\d+$/.test(l.id || "") ? "id attendu : « a » suivi d'un nombre"
      : vus.has(l.id) ? "id déjà utilisé"
      : !l.nom ? "nom manquant"
      : !(lat > 48 && lat < 49.3 && lon > 1.4 && lon < 3.6) ? "coordonnées absentes ou hors Île-de-France"
      : !/^https:\/\/[^\s/]+\.[^\s]+$/.test(l.site || "") ? "site officiel (https) manquant"
      : !(longueur >= 0 && longueur <= 100) ? "longueur de bassin impossible"
      : "";
    if (probleme) { alertes.push(`piscines-ajoutees.csv, ${l.nom || l.id || "ligne vide"} : ${probleme}`); continue; }
    vus.add(l.id);
    piscines.push({ id: l.id, nom: l.nom, ajoutee: true, site: l.site, fiche: null, jours: {}, lat, lon, longueur_bassin_m: longueur || null, type_bassin: l.type_bassin || null });
  }
  return { piscines, alertes };
}
