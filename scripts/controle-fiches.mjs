// Piscirama – contrôle croisé avec les fiches paris.fr de chaque piscine.
//
// Pourquoi : la page « tous les horaires » est notre source principale, mais la fiche
// de chaque piscine liste aussi les « fermetures ou horaires exceptionnels » (nettoyage,
// travaux, veille de Noël…). Si les deux sources ne disent pas la même chose pour un jour,
// on ne sait pas qui a raison. Si la fiche dit « fermé », la piscine est affichée fermée ;
// si les horaires diffèrent, la case passe en « inconnu » (« Statut incertain », jamais « Ouverte »).
//
// La fiche sert aussi à lever un doute (confirmerLibelles) et le fichier donnees-saisies/horaires.csv
// à compléter les jours que paris.fr laisse vides (completerHoraires).
//
// Ce fichier ne fait aucun appel réseau : il lit du HTML et compare. C'est collecte.mjs
// qui télécharge les fiches. Il est donc testable hors ligne (tests/controle-fiches.test.mjs).

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const texte = (html) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#0?39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();

// 23/12/2026 → 2026-12-23
const iso = (jjmmaaaa) => jjmmaaaa.split("/").reverse().join("-");

// Lit le bloc « Fermetures ou horaires exceptionnels » d'une fiche.
// Renvoie [{ debut, fin, motif, jours: { Lundi: "F" | [["11:30","18:00"], …], … } }]
export function lireExceptions(html) {
  const exceptions = [];
  const morceaux = html.split('class="places--schedules-exceptional-title">').slice(1);
  for (const m of morceaux) {
    const titre = texte(m.slice(0, m.indexOf("</div>")));
    const t = titre.match(/^(?:Du (\d\d\/\d\d\/\d{4}) au (\d\d\/\d\d\/\d{4})|Le (\d\d\/\d\d\/\d{4}))\s*(?:-\s*(.*))?$/);
    if (!t) continue;
    const jours = {};
    for (const r of m.split("places--schedules-exceptional-content-weekday").slice(1)) {
      const jour = JOURS.find((j) => r.slice(0, 200).includes(j));
      if (!jour) continue;
      const plages = [...r.matchAll(/<li>\s*([^<]*?)\s*<\/li>/g)].map((x) => x[1]);
      if (plages.some((p) => /Fermé/.test(p))) jours[jour] = "F";
      else {
        const cr = plages.map((p) => p.match(/(\d\d)h(\d\d)\s*-\s*(\d\d)h(\d\d)/)).filter(Boolean)
          .map(([, a, b, c, d]) => [`${a}:${b}`, `${c}:${d}`]);
        if (cr.length) jours[jour] = cr;
      }
    }
    exceptions.push({ debut: iso(t[1] || t[3]), fin: iso(t[2] || t[3]), motif: (t[4] || "").trim(), jours });
  }
  return exceptions;
}

// Lit les « horaires habituels » d'une fiche, période par période.
// Renvoie [{ debut, fin, jours: { Lundi: [["11:30","18:00"], …], … } }]
export function lireHabituels(html) {
  const bloc = html.split('data-regular-schedules-target="content"')[1]?.split("places--schedules-exceptional-title")[0];
  if (!bloc) return [];
  const enTete = html.split('data-regular-schedules-target="content"')[0];
  const lirePeriode = (t) => t.match(/Du (\d\d\/\d\d\/\d{4}) au (\d\d\/\d\d\/\d{4})/);
  // Plusieurs périodes : liste déroulante. Une seule : elle est dans le titre.
  const options = enTete.split('role="option"').slice(1);
  const titre = enTete.split('data-regular-schedules-target="mainTitle"')[1] || "";
  const periodes = (options.length ? options : [titre]).map(lirePeriode);
  const onglets = bloc.split('data-regular-schedules-target="tab"').slice(1);
  if (onglets.length !== periodes.length) return []; // format inattendu : on ne devine pas

  return onglets.flatMap((o, i) => {
    if (!periodes[i]) return [];
    const jours = {};
    for (const r of o.split('places--schedules-regular-content-weekday"').slice(1)) {
      const jour = JOURS.find((j) => r.slice(0, 200).includes(j));
      if (!jour) continue;
      // Sous « Horaires du 24/12 : … », la fiche répète les « Horaires habituels : » : on ne garde que ceux-ci.
      const t = texte(r).split("Horaires habituels :").at(-1);
      const cr = [...t.matchAll(/(\d\d) ?h ?(\d\d) [–-] (\d\d) ?h ?(\d\d)/g)].map(([, a, b, c, d]) => [`${a}:${b}`, `${c}:${d}`]);
      if (cr.length) jours[jour] = cr;
    }
    return [{ debut: iso(periodes[i][1]), fin: iso(periodes[i][2]), jours }];
  });
}

const jourSemaine = (date) => JOURS[(new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7];
const resumer = (j) =>
  j.etat === "fermee" ? "fermée" : j.etat === "horaires" ? j.creneaux.map((c) => c.join("-")).join(", ") : "inconnu";

// Compare les jours d'une piscine avec les exceptions de sa fiche.
// Modifie p.jours sur place et renvoie la liste des écarts (textes lisibles).
export function croiser(p, exceptions) {
  const ecarts = [];
  for (const [date, j] of Object.entries(p.jours)) {
    if (j.raison?.startsWith("fermeture saisie")) continue; // la saisie manuelle l'emporte toujours
    for (const e of exceptions) {
      if (date < e.debut || date > e.fin) continue;
      const attendu = e.jours[jourSemaine(date)];
      if (!attendu) continue;
      const motif = e.motif ? ` (${e.motif})` : "";
      if (attendu === "F") {
        if (j.etat === "horaires") {
          // Décision du 20/12 : la fiche « fermé » l'emporte (si elle se trompe, on annonce
          // fermée une piscine ouverte, ce qui n'est pas le risque n°1).
          ecarts.push(`${p.nom}, ${date} : la fiche indique « fermé »${motif}, le tableau ${resumer(j)} → affichée fermée`);
          p.jours[date] = { etat: "fermee", raison: `fermeture indiquée sur la fiche paris.fr${motif}` };
        }
      } else if (j.etat === "fermee" || (j.etat === "horaires" && JSON.stringify(j.creneaux) !== JSON.stringify(attendu))) {
        const fiche = attendu.map((c) => c.join("-")).join(", ");
        ecarts.push(`${p.nom}, ${date} : la fiche indique ${fiche}${motif}, le tableau ${resumer(j)}`);
        p.jours[date] = { etat: "inconnu", raison: `paris.fr se contredit : la fiche indique ${fiche}${motif}` };
      }
    }
  }
  return ecarts;
}

// Lève le doute sur les cases « horaires d'ouverture scolaire » (a_confirmer, voir collecte.mjs).
// Condition : la fiche annonce exactement les mêmes créneaux pour ce jour, or elle ne liste que les
// horaires « accessibles au public ». Fiche illisible ou différente → la case reste « inconnu ».
// À appeler avant croiser(), pour que les fermetures exceptionnelles s'appliquent ensuite.
export function confirmerLibelles(p, habituels) {
  for (const [date, j] of Object.entries(p.jours)) {
    if (!j.a_confirmer) continue;
    const periode = habituels.find((h) => date >= h.debut && date <= h.fin);
    const publies = periode?.jours[jourSemaine(date)];
    if (publies && JSON.stringify(publies) === JSON.stringify(j.creneaux)) {
      p.jours[date] = { etat: "horaires", creneaux: j.creneaux, libelle: j.libelle };
    }
  }
}

// Complète les jours « non renseigné par paris.fr » avec les lignes de donnees-saisies/horaires.csv.
// Ne remplace jamais une fermeture ni un horaire publié par paris.fr. Renvoie les lignes refusées.
export function completerHoraires(piscines, lignes) {
  const refus = [];
  for (const l of lignes) {
    const creneaux = (l.creneaux || "").split(",").map((c) => c.trim().split("-"));
    const p = piscines.find((x) => x.id === l.id);
    const valide =
      p && JOURS.includes(l.jour) && l.source &&
      [l.date_debut, l.date_fin].every((d) => /^\d{4}-\d\d-\d\d$/.test(d || "")) && l.date_debut <= l.date_fin &&
      creneaux.every((c, i) =>
        c.length === 2 && c.every((h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)) && c[0] < c[1] && (i === 0 || creneaux[i - 1][1] <= c[0]));
    if (!valide) { refus.push(`horaires.csv : ligne ignorée (${Object.values(l).join(";")})`); continue; }
    for (const [date, j] of Object.entries(p.jours)) {
      if (j.raison !== "non renseigné par paris.fr") continue;
      if (date < l.date_debut || date > l.date_fin || jourSemaine(date) !== l.jour) continue;
      p.jours[date] = { etat: "horaires", creneaux, libelle: `Horaires saisis à la main (${l.source})` };
    }
  }
  return refus;
}
