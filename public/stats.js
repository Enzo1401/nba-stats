// Tous les calculs, sans DOM : utilisés par le site, le script de mise à jour et les tests.
const T = (city, name, conf, color) => ({ city, name, conf, color });
export const TEAMS = {
  ATL: T('Atlanta', 'Hawks', 'Est', '#c8102e'), BOS: T('Boston', 'Celtics', 'Est', '#007a33'), BKN: T('Brooklyn', 'Nets', 'Est', '#444444'),
  CHA: T('Charlotte', 'Hornets', 'Est', '#00788c'), CHI: T('Chicago', 'Bulls', 'Est', '#ce1141'), CLE: T('Cleveland', 'Cavaliers', 'Est', '#860038'),
  DET: T('Detroit', 'Pistons', 'Est', '#1d42ba'), IND: T('Indiana', 'Pacers', 'Est', '#002d62'), MIA: T('Miami', 'Heat', 'Est', '#98002e'),
  MIL: T('Milwaukee', 'Bucks', 'Est', '#00471b'), NY: T('New York', 'Knicks', 'Est', '#006bb6'), ORL: T('Orlando', 'Magic', 'Est', '#0077c0'),
  PHI: T('Philadelphia', '76ers', 'Est', '#006bb6'), TOR: T('Toronto', 'Raptors', 'Est', '#ba0c2f'), WSH: T('Washington', 'Wizards', 'Est', '#002b5c'),
  DAL: T('Dallas', 'Mavericks', 'Ouest', '#00538c'), DEN: T('Denver', 'Nuggets', 'Ouest', '#0e2240'), GS: T('Golden State', 'Warriors', 'Ouest', '#1d428a'),
  HOU: T('Houston', 'Rockets', 'Ouest', '#ce1141'), LAC: T('LA', 'Clippers', 'Ouest', '#12173f'), LAL: T('Los Angeles', 'Lakers', 'Ouest', '#552583'),
  MEM: T('Memphis', 'Grizzlies', 'Ouest', '#4a6491'), MIN: T('Minnesota', 'Timberwolves', 'Ouest', '#0c2340'), NO: T('New Orleans', 'Pelicans', 'Ouest', '#0c2340'),
  OKC: T('Oklahoma City', 'Thunder', 'Ouest', '#007ac1'), PHX: T('Phoenix', 'Suns', 'Ouest', '#1d1160'), POR: T('Portland', 'Trail Blazers', 'Ouest', '#c8102e'),
  SAC: T('Sacramento', 'Kings', 'Ouest', '#5a2d81'), SA: T('San Antonio', 'Spurs', 'Ouest', '#555555'), UTAH: T('Utah', 'Jazz', 'Ouest', '#002b5c'),
};

const KEYS = ['min', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'to', 'pf', 'pm'];
export const line = r => {
  const s = { id: r[0], team: r[1], start: r[2] };
  KEYS.forEach((k, i) => { s[k] = r[i + 3]; });
  return derive(s);
};
function derive(s) {
  s.pts = 2 * s.fgm + s.tpm + s.ftm;
  s.reb = s.oreb + s.dreb;
  s.pra = s.pts + s.reb + s.ast;
  s.dd = [s.pts, s.reb, s.ast, s.stl, s.blk].filter(x => x >= 10).length > 1 ? 1 : 0;
  // Game Score de John Hollinger : la production d'un match résumée en un nombre.
  s.gs = s.pts + .4 * s.fgm - .7 * s.fga - .4 * (s.fta - s.ftm) + .7 * s.oreb + .3 * s.dreb + s.stl + .7 * s.ast + .7 * s.blk - .4 * s.pf - s.to;
  return s;
}
const SUM = [...KEYS, 'pts', 'reb', 'gs', 'pra', 'dd'];
const div = (a, b) => (b ? a / b : null);

export function total(lines) {
  const t = Object.fromEntries(SUM.map(k => [k, 0]));
  for (const l of lines) for (const k of SUM) t[k] += l[k];
  return t;
}
export function average(lines) {
  const t = total(lines), n = lines.length;
  const o = { gp: n, tot: t };
  for (const k of SUM) o[k] = div(t[k], n);
  o.fgp = div(100 * t.fgm, t.fga); o.tpp = div(100 * t.tpm, t.tpa); o.ftp = div(100 * t.ftm, t.fta);
  o.efg = div(100 * (t.fgm + .5 * t.tpm), t.fga); o.ts = div(100 * t.pts, 2 * (t.fga + .44 * t.fta));
  return o;
}
const mean = (a, f) => (a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : 0);
const poss = t => t.fga - t.oreb + t.to + .44 * t.fta;

// Face aux lignes du bookmaker : [réussis, matchs], égalités exclues.
export function lines(games) {
  const ats = [0, 0], over = [0, 0];
  for (const x of games) {
    const o = x.g?.odds;
    if (o?.spread != null) { const d = x.diff + (x.home ? o.spread : -o.spread); if (d) { ats[1]++; ats[0] += d > 0; } }
    if (o?.total) { const d = x.f + x.c - o.total; if (d) { over[1]++; over[0] += d > 0; } }
  }
  return { ats, over };
}
// Résumé d'une équipe sur une liste de matchs (saison entière ou n derniers).
export function teamSpan(games) {
  const bx = games.filter(x => x.box), w = games.filter(x => x.win).length;
  const ps = bx.reduce((s, x) => s + (poss(x.box) + poss(x.obox)) / 2, 0);
  return {
    ...average(bx.map(x => x.box)), ...lines(games), opp: average(bx.map(x => x.obox)), w, l: games.length - w, pct: div(w, games.length),
    pf: games.length ? mean(games, x => x.f) : null, pa: games.length ? mean(games, x => x.c) : null, diff: games.length ? mean(games, x => x.diff) : null,
    pace: div(ps, bx.length), ortg: div(100 * bx.reduce((s, x) => s + x.f, 0), ps), drtg: div(100 * bx.reduce((s, x) => s + x.c, 0), ps),
  };
}

export function build(db) {
  const teams = Object.fromEntries(Object.entries(TEAMS).map(([id, t]) => [id, { id, ...t, games: [] }]));
  const players = {};
  for (const g of db.games) {
    if (!g.counts || !g.done) continue;
    const lines = (g.box ?? []).map(line);
    const sum = { [g.h]: total(lines.filter(l => l.team === g.h)), [g.a]: total(lines.filter(l => l.team === g.a)) };
    for (const [me, opp, f, c, home] of [[g.h, g.a, g.hs, g.as, true], [g.a, g.h, g.as, g.hs, false]]) {
      teams[me].games.push({ g, opp, home, f, c, win: f > c, diff: f - c, box: lines.length ? sum[me] : null, obox: sum[opp] });
    }
    for (const l of lines) {
      const p = players[l.id] ??= { id: l.id, name: '?', pos: '', ...db.players[l.id], log: [] };
      const home = l.team === g.h;
      p.team = l.team;
      p.log.push({ ...l, g, opp: home ? g.a : g.h, home, win: (g.hs > g.as) === home });
    }
  }

  const list = Object.values(teams);
  for (const t of list) {
    t.w = t.games.filter(x => x.win).length; t.l = t.games.length - t.w;
    t.pct = div(t.w, t.games.length) ?? 0;
    t.pf = mean(t.games, x => x.f); t.pa = mean(t.games, x => x.c); t.diff = t.pf - t.pa;
    const rec = f => { const x = t.games.filter(f); const w = x.filter(y => y.win).length; return `${w}-${x.length - w}`; };
    t.home = rec(x => x.home); t.away = rec(x => !x.home);
    t.last = t.games.slice(-10);
    t.l10w = t.last.filter(x => x.win).length; t.l10 = `${t.l10w}-${t.last.length - t.l10w}`;
    t.streak = 0;
    for (let i = t.games.length - 1; i >= 0 && t.games[i].win === t.games.at(-1).win; i--) t.streak += t.games[i].win ? 1 : -1;
    const bx = t.games.filter(x => x.box);
    t.avg = average(bx.map(x => x.box));
    const s = teamSpan(t.games);
    t.pace = s.pace; t.ortg = s.ortg; t.drtg = s.drtg;
    t.opp = s.opp; t.ats = s.ats; t.over = s.over; t.sum = t.pf + t.pa;
    t.net = s.pace ? s.ortg - s.drtg : null;
  }
  for (const t of list) {
    // Forme : écart moyen des 10 derniers matchs, corrigé du niveau des adversaires.
    t.l10diff = mean(t.last, x => x.diff);
    t.sos = mean(t.last, x => teams[x.opp].diff);
    t.form = t.l10diff + t.sos;
    t.trend = t.l10diff - t.diff;
  }
  for (const conf of ['Est', 'Ouest']) {
    const c = list.filter(t => t.conf === conf).sort((a, b) => b.pct - a.pct || b.diff - a.diff);
    c.forEach((t, i) => { t.rank = i + 1; t.gb = ((c[0].w - t.w) + (t.l - c[0].l)) / 2; });
  }

  const pl = Object.values(players);
  for (const p of pl) {
    p.avg = average(p.log); p.l1 = average(p.log.slice(-1)); p.l5 = average(p.log.slice(-5)); p.l10 = average(p.log.slice(-10));
    p.form = p.l5.gs - p.avg.gs;
    const tg = teams[p.team].games;
    p.missed = 0;
    for (let i = tg.length - 1; i >= 0 && tg[i].g !== p.log.at(-1).g && tg[i].g.box; i--) p.missed++;
    p.teamGames = tg.length;
    p.qualified = p.avg.gp >= .7 * tg.length;
    p.regular = p.avg.gp >= Math.min(10, .5 * tg.length) && p.avg.min >= 20;
  }
  return { teams, list, players, pl };
}

// Seuils officiels de la NBA ramenés au nombre de matchs joués (300 tirs, 82 à trois points, 125 lancers sur 82 matchs).
const PCT_MIN = { fgp: ['fgm', 300 / 82], tpp: ['tpm', 1], ftp: ['ftm', 125 / 82], efg: ['fgm', 300 / 82], ts: ['fgm', 300 / 82] };
export function leaders(pl, key, n = 5) {
  const m = PCT_MIN[key];
  return pl.filter(p => (m ? p.avg.tot[m[0]] >= m[1] * p.teamGames : p.qualified) && p.avg[key] != null)
    .sort((a, b) => b.avg[key] - a.avg[key]).slice(0, n);
}
export const playerForm = p => (p.form >= 4 ? 'En feu' : p.form >= 1.5 ? 'En hausse' : p.form <= -4 ? 'En panne' : p.form <= -1.5 ? 'En baisse' : 'Stable');

/* Régularité : combien de fois un joueur atteint un seuil, plutôt que sa moyenne. */
export const valueOf = (l, k) => l[k];
export function hits(log, k, min) {
  const n = log.length, hit = log.filter(l => valueOf(l, k) >= min).length;
  return { n, hit, rate: div(hit, n) };
}
// Plus grande valeur atteinte dans au moins 80 % des matchs ; rien sous 5 matchs.
export function floor80(log, k) {
  if (log.length < 5) return null;
  return log.map(l => valueOf(l, k)).sort((a, b) => b - a)[Math.ceil(.8 * log.length) - 1];
}
