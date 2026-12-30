// Projections et probabilités, calculées seulement avec les matchs joués AVANT celui à prévoir.
import { TEAMS, line, valueOf } from './stats.js';

export const STATS = ['pts', 'reb', 'ast', 'tpm', 'pra'];
// Réglages contrôlés par backtest() ; voir test/model.test.js.
const C = { half: 12, prior: 4, defPrior: 12, defPow: .6, teamPrior: 6, home: 1.6, b2b: 1.5, marginSd: 14, totalSd: 18.5 };

// Une moyenne récente élevée retombe en partie : on la rapproche de celle d'un joueur régulier de la ligue.
const LEAGUE = { pts: 14, reb: 5.3, ast: 3.3, tpm: 1.6, pra: 23 }, PULL = { pts: .08, reb: .06, ast: .06, tpm: .13, pra: .06 };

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
  m += PULL[k] * (LEAGUE[k] - m);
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

// La cote contient l'avis du bookmaker, gonflé de sa marge ; l'exposant est mesuré sur 300 lignes à deux issues.
export const implied = odds => (odds > 1 ? (1 / odds) ** 1.1 : null);
// Sur 22 490 paris de la saison rejoués avec de vraies cotes, le meilleur mélange est de 80 % de marché, 20 % de modèle.
export const blend = (p, market) => (market == null ? p : .2 * p + .8 * market);

export const evening = d => new Date(Date.parse(d) - 10 * 36e5).toISOString().slice(0, 10); // soirée américaine
// Qui voit juste le vainqueur, du modèle ou du marché ? Saison rejouée sans jamais utiliser un résultat futur.
export function backtest(db, warm = 100) {
  const S = newState(db.players), res = { games: 0, model: 0, market: 0, ticket: { n: 0, hit: 0, back: 0 }, every: { n: 0, hit: 0, back: 0 } }, nights = new Map();
  let seen = 0;
  for (const g of db.games) {
    if (!g.counts || !g.done || !g.box) continue;
    const x = winner(g), night = evening(g.date);
    if (x) nights.set(night, [...(nights.get(night) ?? []), { ...x, ok: (x.team === g.h) === (g.hs > g.as) }]);
    const m = marketHome(g.odds);
    if (seen++ >= warm && m != null) {
      const w = g.hs > g.as;
      res.games++; res.model += (predictGame(S, g).pHome > .5) === w; res.market += (m > .5) === w;
    }
    learn(S, g);
  }
  for (const wins of nights.values()) {
    const t = teamTicket(wins);
    if (t.length < 2) continue;
    // `every` : joué tous les soirs ; `ticket` : seulement les soirs où il a assez de chances.
    for (const r of likely(t[0].p * t[1].p) ? [res.every, res.ticket] : [res.every]) {
      r.n++;
      if (t.every(x => x.ok)) { r.hit++; r.back += t.reduce((a, x) => a * x.o, 1); }
    }
  }
  return res;
}

// Joueurs majeurs (20 minutes et plus) forfaits ou incertains.
export const doubts = (db, L, team) => L.pl.filter(p => p.team === team && db.injuries?.[p.id] && p.avg.min >= 20).map(p => ({ p, out: db.injuries[p.id].out }));

// Vainqueur le plus probable de chaque match, selon le marché : il fait mieux que notre modèle.
// La cote est celle de Betclic si on l'a, sinon celle du marché de référence.
export function winner(g) {
  const home = marketHome(g.odds);
  if (home == null) return null;
  const [team, p, k] = home >= .5 ? [g.h, home, 'h'] : [g.a, 1 - home, 'a'];
  return { team, g: g.id, k: 'win', t: 1, p, o: g.betclic?.[k] ?? g.odds[k], by: g.betclic ? 'Betclic' : g.odds.by };
}
// Ticket équipes : les deux vainqueurs les plus probables. À trois et plus, il passe moins d'un soir sur deux.
export const teamTicket = wins => [...wins].sort((a, b) => b.p - a.p).slice(0, 2);
// Le ticket n'est proposé que s'il a au moins 60 % de chances, et si Betclic, quand on a ses cotes, paie assez pour ce risque.
export const TICKET_MIN = .6;
const likely = p => Math.round(100 * p) >= 100 * TICKET_MIN;
export function ticketCheck(legs, G) {
  const now = legs.map(l => {
    const g = G.get(l.g), o = g?.betclic?.[g.h === l.team ? 'h' : 'a'] ?? null;
    return { ...l, p: o && g.betclic.home ? chanceNow(g, l.team) : l.p, bc: o };
  });
  const p = now.reduce((a, l) => a * l.p, 1), odds = now.every(l => l.bc) ? now.reduce((a, l) => a * l.bc, 1) : null;
  return { legs: now, p, odds, skip: !likely(p) ? 'chances' : odds && p * odds < 1 ? 'cote' : null };
}
// Chances d'une équipe à comparer aux cotes Betclic. Celles-ci sont relues moins souvent que le marché : si le marché a
// bougé entre-temps, on garde l'estimation la plus basse, sinon chaque nouvelle ferait apparaître une fausse bonne cote.
export function chanceNow(g, team) {
  const side = home => (home == null ? 0 : team === g.h ? home : 1 - home);
  return Math.min(side(marketHome(g.odds)), side(g.betclic?.home));
}
// Cote trop généreuse de Betclic, d'un côté ou de l'autre, par rapport au marché.
export function bargains(g) {
  if (!g.betclic) return [];
  return [[g.h, g.betclic.h], [g.a, g.betclic.a]].map(([team, o]) => ({ team, g: g.id, k: 'win', t: 1, p: chanceNow(g, team), o, by: 'Betclic' })).filter(x => x.p * x.o >= 1);
}

// Fige les vainqueurs de la prochaine soirée, une seule fois, dans les 12 heures avant le premier match.
export function publish(history, db, now = Date.now()) {
  const next = db.games.find(g => g.counts && g.state === 'pre' && Date.parse(g.date) > now);
  if (!next) return null;
  const night = evening(next.date), gs = db.games.filter(g => g.counts && evening(g.date) === night);
  const first = Math.min(...gs.map(g => Date.parse(g.date)));
  if (history.some(e => e.night === night && e.wins) || gs.some(g => g.state !== 'pre') || first <= now || first - now > 12 * 36e5) return null;
  const round = x => ({ ...x, p: Math.round(1000 * x.p) / 1000 });
  const wins = gs.map(winner).filter(Boolean).map(round);
  if (!wins.length) return null;
  const t = teamTicket(wins), skip = t.length > 1 ? ticketCheck(t, new Map(gs.map(g => [g.id, g]))).skip : 'chances';
  return { night, at: new Date(now).toISOString(), wins, good: gs.flatMap(bargains).map(round), ...(skip && { skip }) };
}

// État d'un pari : 'ok', 'ko', 'wait' ou 'void' (joueur absent ou match annulé : le bookmaker rembourse).
export function settle(leg, games, now = Date.now(), night) {
  const g = games.get(leg.g);
  if (!g) return { st: now - Date.parse(night) > 3 * 864e5 ? 'void' : 'wait' };
  if (!g.done || !g.box) return { st: 'wait' };
  if (leg.k === 'win') return { st: (g.h === leg.team) === (g.hs > g.as) ? 'ok' : 'ko', value: leg.team === g.h ? `${g.hs}-${g.as}` : `${g.as}-${g.hs}` };
  const r = g.box.find(x => x[0] === leg.id);
  if (!r) return { st: 'void' };
  const value = valueOf(line(r), leg.k);
  return { st: value >= leg.t ? 'ok' : 'ko', value };
}
export function settleTicket(legs) {
  const st = legs.map(l => l.st);
  return st.includes('ko') ? 'ko' : st.includes('wait') ? 'wait' : st.includes('ok') ? 'ok' : 'void';
}

// « Plus de 4,5 » demande 5 au moins.
export const need = lineValue => Math.floor(lineValue) + 1;
// Rapport attendu pour 1 € misé : au-dessus de 1, le pari est favorable sur la durée.
export const verdict = value => (value >= 1.05 ? 'good' : value >= 1 ? 'edge' : 'bad');
