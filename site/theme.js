// Piscirama – mode clair ou sombre.
// Tant que rien n'est choisi, l'app suit le réglage du téléphone. Le choix est gardé sur le téléphone, jamais envoyé.
// Script classique chargé dans <head> : le bon mode est posé avant le premier affichage, sans éclair blanc.
(() => {
  const CLE = "piscirama-theme"; // contenu : "clair" ou "sombre" ; absent = suivre le téléphone
  const telephone = matchMedia("(prefers-color-scheme: dark)");
  let choix = null;
  const lire = () => {
    try {
      const v = localStorage.getItem(CLE);
      choix = v === "clair" || v === "sombre" ? v : null;
    } catch { /* stockage interdit : le choix ne vaut que pour cette page */ }
  };
  const sombre = () => (choix ? choix === "sombre" : telephone.matches);

  function appliquer() {
    document.documentElement.style.colorScheme = sombre() ? "dark" : "light"; // toutes les couleurs light-dark() suivent
    document.documentElement.dataset.theme = sombre() ? "sombre" : "clair"; // pour la carte, dont le fond est une image
    document.querySelector('meta[name="theme-color"]').content = sombre() ? "#0d2227" : "#d8eff2"; // barre du téléphone
    const bouton = document.getElementById("theme");
    if (bouton) {
      bouton.textContent = sombre() ? "☀\uFE0E" : "☾\uFE0E"; // l'icône montre le mode que l'on obtiendra
      bouton.ariaLabel = bouton.title = sombre() ? "Passer en mode clair" : "Passer en mode sombre";
    }
  }

  lire();
  appliquer();
  telephone.addEventListener("change", appliquer);
  window.addEventListener("storage", () => { lire(); appliquer(); }); // app ouverte dans deux onglets
  document.addEventListener("DOMContentLoaded", () => {
    appliquer();
    document.getElementById("theme")?.addEventListener("click", () => {
      const voulu = sombre() ? "clair" : "sombre";
      // Revenir au mode du téléphone efface le choix : l'app se remet à suivre son réglage.
      choix = (voulu === "sombre") === telephone.matches ? null : voulu;
      try {
        if (choix) localStorage.setItem(CLE, choix);
        else localStorage.removeItem(CLE);
      } catch { /* voir plus haut */ }
      appliquer();
    });
  });
})();
