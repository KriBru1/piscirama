// Piscirama – page principale : « quelle piscine est ouverte (maintenant ou à l'heure X), et la plus proche ? »
// Le statut et la distance sont calculés sur le téléphone : la position GPS ne quitte jamais l'appareil.
// Un nom de piscine est cherché sur le téléphone. Seule une adresse (texte validé qui n'est pas une piscine) est envoyée à l'API Adresse de l'IGN pour la convertir en coordonnées.
import { statut, distanceKm, trier, affHeure, estOuverte, prochaineOuverture } from "./statut.js?v=27";
import { texteLongueurs, correspond } from "./bassins.js?v=27";
import { lireFavoris, ecrireFavoris } from "./favoris.js?v=27";
import { lireNotes, modifierNote, ecrireNotes } from "./notes.js?v=27";
import { chercherPiscines } from "./recherche.js?v=27";
import { FORMULAIRE, PROPOSITION, lienSignalement } from "./signalement.js?v=27";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const HOTEL_DE_VILLE = [48.8566, 2.3522];
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const COULEUR = { ouverte: "#12a150", bientot: "#e08a00", fermee: "#d93025", incertain: "#8a94a6" };

let donnees = null;
let depart = null; // { pos: [lat, lon], libelle: "votre position" | adresse | "le point choisi" }
let enDirect = true; // true = « maintenant », false = jour et heure choisis
let selection = null;
const stockage = () => window.localStorage; // fonction : le simple accès peut être refusé par le navigateur
let favoris = lireFavoris(stockage);
let favorisSeuls = false; // l'app s'ouvre toujours sur toutes les piscines
let favorisNonGardes = false; // vrai si le navigateur refuse l'enregistrement
let notes = lireNotes(stockage);
let notesNonGardees = false; // idem pour les notes
const ETOILE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.3L12 17.4l-5.6 3 1.1-6.3L3 9.7l6.2-.9z"/></svg>';

// ---------- Date et heure à Paris ----------
function instantParis(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d).map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const versHHMM = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

// Instant étudié : maintenant, ou le jour et l'heure choisis
function instantEtudie() {
  if (enDirect) return instantParis();
  const [h, m] = ($("heure").value || "00:00").split(":").map(Number);
  return { date: $("jour").value, min: h * 60 + m };
}

function remplirJours() {
  const auj = instantParis().date;
  const jours = donnees.jours.filter((d) => d >= auj); // seuls les jours couverts par les données
  $("jour").innerHTML = jours.map((d, i) => {
    const dt = new Date(d + "T12:00:00Z");
    const lib = i === 0 ? "Aujourd'hui" : i === 1 ? "Demain" : `${JOURS[dt.getUTCDay()]} ${dt.getUTCDate()}`;
    return `<option value="${d}">${lib[0].toUpperCase() + lib.slice(1)}</option>`;
  }).join("");
}

function passerEnDirect() {
  enDirect = true;
  $("jour").selectedIndex = 0;
  $("heure").value = versHHMM(instantParis().min);
  afficher();
}

// ---------- Carte (fond Plan IGN, Géoplateforme) ----------
const carte = L.map("carte", { zoomControl: false }).setView(HOTEL_DE_VILLE, 12);
L.control.zoom({ position: "bottomright" }).addTo(carte);
const fond = L.tileLayer(
  "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}",
  { minZoom: 10, maxZoom: 18, attribution: "Fond de carte © IGN – Géoplateforme · Contours © Ville de Paris (ODbL)" }
).addTo(carte);

// Fond de repli : contours des arrondissements (fichier local, gardé hors connexion),
// placés SOUS les tuiles IGN : ils ne se voient que là où une tuile manque.
carte.createPane("repli").style.zIndex = 150;
fetch("paris.json")
  .then((r) => r.json())
  .then((geo) => L.geoJSON(geo, { pane: "repli", interactive: false, style: { color: "#6f8fd8", weight: 1, opacity: 0.7, fillColor: "#6f8fd8", fillOpacity: 0.08 } }).addTo(carte))
  .catch(() => {});

// Message si des tuiles n'ont pas pu être chargées (le plus souvent : pas de connexion).
let tuilesEnErreur = 0;
fond.on("loading", () => { tuilesEnErreur = 0; });
fond.on("tileerror", () => { tuilesEnErreur++; });
fond.on("load", () => { $("carte-info").hidden = tuilesEnErreur === 0; });
window.addEventListener("online", () => fond.redraw());
const marqueurs = {};

// Départ : une épingle nommée, présente dès l'ouverture (Hôtel de Ville) pour montrer d'où partent les distances.
// Elle ne se touche pas, pour ne pas masquer une piscine placée dessous.
const marqueurDepart = L.marker(HOTEL_DE_VILLE, {
  icon: L.divIcon({ className: "epingle", iconSize: [33, 44], iconAnchor: [16.5, 42], html: document.querySelector("#depart .epingle").innerHTML }),
  interactive: false, keyboard: false, zIndexOffset: 1000,
}).addTo(carte).bindTooltip("Départ", { permanent: true, direction: "bottom", offset: [0, 2], className: "nom-depart" });
// Trait entre le départ et la piscine sélectionnée : c'est la distance affichée (à vol d'oiseau).
const trait = L.polyline([], { weight: 3, dashArray: "2 7", className: "trait-depart", interactive: false });

function placerDepart(pos, libelle, zoom = false) {
  choisirDepart(false);
  depart = { pos, libelle };
  marqueurDepart.setLatLng(pos);
  if (zoom) surCarte((animate) => carte.setView(pos, ZOOM_MAX, { animate }));
  afficher();
}

// Toucher le fond de carte pose le départ. Le bouton « Choisir sur la carte » l'explique,
// et permet aussi de partir d'une piscine : le toucher suivant pose l'épingle, même sur un point.
let choixDepart = false;
function choisirDepart(actif) {
  choixDepart = actif;
  $("carte-boite").classList.toggle("choix-depart", actif);
  $("consigne").textContent = actif ? "Touchez la carte à l'endroit d'où vous partez" : "";
  $("choisir-depart").textContent = actif ? "Annuler" : "Choisir sur la carte";
}
const poserDepart = (latlng) => placerDepart([latlng.lat, latlng.lng], "le point choisi sur la carte");
carte.on("click", (e) => poserDepart(e.latlng));
$("choisir-depart").addEventListener("click", () => {
  if (choixDepart) return choisirDepart(false);
  if (!carteVisible) montrerCarte(true);
  choisirDepart(true);
  $("depart").scrollIntoView({ block: "start", behavior: defilement() });
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") choisirDepart(false); });

// L'app s'ouvre sur la carte. Quand la liste la masque, Leaflet ne sait pas la cadrer (taille nulle) :
// un cadrage demandé pendant ce temps est gardé, puis appliqué quand elle s'affiche.
let carteVisible = true;
let cadrage = null;
const surCarte = (f) => { if (carteVisible) f(!mouvementReduit()); else cadrage = f; };

function montrerCarte(visible) {
  carteVisible = visible;
  if (!visible) choisirDepart(false);
  $("carte-boite").hidden = !visible;
  $("vue-liste").setAttribute("aria-pressed", String(!visible));
  $("vue-carte").setAttribute("aria-pressed", String(visible));
  if (visible) {
    carte.invalidateSize({ animate: false });
    cadrage?.(false); // sans animation : Leaflet ignorerait un second cadrage demandé pendant la première
    cadrage = null;
  }
  afficher();
}

// ---------- Affichage ----------
const fmtKm = (k) => (k < 1 ? `${Math.round((k * 1000) / 50) * 50} m` : `${k.toFixed(1).replace(".", ",")} km`);

// Contenu d'une piscine : l'essentiel, puis les liens si elle est dépliée (ligne touchée, ou fiche sous la carte).
function contenu({ p, km, statut: s }, date, min, depliee, dansListe) {
  const dest = `${p.lat},${p.lon}`;
  const bassins = [texteLongueurs(p) && `<b>${esc(texteLongueurs(p))}</b>`, p.type_bassin && esc(p.type_bassin[0].toUpperCase() + p.type_bassin.slice(1))].filter(Boolean).join(" · ");
  const note = notes.get(p.id); // visible seulement sur la piscine touchée
  const signaler = lienSignalement(FORMULAIRE, { piscine: p, statut: s, date, min, genereLe: donnees.genere_le });
  return `
      <button type="button" class="nom" data-voir="${esc(p.id)}"${dansListe ? ` aria-expanded="${depliee}"` : ""}>${esc(nomCourt(p))}</button><div class="km">${fmtKm(km)}</div>
      <button type="button" class="etoile" data-favori="${esc(p.id)}" aria-pressed="${favoris.has(p.id)}" aria-label="Favori : ${esc(p.nom)}">${ETOILE}</button>
      <div class="statut"><span class="pastille" aria-hidden="true"></span>${esc(s.texte)} <i>${esc(s.detail)}</i></div>
      ${p.jours[date]?.source ? `<div class="source">Horaires : ${esc(p.jours[date].source)}</div>` : ""}
      ${bassins ? `<div class="infos">${bassins}</div>` : ""}${!depliee ? "" : `
      ${note ? `<div class="note"><b>Ma note :</b> ${esc(note)}</div>` : ""}
      <div class="actions">
        <a href="https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=transit" target="_blank" rel="noopener">Google Maps</a>
        <a href="https://citymapper.com/directions?endcoord=${dest}&endname=${encodeURIComponent(p.nom)}" target="_blank" rel="noopener">Citymapper</a>
        ${p.fiche ? `<a href="${esc(p.fiche)}" target="_blank" rel="noopener">Fiche paris.fr</a>` : ""}
        ${p.site ? `<a href="${esc(p.site)}" target="_blank" rel="noopener">Site de la piscine</a>` : ""}
        ${dansListe ? `<button type="button" data-carte="${esc(p.id)}">Voir sur la carte</button>` : ""}
        <button type="button" data-note="${esc(p.id)}" aria-label="${note ? "Modifier ma note" : "Ajouter une note"} : ${esc(p.nom)}">${note ? "Modifier ma note" : "Ajouter une note"}</button>
      </div>
      ${signaler ? `<a class="signaler" href="${esc(signaler)}" target="_blank" rel="noopener noreferrer" aria-label="Signaler une erreur : ${esc(p.nom)}">Signaler une erreur</a>` : ""}`}`;
}

// Piscine sélectionnée : point plus gros, cerclé de noir (de blanc en mode sombre), avec son nom et sa distance affichés en permanence.
// La couleur du point reste celle du statut.
function dessinerMarqueur({ p, km, statut: s }) {
  const m = marqueurs[p.id], choisie = p.id === selection;
  if (Boolean(m.getTooltip()?.options.permanent) !== choisie) {
    m.unbindTooltip().bindTooltip(p.nom, choisie ? { permanent: true, direction: "top", offset: [0, -14], className: "nom-choisi" } : {});
  }
  m.setRadius(choisie ? 14 : 8);
  m.setStyle({ fillColor: COULEUR[s.code], weight: choisie ? 4 : 2 });
  m.setTooltipContent(esc(choisie ? `${nomCourt(p)} · ${fmtKm(km)}` : `${p.nom} · ${s.texte}`));
  m.getElement()?.classList.toggle("point-choisi", choisie); // la couleur du cercle, en CSS, suit le mode clair ou sombre
  if (!choisie) return;
  m.bringToFront();
  m.openTooltip(); // passer le point au premier plan lui retire le focus, et Leaflet ferme alors l'étiquette du nom
}

function afficher() {
  if (!donnees) return;
  const { date, min } = instantEtudie();
  const longueur = Number($("longueur").value), decouvert = $("decouvert").value === "oui";
  const retenues = donnees.piscines.filter((p) => correspond(p, longueur, decouvert) && (!favorisSeuls || favoris.has(p.id)));
  const nbFavoris = donnees.piscines.filter((p) => favoris.has(p.id)).length;
  $("nb-favoris").textContent = nbFavoris ? `Favoris (${nbFavoris})` : "Favoris";
  const nbFiltres = Boolean(longueur) + decouvert;
  $("nb-filtres").textContent = nbFiltres ? `Filtres (${nbFiltres})` : "Filtres"; // panneau fermé, un filtre actif reste visible
  $("vue-favoris").setAttribute("aria-pressed", String(favorisSeuls));
  // Les piscines écartées par les filtres quittent aussi la carte.
  for (const p of donnees.piscines) {
    if (retenues.includes(p)) marqueurs[p.id].addTo(carte);
    else marqueurs[p.id].remove();
  }
  const lignes = parDistance(retenues);
  if (suggestions) proposerPiscines(); // le statut affiché sous le champ suit le jour et l'heure

  lignes.forEach(dessinerMarqueur);
  const elue = lignes.find((l) => l.p.id === selection); // absente si un filtre ou les favoris l'écartent
  if (elue) trait.setLatLngs([marqueurDepart.getLatLng(), [elue.p.lat, elue.p.lon]]).addTo(carte).bringToBack();
  else trait.remove();
  $("nom-depart").textContent = depart ? depart.libelle : "l'Hôtel de Ville";

  const nb = (codes) => lignes.filter((l) => codes.includes(l.statut.code)).length;
  const quand = enDirect ? "maintenant" : `${$("jour").selectedOptions[0]?.text.toLowerCase()} à ${affHeure(min).replaceAll(" ", "\u00a0")}`;
  $("quand").textContent = quand[0].toUpperCase() + quand.slice(1);
  $("maintenant").hidden = enDirect;
  const accord = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  const nonSuivies = lignes.filter((l) => l.p.ajoutee).length; // ajoutées à la main, sans horaires
  $("resume").innerHTML =
    `<b>${accord(nb(["ouverte", "bientot"]), "ouverte")} ${esc(quand)}</b><br>sur ${favorisSeuls ? accord(lignes.length, "favori") : lignes.length}${nbFiltres ? " avec ces filtres" : ""} · ${accord(nb(["incertain"]) - nonSuivies, "incertaine")}${nonSuivies ? ` · ${accord(nonSuivies, "non suivie")}` : ""}` +
    (favorisNonGardes ? "<br><b>Votre navigateur refuse d'enregistrer les favoris :</b> ils seront perdus à la fermeture." : "");

  proposerLaSuite(retenues, date, min);

  const choisie = carteVisible && elue;
  $("fiche").hidden = !choisie;
  $("fiche").className = choisie ? choisie.statut.code : "";
  $("fiche").innerHTML = choisie
    ? `<div class="titre-fiche"><span>Piscine sélectionnée</span><button type="button" data-fermer>Fermer</button></div>${contenu(choisie, date, min, true, false)}`
    : "";

  // Carte affichée, les liens sont dans la fiche. Sinon, la ligne touchée se déplie sur place.
  $("liste").innerHTML = lignes.map((l) => {
    const estElue = selection === l.p.id, depliee = estElue && !carteVisible;
    return `<li id="p-${esc(l.p.id)}" data-ligne="${esc(l.p.id)}" class="${l.statut.code}${estElue ? " choisie" : ""}${depliee ? " depliee" : ""}">${contenu(l, date, min, depliee, true)}</li>`;
  }
  ).join("") || `<li class="vide">${favorisSeuls && !nbFavoris
    ? "Aucun favori pour l'instant. Touchez « Favoris » pour revenir à la liste, puis l'étoile d'une piscine pour l'ajouter."
    : `Aucun${favorisSeuls ? " de vos favoris" : "e piscine"} ne correspond aux filtres.`}</li>`;

  const g = new Date(donnees.genere_le);
  $("maj").textContent = `Horaires paris.fr collectés le ${g.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} à ${g.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" })}.`;
}

// Le soir ou tôt le matin, aucune des 41 piscines n'est ouverte : on propose le prochain moment utile.
// Le moment proposé tient compte des filtres et des favoris, comme la liste.
function proposerLaSuite(retenues, date, min) {
  const rienOuvert = enDirect && !donnees.piscines.some((p) => estOuverte(statut(p, donnees.genere_le, date, min)));
  const suite = rienOuvert ? prochaineOuverture(retenues, donnees.genere_le, donnees.jours, date, min) : null;
  $("suite").hidden = !suite;
  if (!suite) return;
  const options = [...$("jour").options];
  const rang = options.findIndex((o) => o.value === suite.date);
  const jour = options[rang].text.toLowerCase();
  $("texte-suite").textContent = rang > 1 ? `Aucune ouverture confirmée avant ${jour}.` : "Aucune ouverture confirmée à cette heure-ci."; // ex. le 31/12 au soir
  $("voir-suite").textContent = `Voir les piscines ouvertes ${jour}`; // l'heure retenue s'affiche en haut une fois le bouton touché
  $("voir-suite").onclick = () => {
    enDirect = false;
    $("jour").value = suite.date;
    $("heure").value = versHHMM(suite.min);
    afficher();
    $("ouvrir-moment").focus({ preventScroll: true }); // le bouton touché vient de disparaître
  };
}

function basculerFavori(id, dansFiche) {
  if (!favorisNonGardes) favoris = lireFavoris(stockage); // relu avant d'écrire : l'app peut être ouverte deux fois
  if (!favoris.delete(id)) favoris.add(id);
  favorisNonGardes = !ecrireFavoris(stockage, favoris);
  afficher();
  // La liste vient d'être reconstruite : on rend le focus à l'étoile (clavier, lecteur d'écran).
  ((dansFiche && $("fiche").querySelector(".etoile")) || $("p-" + id)?.querySelector(".etoile") || $("vue-favoris")).focus({ preventScroll: true });
}

// ---------- Note personnelle ----------
// La fenêtre de saisie est à part : la liste et la fiche sont reconstruites chaque minute, ce qui effacerait un texte en cours.
// Chaque frappe est enregistrée : rien n'est perdu si le téléphone ferme l'app ou si on revient en arrière.
let noteOuverte = null; // { id, dansFiche, effacee: texte à rétablir }

function ouvrirNote(id, dansFiche) {
  if (!notesNonGardees) notes = lireNotes(stockage); // relu : l'app peut être ouverte deux fois
  noteOuverte = { id, dansFiche, effacee: "" };
  $("note-piscine").textContent = nomCourt(donnees.piscines.find((p) => p.id === id));
  $("note-texte").value = notes.get(id) || "";
  majNote();
  $("note").showModal();
}

function majNote() {
  $("note-refus").hidden = !notesNonGardees;
  $("note-effacer").textContent = noteOuverte.effacee ? "Rétablir" : "Effacer";
  $("note-effacer").hidden = !noteOuverte.effacee && !$("note-texte").value.trim();
}

function enregistrerNote() {
  if (!notesNonGardees) notes = lireNotes(stockage);
  modifierNote(notes, noteOuverte.id, $("note-texte").value);
  notesNonGardees = !ecrireNotes(stockage, notes);
  majNote();
}

$("note-texte").addEventListener("input", () => { noteOuverte.effacee = ""; enregistrerNote(); });
$("note-effacer").addEventListener("click", () => {
  const texte = $("note-texte").value;
  $("note-texte").value = noteOuverte.effacee;
  noteOuverte.effacee = noteOuverte.effacee ? "" : texte;
  enregistrerNote();
});
$("note").addEventListener("close", () => { // bouton « Terminé », touche Échap ou retour du téléphone
  const { id, dansFiche } = noteOuverte;
  afficher();
  ((dansFiche ? $("fiche") : $("p-" + id))?.querySelector("[data-note]") || $("vue-carte")).focus({ preventScroll: true });
});

function choisirVue(seuls) {
  favorisSeuls = seuls;
  afficher();
}

const mouvementReduit = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const defilement = () => (mouvementReduit() ? "auto" : "smooth");

// Leaflet traite une durée de 0 comme « durée par défaut » : sans animation, il faut setView.
const ZOOM_MAX = 12; // environ 10 km de large sur un téléphone : on garde la vue d'ensemble de Paris
// Piscine choisie : la carte cadre à la fois le départ et la piscine, sans dépasser ce zoom.
// Marges : place pour l'étiquette du nom au-dessus de la piscine et celle du départ en dessous.
function centrer(pos) {
  const cadre = L.latLngBounds([marqueurDepart.getLatLng(), pos]);
  const options = { paddingTopLeft: [70, 60], paddingBottomRight: [70, 45], maxZoom: ZOOM_MAX };
  if (mouvementReduit()) carte.fitBounds(cadre, { ...options, animate: false });
  else carte.flyToBounds(cadre, { ...options, duration: 0.6 });
}

// Vue liste : la piscine se déplie sur place. Vue carte : la carte et la fiche de la piscine sont visibles ensemble.
let retourListe = null; // d'où vient la sélection : "liste" (vue liste) ou "ligne" (liste sous la carte) ; « Fermer » y ramène
function choisir(id, origine) {
  if (origine === "liste" && !carteVisible) {
    selection = selection === id ? null : id; // toucher à nouveau replie
    afficher();
    return $("p-" + id).querySelector(".nom").focus({ preventScroll: true });
  }
  const p = donnees.piscines.find((x) => x.id === id);
  selection = id;
  if (origine === "recherche" && !carteVisible) {
    afficher();
    return montrerLigne(id);
  }
  retourListe = origine === "voir" ? "liste" : origine === "liste" ? "ligne" : null;
  if (carteVisible) afficher();
  else montrerCarte(true);
  if (origine === "carte") carte.panInside([p.lat, p.lon], { padding: [90, 60], animate: !mouvementReduit() });
  else centrer([p.lat, p.lon]);
  $("fiche").focus({ preventScroll: true }); // ferme aussi le clavier du téléphone
  $("carte-boite").scrollIntoView({ block: "start", behavior: defilement() });
}

function montrerLigne(id) {
  const ligne = $("p-" + id);
  ligne.querySelector(".nom").focus({ preventScroll: true }); // ferme aussi le clavier du téléphone
  ligne.scrollIntoView({ block: "center", behavior: defilement() });
}

function fermerFiche() {
  const id = selection;
  selection = null;
  if (retourListe === "liste") montrerCarte(false);
  else afficher();
  if (retourListe) montrerLigne(id);
  else $("vue-carte").focus({ preventScroll: true });
}

// ---------- Commandes ----------
$("localiser").addEventListener("click", () => {
  if (!navigator.geolocation) { $("resume").textContent = "Géolocalisation indisponible : cherchez une adresse, ou choisissez votre départ sur la carte."; return; }
  $("localiser").lastElementChild.textContent = "Localisation…";
  navigator.geolocation.getCurrentPosition(
    (g) => { $("localiser").lastElementChild.textContent = "Autour de moi"; placerDepart([g.coords.latitude, g.coords.longitude], "votre position", true); },
    () => { $("localiser").lastElementChild.textContent = "Autour de moi"; $("resume").textContent = "Position refusée ou indisponible : cherchez une adresse, ou choisissez votre départ sur la carte."; },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
});

// ---------- Recherche : une piscine par son nom, ou une adresse de départ ----------
let suggestions = false; // vrai quand la liste sous le champ montre des piscines
let demande = 0; // numéro de la dernière saisie : une réponse de l'IGN arrivée trop tard est ignorée

const nomCourt = (p) => p.nom.trim().replace(/^Piscine (?=[A-ZÀ-Ý])/, "");
const parDistance = (piscines) => {
  const { date, min } = instantEtudie();
  const pos = depart?.pos || HOTEL_DE_VILLE;
  return trier(piscines.map((p) => ({ p, km: distanceKm(pos, [p.lat, p.lon]), statut: statut(p, donnees.genere_le, date, min) })));
};

// À chaque lettre : les piscines sont cherchées sur le téléphone, rien n'est envoyé.
// La recherche porte sur les 41 piscines, même si un filtre ou les favoris en cachent une partie.
function proposerPiscines() {
  const q = $("adresse").value.trim();
  const trouvees = donnees ? chercherPiscines(donnees.piscines, q) : [];
  suggestions = trouvees.length > 0;
  $("resultats").innerHTML = suggestions
    ? '<li class="titre">Piscines</li>' +
      parDistance(trouvees).map(({ p, statut: s }) => `<li><button type="button" class="piscine" data-piscine="${esc(p.id)}"><b>${esc(nomCourt(p))}</b><span>${esc(s.texte)}</span></button></li>`).join("") +
      (q.length < 3 ? "" : `<li class="titre">Adresse</li><li><button type="button" data-adresse>Chercher l'adresse « ${esc(q)} »</button></li>`)
    : "";
}

function fermerRecherche() {
  demande++;
  suggestions = false;
  $("resultats").innerHTML = "";
}

// Piscine choisie : on lève ce qui la cacherait (filtres, favoris), puis on la montre.
function allerALaPiscine(id) {
  const p = donnees.piscines.find((x) => x.id === id);
  if (!correspond(p, Number($("longueur").value), $("decouvert").value === "oui")) {
    $("longueur").value = "0";
    $("decouvert").value = "";
  }
  if (!favoris.has(id)) favorisSeuls = false;
  $("adresse").value = "";
  fermerRecherche();
  choisir(id, "recherche");
}

// Adresse : un seul appel à l'API Adresse (IGN) quand on valide, pas à chaque lettre tapée.
async function chercherAdresse() {
  const q = $("adresse").value.trim();
  if (q.length < 3) return;
  const sansPiscine = !donnees || !chercherPiscines(donnees.piscines, q).length;
  fermerRecherche();
  const numero = demande;
  $("resultats").innerHTML = "<li>Recherche…</li>";
  try {
    // citycode=75056 (Paris) : sans lui, une rue incomplète (« rue des plan ») ne ramène que des rues d'autres villes.
    const url = `https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(q)}&limit=5&citycode=75056&lat=${HOTEL_DE_VILLE[0]}&lon=${HOTEL_DE_VILLE[1]}`;
    const r = await (await fetch(url)).json();
    if (numero !== demande) return;
    adresses = (r.features || []).filter((f) => String(f.properties.postcode || "").startsWith("75"));
    $("resultats").innerHTML = adresses.length
      ? adresses.map((f, i) => `<li><button type="button" data-res="${i}">${esc(f.properties.label)}</button></li>`).join("")
      : `<li>Aucune ${sansPiscine ? "piscine ni " : ""}adresse trouvée à Paris.</li>`;
  } catch {
    if (numero === demande) $("resultats").innerHTML = `<li>${sansPiscine ? "Aucune piscine à ce nom. " : ""}Recherche d'adresse impossible (connexion ?).</li>`;
  }
}
let adresses = []; // dernières adresses proposées par l'IGN

$("adresse").addEventListener("input", () => { demande++; proposerPiscines(); });
$("recherche").addEventListener("submit", (e) => {
  e.preventDefault();
  proposerPiscines();
  const trouvees = $("resultats").querySelectorAll("[data-piscine]");
  // Une seule piscine : on y va. Plusieurs : la liste reste affichée pour choisir. Aucune : c'est une adresse.
  if (trouvees.length === 1) allerALaPiscine(trouvees[0].dataset.piscine);
  else if (!trouvees.length) chercherAdresse();
});
$("resultats").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.piscine) return allerALaPiscine(b.dataset.piscine);
  if ("adresse" in b.dataset) return chercherAdresse();
  const f = adresses[Number(b.dataset.res)];
  $("adresse").value = f.properties.label;
  fermerRecherche();
  placerDepart([f.geometry.coordinates[1], f.geometry.coordinates[0]], f.properties.label, true);
});

$("jour").addEventListener("change", () => { enDirect = false; afficher(); });
$("heure").addEventListener("input", () => { enDirect = false; afficher(); });
$("longueur").addEventListener("change", afficher);
$("decouvert").addEventListener("change", afficher);
$("maintenant").addEventListener("click", passerEnDirect);
$("vue-favoris").addEventListener("click", () => choisirVue(!favorisSeuls));
$("vue-liste").addEventListener("click", () => montrerCarte(false));
$("vue-carte").addEventListener("click", () => (selection && !carteVisible ? choisir(selection, "voir") : montrerCarte(true)));

// Un seul panneau de réglages ouvert à la fois
const PANNEAUX = { "ouvrir-moment": "moment", "ouvrir-filtres": "filtres" };
for (const bouton of Object.keys(PANNEAUX)) {
  $(bouton).addEventListener("click", () => {
    const ouvrir = $(PANNEAUX[bouton]).hidden;
    for (const [b, panneau] of Object.entries(PANNEAUX)) {
      const ouvert = ouvrir && b === bouton;
      $(panneau).hidden = !ouvert;
      $(b).setAttribute("aria-expanded", String(ouvert));
    }
  });
}
$("liste").addEventListener("click", (e) => {
  if (e.target.closest("a")) return;
  const b = e.target.closest("button");
  if (b?.dataset.favori) return basculerFavori(b.dataset.favori);
  if (b?.dataset.note) return ouvrirNote(b.dataset.note, false);
  if (b?.dataset.carte) return choisir(b.dataset.carte, "voir");
  const ligne = e.target.closest("[data-ligne]"); // toute la ligne se touche, pas seulement le nom
  if (ligne && (b || !ligne.classList.contains("depliee"))) choisir(ligne.dataset.ligne, "liste");
});
$("fiche").addEventListener("click", (e) => {
  const b = e.target.closest("[data-voir], [data-favori], [data-note], [data-fermer]");
  if (!b) return;
  if (b.dataset.favori) basculerFavori(b.dataset.favori, true);
  else if (b.dataset.note) ouvrirNote(b.dataset.note, true);
  else if (b.dataset.voir) centrer(marqueurs[b.dataset.voir].getLatLng());
  else fermerFiche();
});
setInterval(() => { if (enDirect) passerEnDirect(); }, 60000);

$("proposer").hidden = !PROPOSITION;
$("lien-proposer").href = PROPOSITION;

// ---------- Chargement ----------
fetch("piscines.json", { cache: "no-cache" })
  .then((r) => r.json())
  .then((d) => {
    donnees = d;
    for (const p of d.piscines) {
      marqueurs[p.id] = L.circleMarker([p.lat, p.lon], { radius: 8, color: "#fff", weight: 2, fillColor: COULEUR.incertain, fillOpacity: 1 })
        .addTo(carte).bindTooltip(p.nom).on("click", (ev) => { L.DomEvent.stop(ev); if (choixDepart) poserDepart(ev.latlng); else choisir(p.id, "carte"); });
    }
    surCarte((animate) => carte.fitBounds(L.latLngBounds(d.piscines.map((p) => [p.lat, p.lon])), { padding: [12, 12], animate }));
    $("ouvrir-filtres").hidden = !d.piscines.some((p) => p.longueur_bassin_m); // données d'avant l'ajout des bassins : pas de filtre
    remplirJours();
    passerEnDirect();
  })
  .catch(() => { $("resume").textContent = "Impossible de charger les horaires. Vérifiez votre connexion."; });

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
