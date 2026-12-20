// Piscirama – contrôle croisé avec les fiches paris.fr de chaque piscine.
//
// Pourquoi : la page « tous les horaires » est notre source principale, mais la fiche
// de chaque piscine liste aussi les « fermetures ou horaires exceptionnels » (nettoyage,
// travaux, veille de Noël…). Si les deux sources ne disent pas la même chose pour un jour,
// on ne sait pas qui a raison. Si la fiche dit « fermé », la piscine est affichée fermée ;
// si les horaires diffèrent, la case passe en « inconnu » (« Statut incertain », jamais « Ouverte »).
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
