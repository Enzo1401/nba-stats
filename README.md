# Stats NBA

Site de suivi de la saison NBA : forme des équipes et des joueurs, classement, meilleurs joueurs, statistiques, calendrier, régularité des joueurs, avant-matchs avec blessures et feuilles de match.

Il faut Node.js 20 ou plus récent. Il n'y a rien à installer.

- `npm start` : lance le site sur http://localhost:3000 et l'actualise chaque minute.
- `npm run update` : actualise une seule fois `public/data/season.json`. Le dossier `public/` peut alors être mis sur un hébergement statique.
- `npm test` : lance les tests.

| Fichier | Rôle |
|---|---|
| `update.js` | télécharge les données ESPN |
| `public/stats.js` | fait tous les calculs (moyennes, forme, classement) |
| `public/model.js` | projections, chances des paris (80 % marché, 20 % statistiques), ticket et règlement |
| `public/app.js` | affiche les pages |
| `server.js` | sert le site |

Les données viennent d'une interface publique d'ESPN, non documentée et sans garantie : elle peut changer.

## Historique des paris

`public/history.json` reçoit les paris de chaque soirée dans les 12 heures avant le premier match. Une soirée déjà enregistrée n’est jamais réécrite ; l’historique Git en garde la preuve datée.

## Cotes

Les cotes des matchs et des joueurs sont celles de DraftKings, publiées par ESPN et relues toutes les heures. Betclic ne fournit pas les siennes : la page Paris permet de saisir ses propres cotes pour les comparer à la cote minimale.

## Mise à jour automatique

`.github/workflows/site.yml` actualise les données toutes les heures et déploie `public/` sur GitHub Pages. À activer une fois : Settings, Pages, Source : « GitHub Actions ».
