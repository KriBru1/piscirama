// Piscirama – collecte quotidienne des horaires des piscines de Paris.
//
// Ce que fait ce script, dans l'ordre :
//   1. télécharge la page « tous les horaires » de paris.fr (41 piscines, 10 jours) ;
//   2. lit le tableau et transforme chaque case en créneaux datés ;
//   3. ajoute les coordonnées et les fermetures saisies à la main ;
//   4. compare avec la fiche paris.fr de chaque piscine (fermetures exceptionnelles) :
//      en cas de désaccord, la case passe en « inconnu » (voir controle-fiches.mjs) ;
//      la même fiche donne les bassins (voir caracteristiques.mjs) ;
//   5. contrôle le résultat ;
//   6. écrit donnees/piscines.json, sauf si un contrôle bloquant échoue :
//      dans ce cas il garde le fichier de la veille et s'arrête en erreur
//      (GitHub Actions ouvrira alors un ticket d'alerte).
//
// Aucune dépendance externe : Node 22 suffit.
// Usage : node scripts/collecte.mjs            (télécharge la page)
//         node scripts/collecte.mjs page.html  (utilise une page déjà enregistrée)

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { lireExceptions, lireHabituels, confirmerLibelles, completerHoraires, croiser } from "./controle-fiches.mjs";
import { completerCaracteristiques } from "./caracteristiques.mjs";
import { lireAjoutees } from "./piscines-ajoutees.mjs";

const SOURCE = "https://www.paris.fr/lieux/piscines/tous-les-horaires";
const FICHIER_SORTIE = "donnees/piscines.json";
const MIN_PISCINES = 39; // 41 attendues : en dessous de 39, on refuse de publier
const NB_JOURS = 10;
const MAX_PART_INCONNU = 0.3; // plus de 30 % de cases illisibles = page probablement cassée

const alertes = []; // problèmes à signaler, sans bloquer
const erreurs = []; // problèmes bloquants

// ---------- Outils ----------

// Date du jour à Paris, au format AAAA-MM-JJ (le serveur GitHub est en heure UTC).
function aujourdhuiParis() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
}

function decoderHtml(t) {
  return t
    .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

function enMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

// Lit un fichier CSV simple séparé par des points-virgules.
function lireCsv(chemin) {
  const lignes = readFileSync(chemin, "utf8").replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const entetes = lignes.shift().split(";");
  return lignes
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => Object.fromEntries(l.split(";").map((v, i) => [entetes[i], v.trim()])));
}

// ---------- 1. Récupération de la page ----------

async function recupererPage() {
  const fichierLocal = process.argv[2];
  if (fichierLocal) return readFileSync(fichierLocal, "utf8");
  const rep = await fetch(SOURCE, { headers: { "User-Agent": "Piscirama/0.1 (projet personnel non commercial)" } });
  if (!rep.ok) throw new Error(`paris.fr a répondu ${rep.status}`);
  return rep.text();
}

// ---------- 2. Lecture du tableau ----------

// La page contient deux tableaux identiques (ordinateur et mobile) : on lit celui « ordinateur ».
function extraireTableau(html) {
  const debut = html.indexOf('data-timetables-target="content"');
  const fin = html.indexOf('data-timetables-target="contentMobile"');
  if (debut < 0 || fin < 0) throw new Error("tableau des horaires introuvable : la page a peut-être changé de format");
  return html.slice(debut, fin);
}

// En-têtes « sam. 19/12 » → dates complètes. L'année est déduite : un mois
// inférieur au mois courant signifie qu'on est passé à l'année suivante.
function lireDates(tableau, aujourdhui) {
  const [annee, mois] = aujourdhui.split("-").map(Number);
  return [...tableau.matchAll(/<th[^>]*>\s*[a-zé]+\.\s*(\d{2})\/(\d{2})\s*<\/th>/g)].map(([, j, m]) => {
    const a = Number(m) < mois ? annee + 1 : annee;
    return `${a}-${m}-${j}`;
  });
}

// Transforme le contenu d'une case en { etat, creneaux, libelle, raison }.
//   etat = "horaires" : créneaux d'ouverture au public connus
//   etat = "fermee"   : la source indique « Fermé »
//   etat = "inconnu"  : donnée absente, illisible ou douteuse → l'app affichera « Statut incertain »
function lireCase(brut) {
  const texte = decoderHtml(brut).replace(/\s+/g, " ").trim();
  if (/equipment-closed'?>\s*Fermé/.test(texte)) return { etat: "fermee" };
  if (/Non renseigné/.test(texte)) return { etat: "inconnu", raison: "non renseigné par paris.fr" };

  const creneaux = [...texte.matchAll(/(\d{2}:\d{2}) à (\d{2}:\d{2})/g)].map(([, d, f]) => [d, f]);
  const libelle = texte.split(/<br\s*\/?>/)[0].replace(/<[^>]+>/g, "").trim();
  if (creneaux.length === 0) return { etat: "inconnu", raison: "case illisible", brut: texte.slice(0, 120) };

  // Contrôles de cohérence des créneaux
  let fin = -1;
  for (const [d, f] of creneaux) {
    const md = enMinutes(d), mf = enMinutes(f);
    if (mf <= md) return { etat: "inconnu", raison: `créneau impossible ${d}-${f}`, libelle };
    if (md < fin) return { etat: "inconnu", raison: "créneaux qui se chevauchent", libelle };
    if (md < 5 * 60) return { etat: "inconnu", raison: `ouverture anormalement tôt (${d})`, libelle };
    fin = mf;
  }

  // Un libellé « horaires d'ouverture scolaire » peut désigner des créneaux réservés aux écoles :
  // dans le doute, on ne promet pas que la piscine est ouverte au public. Le doute n'est levé que si
  // la fiche de la piscine annonce les mêmes créneaux au public (confirmerLibelles, étape 4).
  if (/ouverture scolaire/i.test(libelle)) {
    return { etat: "inconnu", raison: "libellé « ouverture scolaire » : créneau peut-être fermé au public", creneaux, libelle, a_confirmer: true };
  }
  return { etat: "horaires", creneaux, libelle };
}

function lirePiscines(tableau, dates) {
  const lignes = tableau.split(/<tr class="paris-table-tr" /).slice(1);
  return lignes
    .filter((l) => l.includes("data-id="))
    .map((l) => {
      const id = l.match(/data-id="(\d+)"/)[1];
      const nom = decoderHtml(l.match(/data-name="([^"]*)"/)[1]);
      const lien = l.match(/href="([^"]+)"/)?.[1];
      const cases = [...l.matchAll(/<div class="equipement-tooltip">([\s\S]*?)<\/div>\s*<\/td>/g)].map((m) => m[1]);
      if (cases.length !== dates.length) alertes.push(`${nom} : ${cases.length} cases pour ${dates.length} jours`);
      const jours = {};
      dates.forEach((date, i) => {
        jours[date] = cases[i] !== undefined ? lireCase(cases[i]) : { etat: "inconnu", raison: "case manquante" };
      });
      return { id, nom, fiche: lien ? `https://www.paris.fr${lien}` : null, jours };
    });
}

// ---------- 3. Compléments saisis à la main ----------

function ajouterReference(piscines) {
  const ref = Object.fromEntries(lireCsv("donnees-saisies/piscines-reference.csv").map((r) => [r.id, r]));
  for (const p of piscines) {
    const r = ref[p.id];
    if (!r || !r.lat || !r.lon) {
      erreurs.push(`${p.nom} (id ${p.id}) : pas de coordonnées dans piscines-reference.csv`);
      continue;
    }
    p.lat = Number(r.lat);
    p.lon = Number(r.lon);
    // Vide = règle générale de paris.fr (45 min). Vallerey ferme ses caisses 1 h avant.
    if (r.derniere_entree_min) p.derniere_entree_min = Number(r.derniere_entree_min);
  }
}

// Une fermeture saisie à la main l'emporte toujours sur paris.fr.
function appliquerFermetures(piscines) {
  const fermetures = lireCsv("donnees-saisies/fermetures.csv");
  for (const f of fermetures) {
    const p = piscines.find((x) => x.id === f.id);
    if (!p) { alertes.push(`fermetures.csv : id ${f.id} inconnu`); continue; }
    for (const date of Object.keys(p.jours)) {
      if (date >= f.date_debut && (!f.date_fin || date <= f.date_fin)) {
        p.jours[date] = { etat: "fermee", raison: `fermeture saisie : ${f.motif || "sans motif"}` };
      }
    }
  }
}

// Horaires saisis à la main pour les jours que paris.fr laisse vides (ex. Georges-Vallerey, gérée par l'UCPA).
function ajouterHorairesSaisis(piscines) {
  alertes.push(...completerHoraires(piscines, lireCsv("donnees-saisies/horaires.csv")));
}

// ---------- 4. Contrôle croisé avec les fiches ----------

// Deux essais : une panne passagère de paris.fr ne doit pas laisser une piscine en « incertain » jusqu'à la collecte suivante.
async function telechargerFiche(url) {
  for (let essai = 1; ; essai++) {
    try {
      const rep = await fetch(url, { headers: { "User-Agent": "Piscirama/0.1 (projet personnel non commercial)" } });
      if (!rep.ok) throw new Error(String(rep.status));
      return await rep.text();
    } catch (e) {
      if (essai === 2) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

// Télécharge les 41 fiches une par une (pause de 0,5 s pour ménager paris.fr).
// Une fiche illisible ne bloque pas la publication : elle est seulement signalée.
// Renvoie aussi le HTML des fiches lues, pour en tirer les bassins.
async function controlerFiches(piscines) {
  let lues = 0, ecarts = 0, exceptions = 0;
  const echecs = [], html = {};
  for (const p of piscines) {
    if (!p.fiche) { echecs.push(p.nom); continue; }
    try {
      const fiche = await telechargerFiche(p.fiche);
      html[p.id] = fiche;
      const ex = lireExceptions(fiche);
      confirmerLibelles(p, lireHabituels(fiche));
      exceptions += ex.length;
      const liste = croiser(p, ex);
      liste.forEach((e) => alertes.push(`contrôle fiche : ${e}`));
      ecarts += liste.length;
      lues++;
    } catch {
      echecs.push(p.nom);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  // Aucune exception sur aucune fiche : très improbable, la fiche a sans doute changé de format.
  if (lues >= 30 && exceptions === 0) alertes.push("contrôle fiche : aucune fermeture exceptionnelle lue sur les fiches, format paris.fr peut-être changé");
  if (echecs.length) alertes.push(`contrôle fiche impossible pour ${echecs.length} piscine(s) : ${echecs.join(", ")}`);
  return { lues, ecarts, exceptions, html };
}

// Bassins : lus sur la fiche ; si elle manque, on garde 30 jours au plus les valeurs précédentes.
// Une anomalie est signalée, sans jamais bloquer la publication des horaires.
function ajouterCaracteristiques(piscines, html, aujourdhui) {
  const avant = existsSync(FICHIER_SORTIE) ? JSON.parse(readFileSync(FICHIER_SORTIE, "utf8")).piscines : [];
  const ref = lireCsv("donnees-saisies/piscines-reference.csv");
  const parId = (liste, id) => liste.find((x) => x.id === id);
  for (const p of piscines) {
    alertes.push(...completerCaracteristiques(p, html[p.id] || null, parId(avant, p.id), parId(ref, p.id), aujourdhui));
  }
}

// ---------- 5. Contrôles ----------

function controler(piscines, dates, aujourdhui) {
  if (piscines.length < MIN_PISCINES) erreurs.push(`seulement ${piscines.length} piscines lues (minimum ${MIN_PISCINES})`);
  if (dates.length !== NB_JOURS) erreurs.push(`${dates.length} jours dans le tableau au lieu de ${NB_JOURS}`);

  const hier = new Date(Date.parse(aujourdhui) - 86400000).toISOString().slice(0, 10);
  if (dates[0] !== aujourdhui && dates[0] !== hier) erreurs.push(`le tableau commence le ${dates[0]}, pas aujourd'hui (${aujourdhui})`);

  const toutes = piscines.flatMap((p) => Object.values(p.jours));
  const inconnues = toutes.filter((j) => j.etat === "inconnu").length;
  if (toutes.length && inconnues / toutes.length > MAX_PART_INCONNU) {
    erreurs.push(`${inconnues} cases sur ${toutes.length} illisibles ou non renseignées`);
  }

  // Piscine présente dans le fichier précédent mais absente aujourd'hui
  if (existsSync(FICHIER_SORTIE)) {
    const avant = JSON.parse(readFileSync(FICHIER_SORTIE, "utf8"));
    const ids = new Set(piscines.map((p) => p.id));
    for (const p of avant.piscines) if (!p.ajoutee && !ids.has(p.id)) alertes.push(`${p.nom} a disparu de la page paris.fr`);
  }
  return { cases: toutes.length, inconnues };
}

// ---------- 6. Exécution ----------

const aujourdhui = aujourdhuiParis();
const html = await recupererPage();
const tableau = extraireTableau(html);
const dates = lireDates(tableau, aujourdhui);
const piscines = lirePiscines(tableau, dates);
ajouterReference(piscines);
ajouterHorairesSaisis(piscines);
appliquerFermetures(piscines); // après les horaires saisis : une fermeture l'emporte toujours
// Le contrôle des fiches est sauté si on rejoue une page enregistrée (hors ligne) ou si CONTROLE_FICHES=0.
const fiches = process.argv[2] || process.env.CONTROLE_FICHES === "0" ? null : await controlerFiches(piscines);
ajouterCaracteristiques(piscines, fiches?.html || {}, aujourdhui);
const stats = controler(piscines, dates, aujourdhui);
// Ajoutées après les contrôles, qui portent sur les seules piscines de paris.fr.
const ajoutees = lireAjoutees(lireCsv("donnees-saisies/piscines-ajoutees.csv"), piscines.map((p) => p.id));
alertes.push(...ajoutees.alertes);

for (const p of piscines) {
  for (const [date, j] of Object.entries(p.jours)) {
    if (j.etat === "inconnu" && j.raison !== "non renseigné par paris.fr") alertes.push(`${p.nom}, ${date} : ${j.raison}`);
  }
}

console.log(`Piscines lues : ${piscines.length} · jours : ${dates[0]} → ${dates.at(-1)}`);
console.log(`Cases : ${stats.cases}, dont ${stats.inconnues} en statut inconnu`);
console.log(`Bassins connus : ${piscines.filter((p) => p.longueur_bassin_m).length}/${piscines.length}`);
console.log(fiches ? `Fiches contrôlées : ${fiches.lues}/${piscines.length}, écarts : ${fiches.ecarts}` : "Contrôle des fiches non lancé");
console.log(`Piscines ajoutées à la main : ${ajoutees.piscines.length}`);
alertes.forEach((a) => console.log(`ALERTE  ${a}`));
erreurs.forEach((e) => console.log(`ERREUR  ${e}`));

if (erreurs.length) {
  console.log("Publication refusée : le fichier précédent est conservé.");
  process.exit(1);
}

mkdirSync("donnees", { recursive: true });
writeFileSync(
  FICHIER_SORTIE,
  JSON.stringify({ genere_le: new Date().toISOString(), source: SOURCE, jours: dates, alertes, piscines: [...piscines, ...ajoutees.piscines] }, null, 1) + "\n"
);
console.log(`OK : ${FICHIER_SORTIE} écrit.`);
