// Service worker : permet d'installer l'app et de l'ouvrir sans connexion.
// - L'application (pages, scripts) est gardée en cache.
// - Les horaires (piscines.json) sont pris sur le réseau d'abord ; la copie locale ne sert qu'en secours.
//   Si cette copie a plus de 36 h, le calcul du statut affiche « Statut incertain » de lui-même.
const CACHE = "piscirama-v3";
const APP = ["./", "index.html", "app.js?v=3", "statut.js?v=3", "manifest.webmanifest", "icon.svg", "vendor/leaflet.js", "vendor/leaflet.css"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // carte IGN et recherche d'adresse : jamais mises en cache
  // Réseau d'abord pour tout le site, pour toujours avoir la dernière version ; cache en secours hors connexion.
  e.respondWith(
    fetch(e.request)
      .then((r) => { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
