// Piscirama – page principale : « quelle piscine est ouverte maintenant, et la plus proche ? »
// Tout est calculé sur le téléphone : la position ne quitte jamais l'appareil.
import { statut, distanceKm, trier } from "./statut.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const HOTEL_DE_VILLE = [48.8566, 2.3522]; // point de départ tant que la position n'est pas connue

let donnees = null;
let position = null;

// Jour et minute actuels à Paris, quel que soit le fuseau du téléphone
function instantParis(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d).map((x) => [x.type, x.value])
  );
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

const fmtKm = (k) => (k < 1 ? `${Math.round((k * 1000) / 50) * 50} m` : `${k.toFixed(1).replace(".", ",")} km`);

function afficher() {
  if (!donnees) return;
  const { date, min } = instantParis();
  const depart = position || HOTEL_DE_VILLE;
  const lignes = trier(
    donnees.piscines.map((p) => ({ p, km: distanceKm(depart, [p.lat, p.lon]), statut: statut(p, donnees.genere_le, date, min) }))
  );

  const nb = (codes) => lignes.filter((l) => codes.includes(l.statut.code)).length;
  $("resume").innerHTML =
    `<b>${nb(["ouverte", "bientot"])} ouvertes maintenant</b> sur ${lignes.length} · ${nb(["incertain"])} incertaines<br>` +
    `Distances depuis ${position ? "votre position" : "l'Hôtel de Ville : touchez « Me localiser »"}`;

  $("liste").innerHTML = lignes.map(({ p, km, statut: s }) => {
    const dest = `${p.lat},${p.lon}`;
    return `<li class="${s.code}">
      <div class="nom">${esc(p.nom.replace(/^Piscine (?=[A-ZÀ-Ý])/, ""))}</div><div class="km">${fmtKm(km)}</div>
      <div class="statut"><span class="pastille" aria-hidden="true"></span>${esc(s.texte)} <i>· ${esc(s.detail)}</i></div>
      <div class="actions">
        <a href="https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=transit" target="_blank" rel="noopener">Google Maps</a>
        <a href="https://citymapper.com/directions?endcoord=${dest}&endname=${encodeURIComponent(p.nom)}" target="_blank" rel="noopener">Citymapper</a>
        ${p.fiche ? `<a href="${esc(p.fiche)}" target="_blank" rel="noopener">Fiche paris.fr</a>` : ""}
      </div></li>`;
  }).join("");

  const g = new Date(donnees.genere_le);
  $("maj").textContent = `Données paris.fr du ${g.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} à ${g.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" })}`;
}

$("localiser").addEventListener("click", () => {
  if (!navigator.geolocation) { $("resume").textContent = "Géolocalisation indisponible sur cet appareil."; return; }
  $("localiser").textContent = "Localisation…";
  navigator.geolocation.getCurrentPosition(
    (g) => { position = [g.coords.latitude, g.coords.longitude]; $("localiser").textContent = "Me relocaliser"; afficher(); },
    () => { $("localiser").textContent = "Me localiser"; $("resume").textContent = "Position refusée ou indisponible : distances depuis l'Hôtel de Ville."; },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
});

setInterval(afficher, 60000); // le statut change avec l'heure : on recalcule chaque minute

fetch("piscines.json", { cache: "no-cache" })
  .then((r) => r.json())
  .then((d) => { donnees = d; afficher(); })
  .catch(() => { $("resume").textContent = "Impossible de charger les horaires. Vérifiez votre connexion."; });
