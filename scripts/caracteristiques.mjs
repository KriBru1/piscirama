// Piscirama – lecture des bassins sur la fiche paris.fr de chaque piscine.
//
// Les fiches sont déjà téléchargées pour le contrôle des horaires : on y lit en plus
// les bassins (nom, longueur) et la mention « découvrable en été ».
// Règle : une valeur absente ou invraisemblable donne null (« non renseigné »), jamais une supposition.
//
// Ce fichier ne fait aucun appel réseau : il est testé hors ligne (tests/caracteristiques.test.mjs).

const JOURS_CONSERVATION = 30; // au-delà, on n'affiche plus une valeur que la fiche ne confirme plus

const texte = (html) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();

// Contenu d'une rubrique de la fiche (ex. « bassins »), jusqu'à la rubrique suivante.
function rubrique(html, id) {
  const [, suite] = html.split(`disclosure--header" id="${id}"`);
  return suite ? suite.split('disclosure--header" id="')[0] : "";
}

// « 25 m », « 12,50m », « 6.30m », « 50 mètres », « 50 m mur amovible » → nombre de mètres
function enMetres(t) {
  const m = t.match(/^(\d{1,2}(?:[.,]\d+)?)\s*m/);
  const v = m ? Number(m[1].replace(",", ".")) : null;
  return v >= 5 && v <= 50 ? v : null;
}

// Renvoie [{ nom, longueur_m, modulable }] ; longueur_m = null si la fiche ne la donne pas.
export function lireBassins(html) {
  // La rubrique contient deux versions identiques (ordinateur et mobile) : on lit la version mobile, où le nom précède chaque bassin.
  const mobile = rubrique(html, "bassins").split('class="places--panels-mobile"')[1] || "";
  return mobile.split(/<h3 class="places--panels-item">/).slice(1).map((b) => {
    const nom = texte(b.slice(0, b.indexOf("</h3>")));
    const longueur = b.match(/Longueur du bassin(?:&nbsp;|\s)*:\s*<\/strong>([\s\S]*?)<\/div>/);
    return {
      nom,
      longueur_m: longueur ? enMetres(texte(longueur[1])) : null,
      modulable: /murs? (?:amovible|mobile)/i.test(texte(b)), // un 50 m peut alors être coupé en deux bassins de 25 m
    };
  });
}

export const lireDecouvrable = (html) => /Piscine découvrable en été/i.test(texte(html));

const ageJours = (de, a) => (Date.parse(a) - Date.parse(de)) / 86400000;

// Remplit p.bassins, p.longueur_bassin_m et p.type_bassin.
//   fiche     : HTML de la fiche, ou null si elle n'a pas pu être lue
//   avant     : la même piscine dans le fichier précédent (ses valeurs servent de secours pendant 30 jours)
//   reference : ligne de piscines-reference.csv ; une valeur saisie à la main l'emporte sur la fiche
// Renvoie les anomalies à signaler (textes lisibles).
export function completerCaracteristiques(p, fiche, avant, reference = {}, aujourdhui) {
  const anomalies = [];
  const secours = avant?.bassins && avant.bassins_le && ageJours(avant.bassins_le, aujourdhui) <= JOURS_CONSERVATION
    ? [avant.bassins, avant.bassins_le] : [null, null];

  const bassins = fiche ? lireBassins(fiche) : [];
  if (bassins.some((b) => b.longueur_m)) [p.bassins, p.bassins_le] = [bassins, aujourdhui];
  else {
    if (fiche) anomalies.push(`${p.nom} : bassins illisibles sur la fiche`);
    [p.bassins, p.bassins_le] = secours;
  }

  const longueurs = (p.bassins || []).map((b) => b.longueur_m).filter(Boolean);
  p.longueur_bassin_m = reference.longueur_bassin_m ? Number(reference.longueur_bassin_m) : longueurs.length ? Math.max(...longueurs) : null;
  p.type_bassin = reference.type_bassin || (fiche ? (lireDecouvrable(fiche) ? "découvrable en été" : null) : avant?.type_bassin || null);
  return anomalies;
}
