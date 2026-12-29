// Récupère calendrier, scores et feuilles de match chez ESPN dans public/data/season.json.
// Incrémental : seule la feuille d'un match terminé et encore inconnu est téléchargée.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { TEAMS } from './public/stats.js';
import { backtest, publish, marketHome } from './public/model.js';

const PROPS = id => `https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/${id}/competitions/${id}/odds/100/propBets?limit=1000&page=`;
const API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const HISTORY = new URL('./public/history.json', import.meta.url);
const FILE = new URL('./public/data/season.json', import.meta.url);

async function get(path) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(path.startsWith('/') ? API + path : path, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status} sur ${path}`);
      return await r.json();
    } catch (e) {
      if (i === 2 || e.message.startsWith('HTTP 404')) throw e;
      await new Promise(ok => setTimeout(ok, 1000 * 2 ** i));
    }
  }
}

export const currentSeason = (d = new Date()) => d.getUTCFullYear() + (d.getUTCMonth() >= 9 ? 1 : 0);
const ymd = d => d.toISOString().slice(0, 10).replaceAll('-', '');

// Cote américaine (« -230 », « +180 », « EVEN ») en cote décimale européenne.
export function decimal(us) {
  const n = /^even$/i.test(us) ? 100 : Number(us);
  return Number.isFinite(n) && Math.abs(n) >= 100 ? Math.round(100 * (n > 0 ? 1 + n / 100 : 1 + 100 / -n)) / 100 : null;
}
// { by, spread (handicap de l'équipe à domicile), total, h, a } ; null si le marché n'est pas ouvert.
export function parseOdds(list) {
  const o = list?.find(x => x?.moneyline || x?.overUnder);
  if (!o) return null;
  const ml = side => decimal(o.moneyline?.[side]?.close?.odds ?? o.moneyline?.[side]?.open?.odds);
  return { by: o.provider?.name ?? '', spread: Number.isFinite(o.spread) ? o.spread : null, total: Number.isFinite(o.overUnder) ? o.overUnder : null, h: ml('home'), a: ml('away') };
}

export function parseEvent(e) {
  const c = e.competitions[0];
  const h = c.competitors.find(x => x.homeAway === 'home');
  const a = c.competitors.find(x => x.homeAway === 'away');
  const type = e.season?.type;
  // Hors présaison, All-Star et affiches encore « à déterminer ».
  if (type === 1 || !TEAMS[h?.team.abbreviation] || !TEAMS[a?.team.abbreviation]) return null;
  const st = e.status.type;
  if (/POSTPONED|CANCELED/.test(st.name)) return null;
  const note = (c.notes ?? []).map(n => n.headline).filter(Boolean).join(' · ');
  return {
    id: e.id, date: e.date, state: st.state, done: !!st.completed, detail: st.shortDetail ?? '',
    h: h.team.abbreviation, a: a.team.abbreviation, hs: Number(h.score) || 0, as: Number(a.score) || 0, note,
    odds: st.state === 'pre' ? parseOdds(c.odds) : undefined,
    // La finale de la NBA Cup ne compte ni au classement ni dans les statistiques.
    counts: type === 2 && !/cup.*(championship|final$)/i.test(note.replace(/semi-?finals?|quarter-?finals?/gi, '')),
  };
}

// Ligne : [joueur, équipe, titulaire, min, fgm, fga, 3pm, 3pa, ftm, fta, oreb, dreb, ast, stl, blk, to, pf, +/-]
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
export function parseBox(summary) {
  const rows = [], players = {};
  for (const side of summary.boxscore?.players ?? []) {
    const st = side.statistics?.[0];
    const labels = st?.labels ?? st?.names;
    if (!labels) continue;
    for (const p of st.athletes ?? []) {
      if (p.didNotPlay || !p.stats?.length) continue;
      const v = k => p.stats[labels.indexOf(k)] ?? '0';
      const n = k => parseInt(v(k), 10) || 0;
      const pair = k => v(k).split('-').map(x => parseInt(x, 10) || 0);
      players[p.athlete.id] = { name: p.athlete.displayName, pos: p.athlete.position?.abbreviation ?? '' };
      rows.push([p.athlete.id, side.team.abbreviation, p.starter ? 1 : 0, n('MIN'), ...pair('FG'), ...pair('3PT'), ...pair('FT'),
        n('OREB'), n('DREB'), n('AST'), n('STL'), n('BLK'), n('TO'), n('PF'), n('+/-')]);
    }
  }
  return { rows, players };
}

// { idJoueur: { team, name, out, part, back } }
export function parseInjuries(feed) {
  const res = {};
  for (const i of (feed.injuries ?? []).flatMap(t => t.injuries ?? [])) {
    const id = i.athlete?.links?.map(l => l.href?.match(/\/id\/(\d+)/)?.[1]).find(Boolean);
    const team = i.athlete?.team?.abbreviation;
    if (id && TEAMS[team]) res[id] = { team, name: i.athlete.displayName, out: i.status !== 'Day-To-Day', part: i.details?.type ?? '', back: i.details?.returnDate ?? '' };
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
      // Une fois le match lancé, on garde les cotes d'avant-match.
      if (g) games.set(g.id, { ...g, odds: g.odds ?? o?.odds, oddsDone: o?.oddsDone, box: o?.box, ...(g.state === 'pre' && o && { props: o.props, propsAt: o.propsAt, betclic: o.betclic }) });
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

  // Cotes Betclic, si une clé est fournie. L'offre gratuite donne 500 appels par mois : un toutes les 2 heures au plus.
  // L'erreur ne reprend jamais l'adresse, qui contient la clé.
  const soon = [...games.values()].filter(g => g.counts && g.state === 'pre' && Date.parse(g.date) - Date.now() < 36 * 36e5);
  if (process.env.ODDS_API_KEY && soon.length && !(Date.now() - db.betclicAt < 7e6)) {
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
