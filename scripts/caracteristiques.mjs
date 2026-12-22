// Piscirama – lecture des bassins et des tarifs sur la fiche paris.fr de chaque piscine.
//
// Les fiches sont déjà téléchargées pour le contrôle des horaires : on y lit en plus
//   - les bassins (nom, longueur) et la mention « découvrable en été » ;
//   - le prix d'une entrée à l'unité, plein tarif et tarif réduit (et tarif d'été ou nocturne s'il existe).
// Règle : une valeur absente, invraisemblable ou contradictoire donne null (« non renseigné »), jamais une supposition.
//
// Ce fichier ne fait aucun appel réseau : il est testé hors ligne (tests/caracteristiques.test.mjs).

const JOURS_CONSERVATION = 30; // au-delà, on n'affiche plus une valeur que la fiche ne confirme plus

const texte = (html) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();

// Contenu d'une rubrique de la fiche (« tarifs », « bassins »), jusqu'à la rubrique suivante.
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

const PRIX = /(\d{1,3}(?:[.,]\d{1,2})?)\s*€/;
const enEuros = (t) => { const m = t.match(PRIX); return m ? Number(m[1].replace(",", ".")) : null; };

// Renvoie { plein, reduit, ete_plein, ete_reduit, nocturne } en euros pour UNE entrée, ou null si aucun plein tarif sûr.
export function lireTarifs(html) {
  const trouves = {}; // catégorie → prix lus
  const noter = (libelle, prix, reduit = /r[ée]duit/i.test(libelle)) => {
    if (prix === null || prix <= 0 || prix > 30) return;
    const cle = /nocturne/i.test(libelle) ? "nocturne"
      : (/haute saison|estivale/i.test(libelle) ? "ete_" : "") + (reduit ? "reduit" : "plein");
    (trouves[cle] ??= new Set()).add(prix);
  };
  const estUneEntree = (l) => /^(?:1 )?entrée/i.test(l) && !/gratuit|espace forme|cours/i.test(l); // Pontoise vend aussi des entrées fitness

  for (const table of rubrique(html, "tarifs").match(/<table[\s\S]*?<\/table>/g) || []) {
    const lignes = (table.match(/<tr\b[\s\S]*?<\/tr>/g) || []).map((l) => (l.match(/<t[dh]\b[\s\S]*?<\/t[dh]>/g) || []).map(texte));
    const entetes = lignes[0] || [];
    for (const cellules of lignes.slice(1)) {
      // Cas particulier (Thérèse et Jeanne Brulé) : libellé et prix dans la même cellule
      for (const c of cellules) {
        const m = c.match(/^1 entrée plein tarif ([\d.,]+ ?€) tarif réduit ([\d.,]+ ?€)/i);
        if (m) { noter("plein", enEuros(m[1])); noter("réduit", enEuros(m[2])); }
      }
      const [libelle, ...valeurs] = cellules;
      if (!libelle || PRIX.test(libelle) || !estUneEntree(libelle)) continue;
      valeurs.forEach((v, i) => noter(libelle, enEuros(v), /r[ée]duit/i.test(`${libelle} ${entetes[i + 1] || ""}`)));
    }
  }
  // Deux prix différents pour la même catégorie : la fiche se contredit, on ne choisit pas.
  const prix = (cle) => (trouves[cle]?.size === 1 ? [...trouves[cle]][0] : null);
  const t = { plein: prix("plein"), reduit: prix("reduit"), ete_plein: prix("ete_plein"), ete_reduit: prix("ete_reduit"), nocturne: prix("nocturne") };
  if (t.plein === null || (t.reduit !== null && t.reduit > t.plein)) return null;
  return t;
}

const ageJours = (de, a) => (Date.parse(a) - Date.parse(de)) / 86400000;

// Remplit p.bassins, p.longueur_bassin_m, p.type_bassin et p.tarif.
//   fiche     : HTML de la fiche, ou null si elle n'a pas pu être lue
//   avant     : la même piscine dans le fichier précédent (ses valeurs servent de secours pendant 30 jours)
//   reference : ligne de piscines-reference.csv ; une valeur saisie à la main l'emporte sur la fiche
// Renvoie les anomalies à signaler (textes lisibles).
export function completerCaracteristiques(p, fiche, avant, reference = {}, aujourdhui) {
  const anomalies = [];
  const secours = (cle) =>
    avant?.[cle] && avant[`${cle}_le`] && ageJours(avant[`${cle}_le`], aujourdhui) <= JOURS_CONSERVATION
      ? [avant[cle], avant[`${cle}_le`]] : [null, null];

  const bassins = fiche ? lireBassins(fiche) : [];
  if (bassins.some((b) => b.longueur_m)) [p.bassins, p.bassins_le] = [bassins, aujourdhui];
  else {
    if (fiche) anomalies.push(`${p.nom} : bassins illisibles sur la fiche`);
    [p.bassins, p.bassins_le] = secours("bassins");
  }

  const tarif = fiche ? lireTarifs(fiche) : null;
  if (tarif) {
    [p.tarif, p.tarif_le] = [tarif, aujourdhui];
    if (avant?.tarif && avant.tarif.plein !== tarif.plein) anomalies.push(`${p.nom} : l'entrée passe de ${avant.tarif.plein} € à ${tarif.plein} €`);
  } else {
    if (fiche) anomalies.push(`${p.nom} : tarif illisible sur la fiche`);
    [p.tarif, p.tarif_le] = secours("tarif");
  }
  if (reference.tarif_plein_eur) {
    p.tarif = { plein: Number(reference.tarif_plein_eur), reduit: null, ete_plein: null, ete_reduit: null, nocturne: null };
    p.tarif_le = aujourdhui;
  }

  const longueurs = (p.bassins || []).map((b) => b.longueur_m).filter(Boolean);
  p.longueur_bassin_m = reference.longueur_bassin_m ? Number(reference.longueur_bassin_m) : longueurs.length ? Math.max(...longueurs) : null;
  p.type_bassin = reference.type_bassin || (fiche ? (lireDecouvrable(fiche) ? "découvrable en été" : null) : avant?.type_bassin || null);
  return anomalies;
}
