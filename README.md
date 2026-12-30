# Piscirama

Application web mobile (PWA) : quelle piscine municipale de Paris est ouverte maintenant, et laquelle est la plus proche ?

## Organisation

- `scripts/collecte.mjs` : lit la page « tous les horaires » de paris.fr, contrôle les données et écrit `donnees/piscines.json`.
- `scripts/controle-fiches.mjs` : compare avec la fiche paris.fr de chaque piscine (fermetures et horaires exceptionnels) ; si la fiche dit « fermé », la piscine est affichée fermée ; si les horaires diffèrent, le jour passe en « Statut incertain ». Elle confirme aussi les cases au libellé ambigu (« ouverture scolaire »).
- `scripts/caracteristiques.mjs` : lit sur la même fiche les bassins (longueur, découvrable). Une valeur illisible est signalée ; la précédente est gardée 30 jours au plus.
- `site/notes.js` : note personnelle par piscine, gardée sur le téléphone.
- `site/recherche.js` : recherche d'une piscine par son nom, sur le téléphone (sans accents ni tirets, début de mot accepté).
- `site/signalement.js` : lien « Signaler une erreur » vers un formulaire Google (adresse et numéros des questions dans `FORMULAIRE` ; vide = lien masqué).
- `donnees-saisies/piscines-reference.csv` : coordonnées des piscines. Les colonnes `longueur_bassin_m` et `type_bassin` sont facultatives : une valeur saisie l'emporte sur la fiche paris.fr.
- `donnees-saisies/piscines-ajoutees.csv` : piscines hors tableau paris.fr, proposées par formulaire puis validées ; affichées « Horaires non suivis », jamais « Ouverte ».
- `donnees-saisies/fermetures.csv` : fermetures connues, prioritaires sur paris.fr.
- `donnees-saisies/horaires.csv` : horaires saisis à la main pour les jours que paris.fr laisse vides, avec date de fin obligatoire.
- `.github/workflows/collecte.yml` : collecte automatique à 5 h et 12 h (heure de Paris), ticket d'alerte en cas d'échec.

Horaires indicatifs : vérifiez sur paris.fr.

## Sources et licences

- Horaires et bassins : paris.fr (contenu © Ville de Paris), repris à titre d'information avec lien vers chaque fiche.
- Coordonnées des piscines : Paris Data, « Îlots de fraîcheur – Équipements / Activités », licence ODbL.
- Contours des arrondissements (`site/paris.json`) : Paris Data, « Arrondissements », licence ODbL.
- Fond de carte Plan IGN et géocodage : IGN – Géoplateforme, Licence Ouverte 2.0.
- `donnees-saisies/piscines-reference.csv` dérive de données ODbL : il est mis à disposition sous licence ODbL (https://opendatacommons.org/licenses/odbl/1-0/).

Détail affiché dans l'application : page `site/apropos.html`.
