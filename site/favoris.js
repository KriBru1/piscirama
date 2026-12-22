// Piscirama – piscines favorites, enregistrées sur le téléphone (localStorage), jamais envoyées ailleurs.
// Ce fichier ne dépend de rien : il tourne dans le navigateur et dans les tests (Node).

const CLE = "piscirama-favoris"; // contenu : la liste des identifiants, ex. ["2916","2939"]

// Un stockage illisible ou interdit ne doit jamais empêcher l'app de s'afficher : on repart d'une liste vide.
export function lireFavoris(stockage) {
  try {
    const liste = JSON.parse(stockage().getItem(CLE));
    return new Set(Array.isArray(liste) ? liste.map(String) : []);
  } catch {
    return new Set();
  }
}

// Renvoie false si le navigateur refuse l'enregistrement : le favori ne vaut alors que jusqu'à la fermeture de l'app.
export function ecrireFavoris(stockage, favoris) {
  try {
    stockage().setItem(CLE, JSON.stringify([...favoris]));
    return true;
  } catch {
    return false;
  }
}
