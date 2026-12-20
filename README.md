# Piscirama

Application web mobile (PWA) : quelle piscine municipale de Paris est ouverte maintenant, et laquelle est la plus proche ?

## Organisation

- `scripts/collecte.mjs` : lit la page « tous les horaires » de paris.fr, contrôle les données et écrit `donnees/piscines.json`.
- `scripts/controle-fiches.mjs` : compare avec la fiche paris.fr de chaque piscine (fermetures et horaires exceptionnels) ; si la fiche dit « fermé », la piscine est affichée fermée ; si les horaires diffèrent, le jour passe en « Statut incertain ».
- `donnees-saisies/piscines-reference.csv` : coordonnées et caractéristiques des piscines (saisie manuelle).
- `donnees-saisies/fermetures.csv` : fermetures connues, prioritaires sur paris.fr.
- `.github/workflows/collecte.yml` : collecte automatique à 5 h et 12 h (heure de Paris), ticket d'alerte en cas d'échec.

Horaires indicatifs : vérifiez sur paris.fr.
