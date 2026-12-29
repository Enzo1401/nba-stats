// Lecture des données ESPN, commune à la mise à jour programmée (update.js) et au navigateur (app.js).
import { TEAMS } from './stats.js';

const API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
export async function get(path) {
  const r = await fetch(path.startsWith('/') ? API + path : path, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} sur ${path}`);
  return r.json();
}
export const ymd = d => d.toISOString().slice(0, 10).replaceAll('-', '');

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

// Match relu, complété par ce qu'on savait déjà. Une fois lancé, il garde ses cotes d'avant-match.
export const merge = (g, o) => ({ ...g, odds: g.odds ?? o?.odds, oddsDone: o?.oddsDone, box: o?.box, ...(g.state === 'pre' && o && { props: o.props, propsAt: o.propsAt, betclic: o.betclic }) });

// Scores, cotes, feuilles de match et blessures du moment par-dessus les données du site. Lève une erreur si ESPN ne répond pas.
export async function refresh(db, read = get, now = Date.now()) {
  const [injuries, ...boards] = await Promise.all([read('/injuries').then(parseInjuries), ...[-1, 0, 1].map(d => read(`/scoreboard?limit=500&dates=${ymd(new Date(now + d * 864e5))}`))]);
  const games = new Map(db.games.map(g => [g.id, g])), players = { ...db.players };
  for (const e of boards.flatMap(b => b.events ?? [])) {
    const g = parseEvent(e);
    if (g) games.set(g.id, merge(g, games.get(g.id))); else games.delete(e.id);
  }
  await Promise.all([...games.values()].filter(g => g.done && !g.box).slice(-20).map(async g => {
    try { const b = parseBox(await read(`/summary?event=${g.id}`)); if (b.rows.length) { g.box = b.rows; Object.assign(players, b.players); } } catch { /* nouvel essai au prochain passage */ }
  }));
  return { ...db, injuries, players, games: [...games.values()].sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id)), updated: new Date(now).toISOString() };
}

// Match en cours ou terminé : score, quarts-temps, paniers dans l'ordre et feuille de match.
export function parseMatch(s) {
  const c = s.header?.competitions?.[0], side = k => c?.competitors?.find(x => x.homeAway === k), h = side('home'), a = side('away'), st = c?.status?.type;
  if (!h || !a || !st) throw new Error('match illisible');
  const abbr = { [h.team.id]: h.team.abbreviation, [a.team.id]: a.team.abbreviation }, quarters = x => (x.linescores ?? []).map(q => Number(q.displayValue ?? q.value) || 0);
  const plays = (s.plays ?? []).filter(p => p.scoringPlay && p.scoreValue > 0).map(p => {
    const [who, second] = (p.participants ?? []).map(x => x.athlete?.id), type = p.type?.text ?? '';
    return { id: p.id, team: abbr[p.team?.id], who, by: /assists\)/.test(p.text) ? second : undefined, pts: p.scoreValue, kind: p.scoreValue === 1 ? 'ft' : p.scoreValue === 3 ? 'three' : /dunk/i.test(type) ? 'dunk' : /layup|finger roll/i.test(type) ? 'layup' : 'two', hs: p.homeScore, as: p.awayScore, q: p.period?.number ?? 0, clock: p.clock?.displayValue ?? '' };
  });
  const last = plays.at(-1) ?? { hs: 0, as: 0 }, { rows, players } = parseBox(s);
  return { state: st.state, done: !!st.completed, detail: st.shortDetail ?? '', hs: Number(h.score ?? last.hs) || 0, as: Number(a.score ?? last.as) || 0, qh: quarters(h), qa: quarters(a), plays, box: rows, players };
}
