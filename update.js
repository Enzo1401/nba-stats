// Récupère calendrier, scores et feuilles de match chez ESPN dans public/data/season.json.
// Incrémental : seule la feuille d'un match terminé et encore inconnu est téléchargée.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { TEAMS, build } from './public/stats.js';
import { backtest, publish } from './public/model.js';

const API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const HISTORY = new URL('./public/history.json', import.meta.url);
const FILE = new URL('./public/data/season.json', import.meta.url);

async function get(path) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(API + path, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status} sur ${path}`);
      return await r.json();
    } catch (e) {
      if (i === 2) throw e;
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
      if (g) games.set(g.id, { ...g, odds: g.odds ?? o?.odds, oddsDone: o?.oddsDone, box: o?.box });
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

  // Sans réponse, on garde la liste précédente : elle ne doit pas bloquer les scores.
  db.injuries = await get('/injuries').then(parseInjuries).catch(e => { log(`Blessures non actualisées : ${e.message}`); return db.injuries ?? {}; });

  db.games = [...games.values()].sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id));
  // Bilan du modèle sur la saison, calculé ici une fois pour toutes les visites.
  if (full || n || !db.track) {
    db.track = backtest(db);
  }
  db.updated = new Date().toISOString();
  await mkdir(new URL('.', FILE), { recursive: true });
  // Un match par ligne ; écriture atomique pour qu'un visiteur ne lise jamais un fichier tronqué.
  const json = `{"season":${season},"updated":"${db.updated}","track":${JSON.stringify(db.track)},"injuries":${JSON.stringify(db.injuries)},"players":${JSON.stringify(db.players)},"games":[\n${db.games.map(g => JSON.stringify(g)).join(',\n')}\n]}`;
  const tmp = new URL('./season.tmp', FILE);
  await writeFile(tmp, json);
  await rename(tmp, FILE);
  // Un historique illisible doit arrêter la mise à jour, jamais être remplacé par un fichier vide.
  const history = JSON.parse(await readFile(HISTORY, 'utf8'));
  const entry = publish(history, db, build(db));
  if (entry) {
    await writeFile(HISTORY, `[\n${[...history, entry].map(e => JSON.stringify(e)).join(',\n')}\n]\n`);
    log(`Paris du ${entry.night} publiés.`);
  }
  log(`${db.games.length} matchs, ${n} nouvelles feuilles, ${failed} échec(s).`);
  return { games: db.games.length, added: n, failed };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await update();
