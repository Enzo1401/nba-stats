import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProps, parseBetclic, currentSeason } from '../update.js';
import { parseEvent, parseBox, parseInjuries, parseOdds, decimal, refresh, parseMatch } from '../public/live.js';
import { build, teamSpan, hits, floor80, lines, line, leaders, playerForm } from '../public/stats.js';

const ev = (o = {}) => ({
  id: '1', date: '2026-11-01T00:00Z', season: { type: o.type ?? 2 },
  status: { type: { name: o.name ?? 'STATUS_FINAL', state: 'post', completed: true } },
  competitions: [{ notes: o.note ? [{ headline: o.note }] : [], competitors: [
    { homeAway: 'home', score: '110', team: { abbreviation: o.home ?? 'BOS' } }, { homeAway: 'away', score: '100', team: { abbreviation: 'NY' } }] }],
});
test('saison à cheval sur deux années', () => {
  assert.equal(currentSeason(new Date('2026-12-29')), 2027);
  assert.equal(currentSeason(new Date('2027-04-01')), 2027);
});
test('seuls les matchs qui comptent alimentent les statistiques', () => {
  assert.equal(parseEvent(ev()).counts, true);
  assert.equal(parseEvent(ev({ note: 'Emirates NBA Cup - Championship' })).counts, false);
  assert.equal(parseEvent(ev({ note: 'Emirates NBA Cup - Semifinals' })).counts, true);
  assert.equal(parseEvent(ev({ type: 3 })).counts, false);
  assert.equal(parseEvent(ev({ type: 1 })), null);
  assert.equal(parseEvent(ev({ home: 'EAST' })), null);
  assert.equal(parseEvent(ev({ name: 'STATUS_POSTPONED' })), null);
});
test('feuille de match lue par libellé, sans les absents', () => {
  const { rows } = parseBox({ boxscore: { players: [{ team: { abbreviation: 'BOS' }, statistics: [{
    labels: ['MIN', 'PTS', 'FG', '3PT', 'FT', 'REB', 'AST', 'TO', 'STL', 'BLK', 'OREB', 'DREB', 'PF', '+/-'],
    athletes: [{ starter: true, athlete: { id: '7', displayName: 'A' }, stats: ['36', '30', '10-20', '4-9', '6-6', '8', '5', '2', '1', '0', '2', '6', '3', '+12'] },
      { didNotPlay: true, athlete: { id: '8' }, stats: [] }] }] }] } });
  assert.equal(rows.length, 1);
  const s = line(rows[0]);
  assert.deepEqual([s.pts, s.reb, s.pm, s.fga], [30, 8, 12, 20]);
  assert.ok(Math.abs(s.gs - 24.5) < 1e-9);
});
const row = (id, team, fgm, fga) => [id, team, 1, 30, fgm, fga, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
test('bilan, série, moyennes et forme', () => {
  const games = [5, 5, 5, 5, 5, 10, 10, 10, 10, 10].map((m, i) => ({ id: String(i), date: `2026-11-${10 + i}`, done: true, counts: true, h: 'BOS', a: 'NY',
    hs: i ? 2 * m : 0, as: 8, box: [row('1', 'BOS', m, 20), row('2', 'NY', 4, 10)] }));
  games.push({ ...games[0], id: 'x', counts: false });
  const L = build({ games, players: { 1: { name: 'A' }, 2: { name: 'B' } } });
  const { BOS, NY } = L.teams;
  assert.deepEqual([BOS.w, BOS.l, BOS.streak, NY.streak, BOS.rank], [9, 1, 9, -9, 1]);
  const p = L.players[1];
  assert.deepEqual([p.avg.gp, p.avg.pts, p.l5.pts, p.avg.fgp], [10, 15, 20, 37.5]);
  assert.equal(playerForm(p), 'En feu');
  assert.equal(leaders(L.pl, 'pts')[0].id, '1');
  assert.equal(BOS.pace, 15);
});
test('période d’équipe et blessures', () => {
  const g = (f, c) => ({ win: f > c, f, c, diff: f - c, box: null });
  const s = teamSpan([g(100, 90), g(90, 100), g(110, 100)].slice(-2));
  assert.deepEqual([s.w, s.l, s.pf, s.diff, s.pace], [1, 1, 100, 0, null]);
  assert.equal(teamSpan([]).pf, null);
  const i = parseInjuries({ injuries: [{ injuries: [{ status: 'Day-To-Day', details: { type: 'Knee' }, athlete: { displayName: 'A', team: { abbreviation: 'BOS' }, links: [{ href: 'https://www.espn.com/nba/player/_/id/77/a' }] } }] }] });
  assert.deepEqual(i, { 77: { team: 'BOS', name: 'A', out: false, part: 'Knee', back: '' } });
});
test('régularité : seuil inclus et plancher à 80 %', () => {
  const log = [30, 20, 19, 25, 22, 8, 21, 24, 28, 20].map(pts => ({ pts, reb: 1, ast: 2, pra: pts + 3 }));
  assert.deepEqual(hits(log, 'pts', 20), { n: 10, hit: 8, rate: .8 });
  assert.equal(floor80(log, 'pts'), 20);
  assert.equal(floor80(log, 'pra'), 23);
  assert.equal(floor80(log.slice(0, 4), 'pts'), null);
  assert.equal(hits([], 'pts', 20).rate, null);
});
test('cotes converties et face aux lignes', () => {
  assert.deepEqual([decimal('-200'), decimal('+180'), decimal('EVEN'), decimal('OFF'), decimal(undefined)], [1.5, 2.8, 2, null, null]);
  assert.equal(parseOdds([]), null);
  assert.deepEqual(parseOdds([{ provider: { name: 'X' }, spread: -5.5, overUnder: 220, moneyline: { home: { close: { odds: '-200' } }, away: { open: { odds: '+180' } } } }]), { by: 'X', spread: -5.5, total: 220, h: 1.5, a: 2.8 });
  const o = { spread: -5.5, total: 220 };
  const x = [{ g: { odds: o }, home: true, diff: 6, f: 113, c: 107 }, { g: { odds: o }, home: false, diff: -6, f: 107, c: 114 }, { g: {}, home: true, diff: 1, f: 1, c: 0 }];
  assert.deepEqual(lines(x), { ats: [1, 2], over: [1, 1] });
});
test('cotes joueurs : une échelle incohérente est écartée', () => {
  const p = (name, id, t, o) => ({ type: { name }, athlete: { $ref: `http://x/athletes/${id}?lang=en` }, current: { target: { value: t } }, odds: { decimal: { value: String(o) } } });
  const ok = [p('Total Rebounds', 1, 6.5, 1.93), p('Total Rebounds', 1, 6.5, 1.81), p('Rebounds Milestones', 1, 5, 1.4), p('Rebounds Milestones', 1, 7, 1.95)];
  assert.deepEqual(parseProps(ok), [['1', 'reb', 5, 1.4], ['1', 'reb', 7, 1.95]]);
  assert.deepEqual(parseProps([...ok, p('Rebounds Milestones', 1, 3, 2.55)]), []);
  assert.deepEqual(parseProps([ok[0], p('Rebounds Milestones', 1, 3, 2.55)]), []);
  assert.deepEqual(parseProps([p('Steals Milestones', 1, 2, 2), { type: { name: 'First Basket' } }, p('Points Milestones', 2, 10, 1.5)]), []);
});
test('cotes Betclic rattachées au bon match', () => {
  const g = (id, h, a, date) => ({ id, h, a, date }), games = [g('1', 'LAL', 'LAC', '2026-12-30T03:30Z'), g('2', 'LAL', 'LAC', '2027-01-02T03:30Z'), g('3', 'POR', 'BKN', '2026-12-30T03:00Z')];
  const ev = (h, a, ph, pa, key = 'betclic_fr') => ({ home_team: h, away_team: a, commence_time: '2026-12-30T03:40:00Z', bookmakers: [{ key, markets: [{ key: 'h2h', outcomes: [{ name: a, price: pa }, { name: h, price: ph }] }] }] });
  assert.deepEqual(parseBetclic([ev('Los Angeles Lakers', 'Los Angeles Clippers', 2.2, 1.6), ev('Portland Trail Blazers', 'Brooklyn Nets', 1.3, 3.4), ev('Inconnus', 'Brooklyn Nets', 1.3, 3.4)], games), { 1: { h: 2.2, a: 1.6 }, 3: { h: 1.3, a: 3.4 } });
  assert.deepEqual(parseBetclic([ev('Los Angeles Lakers', 'LA Clippers', 2, 1.8, 'autre'), { home_team: 'Los Angeles Lakers' }], games), {});
});
test('lecture directe : le navigateur complète les données enregistrées', async () => {
  const now = Date.parse('2026-12-30T04:00Z'), row = Array(18).fill(1), db = { season: 2027, updated: 'x', players: {}, injuries: { 5: {} }, games: [
    { id: '1', date: '2026-12-29T00:00Z', state: 'pre', h: 'NY', a: 'LAL', odds: { h: 1.5, a: 2.6 }, betclic: { h: 1.45, a: 2.5 }, props: [] }, { id: 'vieux', date: '2026-11-01T00:00Z', state: 'post', done: true, box: [row] }] };
  const event = { ...ev(), id: '1', date: '2026-12-29T00:00Z' }; event.competitions[0].status = event.status = { type: { ...event.status.type, name: 'STATUS_FINAL', state: 'post', completed: true } };
  const asked = [], read = async p => { asked.push(p); return p === '/injuries' ? { injuries: [] } : p.startsWith('/scoreboard') ? { events: [event] } : { boxscore: { players: [{ team: { abbreviation: 'BOS' }, statistics: [{ labels: ['MIN'], athletes: [{ athlete: { id: '9', displayName: 'Z' }, stats: ['30'] }] }] }] } }; };
  const r = await refresh(db, read, now), g = r.games.find(x => x.id === '1');
  assert.deepEqual([g.done, g.odds.h, g.betclic, g.box.length, r.players[9].name, r.injuries, r.updated], [true, 1.5, undefined, 1, 'Z', {}, '2026-12-30T04:00:00.000Z']);
  assert.deepEqual(asked.filter(p => p.startsWith('/s')), ['/scoreboard?limit=500&dates=20261229', '/scoreboard?limit=500&dates=20261230', '/scoreboard?limit=500&dates=20261231', '/summary?event=1']);
  assert.equal(db.games[0].state, 'pre');
  await assert.rejects(refresh(db, async () => { throw new Error('panne'); }, now));
});
test('match en direct : score, quarts-temps et auteurs des paniers', () => {
  const play = (id, o) => ({ id, scoringPlay: true, team: { id: '7' }, participants: [{ athlete: { id: '11' } }, { athlete: { id: '12' } }], period: { number: 1 }, clock: { displayValue: '11:21' }, homeScore: 3, awayScore: 0, ...o });
  const m = parseMatch({ header: { competitions: [{ status: { type: { state: 'in', completed: false, shortDetail: '10:59 - 1st' } }, competitors: [
    { homeAway: 'home', score: '5', linescores: [{ displayValue: '5' }], team: { id: '7', abbreviation: 'DEN' } }, { homeAway: 'away', score: '0', linescores: [{ displayValue: '0' }], team: { id: '16', abbreviation: 'MIN' } }] }] },
  plays: [play('1', { scoreValue: 3, type: { text: 'Jump Shot' }, text: 'A makes three (B assists)' }), { id: '2', scoringPlay: false, scoreValue: 0, text: 'raté' }, play('3', { scoreValue: 2, type: { text: 'Running Dunk Shot' }, text: 'A makes dunk' })] });
  assert.deepEqual([m.state, m.done, m.hs, m.as, m.qh, m.qa, m.box], ['in', false, 5, 0, [5], [0], []]);
  assert.deepEqual(m.plays.map(p => [p.team, p.who, p.by, p.pts, p.kind]), [['DEN', '11', '12', 3, 'three'], ['DEN', '11', undefined, 2, 'dunk']]);
  assert.throws(() => parseMatch({}));
});
