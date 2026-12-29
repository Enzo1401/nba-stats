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
| `public/model.js` | projections, chances de victoire, vérification de ticket et règlement |
| `public/app.js` | affiche les pages |
| `server.js` | sert le site |

Les données viennent d'une interface publique d'ESPN, non documentée et sans garantie : elle peut changer.

## Historique

`public/history.json` reçoit les vainqueurs probables de chaque soirée dans les 12 heures avant le premier match. Une soirée déjà enregistrée n’est jamais réécrite ; l’historique Git en garde la preuve datée.

## Cotes

Les cotes de référence (matchs et joueurs) sont celles de DraftKings, publiées par ESPN. Les cotes Betclic des vainqueurs viennent de [The Odds API](https://the-odds-api.com) si le secret GitHub `ODDS_API_KEY` existe (Settings, Secrets and variables, Actions). L’offre gratuite donne 500 appels par mois ; le site en fait un toutes les quatre heures, plus un dans l’heure qui précède chaque coup d’envoi. Sans clé, tout le reste fonctionne.

## Mise à jour automatique

`.github/workflows/site.yml` actualise les données deux fois par heure et déploie `public/` sur GitHub Pages. GitHub peut tarder : à l’ouverture puis toutes les deux minutes, le navigateur relit donc lui-même scores, blessures et cotes du marché chez ESPN (`public/live.js`). Pendant les matchs, il relit les scores toutes les 20 secondes, et le fil des paniers du match ouvert toutes les 10 secondes. À activer une fois : Settings, Pages, Source : « GitHub Actions ».
