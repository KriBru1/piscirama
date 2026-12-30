// Service worker : permet d'installer l'app et de l'ouvrir sans connexion.
// - L'application (pages, scripts, contours de Paris) est gardée en cache.
// - Les horaires (piscines.json) sont pris sur le réseau d'abord ; la copie locale ne sert qu'en secours.
//   Si cette copie a plus de 36 h, le calcul du statut affiche « Statut incertain » de lui-même.
//   Elle est prise dès l'installation, pour que la liste marche hors connexion même juste après une mise à jour.
// - Les tuiles du Plan IGN déjà affichées sont gardées (au plus 400, les plus anciennes sont effacées),
//   pour revoir hors connexion les quartiers déjà consultés. Aucune tuile n'est téléchargée à l'avance.
const CACHE = "piscirama-v26";
const CACHE_TUILES = "piscirama-tuiles-1"; // séparé : on ne le vide pas à chaque version de l'app
const MAX_TUILES = 400; // environ 10 à 15 Mo
const APP = ["./", "index.html", "apropos.html", "app.js?v=26", "theme.js?v=26", "statut.js?v=26", "bassins.js?v=26", "favoris.js?v=26", "notes.js?v=26", "recherche.js?v=26", "signalement.js?v=26", "piscines.json", "manifest.webmanifest", "icon.svg", "paris.json", "vendor/leaflet.js", "vendor/leaflet.css"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== CACHE_TUILES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.hostname === "data.geopf.fr" && url.pathname === "/wmts") return e.respondWith(tuile(e.request));
  if (url.origin !== location.origin) return; // recherche d'adresse : jamais mise en cache
  // Réseau d'abord pour tout le site, pour toujours avoir la dernière version ; cache en secours hors connexion.
  e.respondWith(
    fetch(e.request)
      .then((r) => { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

// Tuile de carte : copie locale d'abord (le Plan IGN change rarement), sinon réseau puis mise en cache.
async function tuile(req) {
  const cache = await caches.open(CACHE_TUILES);
  const enCache = await cache.match(req.url);
  if (enCache) return enCache;
  try {
    const r = await fetch(req.url, { mode: "cors", credentials: "omit" });
    if (r.ok) { await cache.put(req.url, r.clone()); nettoyer(cache); }
    return r;
  } catch {
    // Hors connexion (ou serveur sans CORS) : on tente la requête d'origine, sans la garder.
    return fetch(req).catch(() => new Response("", { status: 504, statusText: "Hors connexion" }));
  }
}

let ajouts = 0;
async function nettoyer(cache) {
  if (++ajouts % 20) return; // on ne compte les tuiles que toutes les 20 nouvelles
  const cles = await cache.keys(); // dans l'ordre d'ajout : les plus anciennes d'abord
  await Promise.all(cles.slice(0, Math.max(0, cles.length - MAX_TUILES)).map((k) => cache.delete(k)));
}
