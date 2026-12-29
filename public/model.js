// Projections et probabilités, calculées seulement avec les matchs joués AVANT celui à prévoir.
import { TEAMS, line, valueOf } from './stats.js';

export const STATS = ['pts', 'reb', 'ast', 'tpm', 'pra'];
// Réglages contrôlés par backtest() ; voir test/model.test.js.
const C = { half: 12, prior: 4, defPrior: 12, defPow: .6, teamPrior: 6, home: 1.6, b2b: 1.5, marginSd: 14, totalSd: 18.5 };

function erf(x) {
  const t = 1 / (1 + .3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-(x ** 2));
  return x < 0 ? -y : y;
}
export const cdf = z => (1 + erf(z / Math.SQRT2)) / 2;
const grp = pos => (/C/.test(pos) ? 'C' : /F/.test(pos) ? 'F' : 'G');

// Mémoire du modèle : on y ajoute les matchs un par un, dans l'ordre.
export function newState(playersInfo) {
  const teams = {};
  for (const id of Object.keys(TEAMS)) teams[id] = { n: 0, off: 0, def: 0, last: null, allow: {} };
  return { info: playersInfo, teams, players: {}, lg: { n: 0, pts: 0, grp: {} } };
}
export function learn(S, g) {
  const ls = (g.box ?? []).map(line), T = S.teams, avg = S.lg.n ? S.lg.pts / S.lg.n : 114;
  // Notes d'attaque et de défense corrigées de l'adversaire (mise à jour progressive).
  const h = T[g.h], a = T[g.a], oh = { ...h }, oa = { ...a };
  const upd = (t, o, f, c) => {
    const w = 1 / Math.min(18, t.n + C.teamPrior);
    t.off += w * (f - avg - o.def - t.off); t.def += w * (c - avg - o.off - t.def);
    t.n++; t.last = g.date;
  };
  upd(h, oa, g.hs - C.home / 2, g.as + C.home / 2); upd(a, oh, g.as + C.home / 2, g.hs - C.home / 2);
  S.lg.n += 2; S.lg.pts += g.hs + g.as;
  // Ce que chaque équipe concède à chaque poste.
  for (const [me, opp] of [[g.h, g.a], [g.a, g.h]]) {
    for (const p of ['G', 'F', 'C']) {
      const x = ls.filter(l => l.team === opp && grp(S.info[l.id]?.pos ?? '') === p);
      const al = T[me].allow[p] ??= { n: 0 }, lg = S.lg.grp[p] ??= { n: 0 };
      al.n++; lg.n++;
      for (const k of STATS) { const v = x.reduce((s, l) => s + valueOf(l, k), 0); al[k] = (al[k] ?? 0) + v; lg[k] = (lg[k] ?? 0) + v; }
    }
  }
  for (const l of ls) (S.players[l.id] ??= []).push({ ...l, date: g.date });
}

// Facteur > 1 : l'adversaire concède plus que la moyenne à ce poste.
export function defFactor(S, opp, pos, k) {
  const p = grp(pos), al = S.teams[opp].allow[p], lg = S.lg.grp[p];
  if (!al?.n || !lg?.[k]) return 1;
  const mean = lg[k] / lg.n;
  return (al[k] + C.defPrior * mean) / (al.n + C.defPrior) / mean;
}
// Moyenne et dispersion attendues ; les matchs récents pèsent plus lourd.
export function project(S, id, opp, k) {
  const log = S.players[id];
  if (!log || log.length < 5) return null;
  let w = 0, m = 0, min = 0, wq = 0;
  log.forEach((l, i) => { const x = .5 ** ((log.length - 1 - i) / C.half); w += x; m += x * valueOf(l, k); min += x * l.min; wq += x * x; });
  m /= w; min /= w;
  let v = 0;
  log.forEach((l, i) => { v += .5 ** ((log.length - 1 - i) / C.half) * (valueOf(l, k) - m) ** 2; });
  const eff = w * w / wq, prior = { pts: 2.1, reb: 1.15, ast: 1.05, tpm: 1.0, pra: 2.2 }[k] * Math.max(m, .5);
  // Variance du joueur, rapprochée d'une valeur typique quand il a peu joué, plus l'incertitude sur sa moyenne.
  const va = (v / w * eff + prior * C.prior) / (eff + C.prior) * (1 + 1 / eff);
  const f = opp ? defFactor(S, opp, S.info[id]?.pos ?? '', k) ** C.defPow : 1;
  return { mean: m * f, sd: Math.sqrt(va), min, f, n: log.length };
}
// P(X >= t) par loi binomiale négative, ou de Poisson si peu dispersé : comptages positifs et asymétriques.
export function atLeast({ mean: m, sd }, t) {
  if (t <= 0) return 1;
  if (m <= 0) return 0;
  const v = Math.max(sd * sd, m * 1.02), r = m * m / (v - m), p = r / (r + m);
  let q = Math.exp(r * Math.log(p)), s = q;
  for (let i = 1; i < t; i++) { q *= (i - 1 + r) / i * (1 - p); s += q; }
  return Math.max(0, Math.min(1, 1 - s));
}
const rest = (S, id, date) => (S.teams[id].last ? (Date.parse(date) - Date.parse(S.teams[id].last)) / 864e5 : 9);
export function predictGame(S, g) {
  const h = S.teams[g.h], a = S.teams[g.a], avg = S.lg.n ? S.lg.pts / S.lg.n : 114;
  const tired = id => rest(S, id, g.date) < 1.4;
  const bh = tired(g.h), ba = tired(g.a);
  const ph = avg + h.off + a.def + C.home / 2 - (bh ? C.b2b : 0), pa = avg + a.off + h.def - C.home / 2 - (ba ? C.b2b : 0);
  return { home: ph, away: pa, margin: ph - pa, total: ph + pa, pHome: cdf((ph - pa) / C.marginSd), bh, ba, over: t => cdf((ph + pa - t) / C.totalSd) };
}
export function trained(db) {
  const S = newState(db.players);
  for (const g of db.games) if (g.counts && g.done && g.box) learn(S, g);
  return S;
}
// Probabilité du marché pour l'équipe à domicile, marge du bookmaker retirée.
export const marketHome = o => (o?.h && o?.a ? 1 / o.h / (1 / o.h + 1 / o.a) : null);

// Sous ces seuils, un pari n'a presque pas d'intérêt.
const FLOOR = { pts: 10, reb: 4, ast: 3, tpm: 2, pra: 15 };
const share = (log, k, t) => log.filter(l => valueOf(l, k) >= t).length / log.length;
// Un pari au plus par joueur et par match : le seuil le plus haut que le modèle, les 10 derniers
// matchs et la saison jugent tous atteignable avec la probabilité visée.
export function picks(S, g, ids, target, stats = STATS) {
  const res = [];
  for (const { id, team } of ids) {
    const log = S.players[id];
    if (!log || log.length < 10) continue;
    let best = null;
    for (const k of stats) {
      const q = project(S, id, team === g.h ? g.a : g.h, k);
      if (q.min < 20) break;
      for (let t = Math.ceil(q.mean * 1.3); t >= FLOOR[k]; t--) {
        const p = atLeast(q, t);
        if (p < target) continue;
        const r10 = share(log.slice(-10), k, t), rs = share(log, k, t);
        if (r10 < target - .05 || rs < target - .05) continue;
        const score = (p + r10 + rs) / 3;
        if (!best || score > best.score) best = { id, team, g, k, t, p, r10, rs, score, mean: q.mean, f: q.f };
        break;
      }
    }
    if (best) res.push(best);
  }
  return res.sort((a, b) => b.score - a.score);
}

export const evening = d => new Date(Date.parse(d) - 10 * 36e5).toISOString().slice(0, 10); // soirée américaine
export const LEVELS = [['Prudent', .8], ['Équilibré', .65], ['Audacieux', .5]];
// Rejoue la saison soir par soir, sans jamais utiliser un résultat futur.
export function backtest(db, warm = 100, top = 10) {
  const S = newState(db.players), nights = new Map();
  for (const g of db.games) if (g.counts && g.done && g.box) nights.set(evening(g.date), [...(nights.get(evening(g.date)) ?? []), g]);
  const res = { levels: Object.fromEntries(LEVELS.map(([, t]) => [t, { n: 0, hit: 0, p: 0 }])), games: 0, model: 0, market: 0, tickets: [] };
  let seen = 0;
  for (const [night, gs] of nights) {
    if (seen >= warm) {
      for (const [, target] of LEVELS) {
        const all = gs.flatMap(g => picks(S, g, g.box.map(r => ({ id: r[0], team: r[1] })), target)).sort((a, b) => b.score - a.score).slice(0, top);
        const L = res.levels[target];
        for (const x of all) { x.value = valueOf(line(x.g.box.find(r => r[0] === x.id)), x.k); x.ok = x.value >= x.t; L.n++; L.hit += x.ok; L.p += x.p; }
        if (target === LEVELS[0][1]) res.tickets.push({ night, legs: ticketOf(all).map(slim) });
      }
      for (const g of gs) {
        const m = marketHome(g.odds);
        if (m == null) continue;
        const w = g.hs > g.as;
        res.games++; res.model += (predictGame(S, g).pHome > .5) === w; res.market += (m > .5) === w;
      }
    }
    for (const g of gs) { learn(S, g); seen++; }
  }
  return res;
}

// Ticket du soir : les choix prudents les mieux notés, un seul par match pour qu'ils soient indépendants.
export function ticketOf(list, n = 3) {
  const used = new Set();
  return list.filter(x => !used.has(x.g.id) && used.add(x.g.id)).slice(0, n);
}
const slim = ({ id, team, g, k, t, p }) => ({ id, team, g: g.id, k, t, p: Math.round(1000 * p) / 1000 });

// Joueurs disponibles : ni blessure signalée, ni absence de 3 matchs ou plus.
export const available = (db, L, g) => L.pl.filter(p => (p.team === g.h || p.team === g.a) && !db.injuries?.[p.id] && p.missed < 3).map(p => ({ id: p.id, team: p.team }));

// Fige les paris de la prochaine soirée, une seule fois, dans les 12 heures avant le premier match.
export function publish(history, db, L, now = Date.now()) {
  const next = db.games.find(g => g.counts && g.state === 'pre' && Date.parse(g.date) > now);
  if (!next) return null;
  const night = evening(next.date), gs = db.games.filter(g => g.counts && evening(g.date) === night);
  const first = Math.min(...gs.map(g => Date.parse(g.date)));
  if (history.some(e => e.night === night) || gs.some(g => g.state !== 'pre') || first <= now || first - now > 12 * 36e5) return null;
  const S = trained(db), levels = {};
  let ticket = [];
  for (const [, t] of LEVELS) {
    const all = gs.flatMap(g => picks(S, g, available(db, L, g), t)).sort((a, b) => b.score - a.score);
    if (t === LEVELS[0][1]) ticket = ticketOf(all).map(slim);
    levels[t] = all.slice(0, 10).map(slim);
  }
  return { night, at: new Date(now).toISOString(), ticket, levels };
}

// État d'un pari : 'ok', 'ko', 'wait' ou 'void' (joueur absent ou match annulé : le bookmaker rembourse).
export function settle(leg, games, now = Date.now(), night) {
  const g = games.get(leg.g);
  if (!g) return { st: now - Date.parse(night) > 3 * 864e5 ? 'void' : 'wait' };
  if (!g.done || !g.box) return { st: 'wait' };
  const r = g.box.find(x => x[0] === leg.id);
  if (!r) return { st: 'void' };
  const value = valueOf(line(r), leg.k);
  return { st: value >= leg.t ? 'ok' : 'ko', value };
}
export function settleTicket(legs) {
  const st = legs.map(l => l.st);
  return st.includes('ko') ? 'ko' : st.includes('wait') ? 'wait' : st.includes('ok') ? 'ok' : 'void';
}
