// Récupère calendrier, scores et feuilles de match chez ESPN dans public/data/season.json.
// Incrémental : seule la feuille d'un match terminé et encore inconnu est téléchargée.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { TEAMS } from './public/stats.js';
import { get as read, ymd, parseEvent, parseOdds, parseBox, parseInjuries, merge } from './public/live.js';
import { backtest, publish, marketHome } from './public/model.js';

const PROPS = id => `https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/${id}/competitions/${id}/odds/100/propBets?limit=1000&page=`;
const HISTORY = new URL('./public/history.json', import.meta.url);
const FILE = new URL('./public/data/season.json', import.meta.url);

async function get(path) {
  for (let i = 0; ; i++) {
    try { return await read(path); } catch (e) {
      if (i === 2 || e.message.startsWith('HTTP 404')) throw e;
      await new Promise(ok => setTimeout(ok, 1000 * 2 ** i));
    }
  }
}

export const currentSeason = (d = new Date()) => d.getUTCFullYear() + (d.getUTCMonth() >= 9 ? 1 : 0);

const MARKETS = { 'Points': 'pts', 'Rebounds': 'reb', 'Assists': 'ast', '3-Point Field Goals': 'tpm', 'Points + Assists + Rebounds': 'pra', 'Points, Rebounds, and Assists': 'pra' };
// Paliers cotés par joueur : [joueur, statistique, palier, cote]. DraftKings range parfois un autre marché
// sous le même nom : une échelle incohérente, ou contraire à la ligne principale, est écartée en entier.
export function parseProps(items) {
  const main = new Map(), ladders = new Map();
  for (const i of items) {
    const [, total, mark] = i.type?.name?.match(/^(?:Total (.+)|(.+) Milestones)$/) ?? [], k = MARKETS[total ?? mark];
    const id = i.athlete?.$ref?.match(/athletes\/(\d+)/)?.[1], t = i.current?.target?.value, o = Number(i.odds?.decimal?.value);
    if (!k || !id || !Number.isFinite(t) || !(o > 1)) continue;
    const key = `${id} ${k}`;
    if (total) { if (!main.has(key)) main.set(key, [t + .5, o]); } // la première des deux issues est « plus de »
    else ladders.set(key, (ladders.get(key) ?? new Map()).set(t, o));
  }
  const res = [];
  for (const [key, l] of ladders) {
    const steps = [...l].sort((a, b) => a[0] - b[0]), m = main.get(key), [id, k] = key.split(' ');
    if (!m || steps.some(([, o], i) => i && o <= steps[i - 1][1]) || steps.some(([t, o]) => (t <= m[0] && o > m[1] * 1.1) || (t >= m[0] && o < m[1] * .9))) continue;
    for (const [t, o] of steps) if (o <= 5) res.push([id, k, t, o]);
  }
  return res;
}
// Cotes Betclic du vainqueur : [{ home_team, away_team, commence_time, bookmakers }] → { id du match: { h, a } }.
export function parseBetclic(events, games) {
  const res = {}, id = name => Object.keys(TEAMS).find(t => name?.endsWith(TEAMS[t].name));
  for (const e of events) {
    const h = id(e.home_team), a = id(e.away_team);
    const g = games.find(x => x.h === h && x.a === a && Math.abs(Date.parse(x.date) - Date.parse(e.commence_time)) < 432e5);
    const list = e.bookmakers?.find(b => b.key === 'betclic_fr')?.markets?.find(k => k.key === 'h2h')?.outcomes ?? [];
    const o = t => list.find(x => id(x.name) === t)?.price;
    if (g && o(h) > 1 && o(a) > 1) res[g.id] = { h: o(h), a: o(a) };
  }
  return res;
}
export async function update({ full = true, log = console.log } = {}) {
  const season = currentSeason();
  let db = await readFile(FILE, 'utf8').then(JSON.parse).catch(() => null);
  if (db?.season !== season) { db = { season, players: {}, games: [] }; full = true; }

  // ESPN accepte un mois (AAAAMM) ou un jour (AAAAMMJJ), pas une plage de dates.
  const dates = full
    ? Array.from({ length: 9 }, (_, m) => ymd(new Date(Date.UTC(season - 1, 9 + m, 1))).slice(0, 6))
    : [-1, 0, 1].map(d => ymd(new Date(Date.now() + d * 864e5)));

  const old = new Map(db.games.map(g => [g.id, g]));
  const games = full ? new Map() : new Map(old);
  for (const d of dates) {
    const { events = [] } = await get(`/scoreboard?limit=500&dates=${d}`);
    for (const e of events) {
      const g = parseEvent(e);
      const o = old.get(e.id);
      if (g) games.set(g.id, merge(g, o));
      else games.delete(e.id);
    }
  }

  const todo = [...games.values()].filter(g => g.done && (!g.box || !g.oddsDone));
  let failed = 0, n = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let g; (g = todo.pop());) {
      try {
        const s = await get(`/summary?event=${g.id}`);
        const { rows, players } = parseBox(s);
        if (!rows.length) throw new Error('feuille de match vide');
        g.box = rows;
        g.odds = parseOdds(s.pickcenter) ?? g.odds ?? null;
        g.oddsDone = 1;
        Object.assign(db.players, players);
        if (++n % 100 === 0) log(`${n} feuilles de match…`);
      } catch (e) { failed++; log(`Match ${g.id} ignoré, nouvel essai à la prochaine mise à jour : ${e.message}`); }
    }
  }));

  // Cotes joueurs des matchs des prochaines 36 heures, relues au plus toutes les 20 minutes.
  await Promise.all([...games.values()].filter(g => g.counts && g.state === 'pre' && Date.parse(g.date) - Date.now() < 36 * 36e5 && !(Date.now() - g.propsAt < 12e5)).map(async g => {
    try {
      const items = [];
      for (let p = 1, last = 1; p <= last; p++) { const r = await get(PROPS(g.id) + p); last = r.pageCount ?? 1; items.push(...(r.items ?? [])); }
      g.props = parseProps(items); g.propsAt = Date.now();
    } catch (e) { if (!e.message.startsWith('HTTP 404')) log(`Cotes joueurs du match ${g.id} non actualisées : ${e.message}`); }
  }));

  // Cotes Betclic, si une clé est fournie. L'offre gratuite donne 500 appels par mois :
  // un toutes les 4 heures, plus un dans l'heure qui précède chaque coup d'envoi.
  // L'erreur ne reprend jamais l'adresse, qui contient la clé.
  const soon = [...games.values()].filter(g => g.counts && g.state === 'pre' && Date.parse(g.date) - Date.now() < 36 * 36e5);
  if (process.env.ODDS_API_KEY && soon.length && !(Date.now() - db.betclicAt < (soon.some(g => Date.parse(g.date) - Date.now() < 36e5) ? 24e5 : 144e5))) {
    try {
      const r = await fetch(`https://api.the-odds-api.com/v4/sports/basketball_nba/odds?bookmakers=betclic_fr&markets=h2h&oddsFormat=decimal&apiKey=${encodeURIComponent(process.env.ODDS_API_KEY)}`, { signal: AbortSignal.timeout(20000) }).catch(() => { throw new Error('service injoignable'); });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const odds = parseBetclic(await r.json(), soon);
      // `home` : avis du marché au même instant, pour comparer des cotes prises ensemble.
      for (const g of soon) g.betclic = odds[g.id] && { ...odds[g.id], home: marketHome(g.odds) };
      db.betclicAt = Date.now();
      log(`Cotes Betclic : ${Object.keys(odds).length} match(s), ${r.headers.get('x-requests-remaining') ?? '?'} appels restants ce mois-ci.`);
    } catch (e) { log(`Cotes Betclic non actualisées : ${e.message}`); }
  }

  // Sans réponse, on garde la liste précédente : elle ne doit pas bloquer les scores.
  db.injuries = await get('/injuries').then(parseInjuries).catch(e => { log(`Blessures non actualisées : ${e.message}`); return db.injuries ?? {}; });

  db.games = [...games.values()].sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id));
  // Bilan du modèle sur la saison, calculé ici une fois pour toutes les visites.
  if (full || n || !db.track?.ticket) db.track = backtest(db);
  db.updated = new Date().toISOString();
  await mkdir(new URL('.', FILE), { recursive: true });
  // Un match par ligne ; écriture atomique pour qu'un visiteur ne lise jamais un fichier tronqué.
  const json = `{"season":${season},"updated":"${db.updated}","betclicAt":${db.betclicAt ?? null},"track":${JSON.stringify(db.track)},"injuries":${JSON.stringify(db.injuries)},"players":${JSON.stringify(db.players)},"games":[\n${db.games.map(g => JSON.stringify(g)).join(',\n')}\n]}`;
  const tmp = new URL('./season.tmp', FILE);
  await writeFile(tmp, json);
  await rename(tmp, FILE);
  // Un historique illisible doit arrêter la mise à jour, jamais être remplacé par un fichier vide.
  const history = JSON.parse(await readFile(HISTORY, 'utf8'));
  const entry = publish(history, db);
  if (entry) {
    await writeFile(HISTORY, `[\n${[...history, entry].map(e => JSON.stringify(e)).join(',\n')}\n]\n`);
    log(`Vainqueurs du ${entry.night} enregistrés.`);
  }
  log(`${db.games.length} matchs, ${n} nouvelles feuilles, ${failed} échec(s).`);
  return { games: db.games.length, added: n, failed };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await update();
