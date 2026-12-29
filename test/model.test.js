import test from 'node:test';
import assert from 'node:assert/strict';
import { cdf, atLeast, newState, learn, project, defFactor, backtest, winner, teamTicket, bargains, chanceNow, marketHome, publish, settle, settleTicket, need, blend, implied, verdict } from '../public/model.js';

test('lois de probabilité', () => {
  assert.ok(Math.abs(cdf(0) - .5) < 1e-6 && Math.abs(cdf(1.96) - .975) < 1e-3);
  const q = { mean: 20, sd: 6 };
  assert.equal(atLeast(q, 0), 1);
  assert.ok(atLeast(q, 10) > atLeast(q, 20) && atLeast(q, 20) > atLeast(q, 30));
  assert.ok(Math.abs(atLeast(q, 20) - .5) < .06);
  assert.equal(atLeast({ mean: 0, sd: 1 }, 1), 0);
  assert.equal(marketHome({ h: 2, a: 2 }), .5);
  assert.equal(marketHome({ h: null, a: 2 }), null);
});
// Joueur 1 : toujours 20 points (10 tirs). Ligne : voir parseBox.
const row = (id, team, fgm) => [id, team, 1, 34, fgm, 20, 0, 0, 0, 0, 0, 5, 5, 0, 0, 0, 0, 0];
const games = Array.from({ length: 30 }, (_, i) => ({ id: String(i), date: new Date(Date.UTC(2026, 10, 1 + i, 0)).toISOString(), done: true, counts: true, h: 'BOS', a: 'NY', hs: 20, as: 12, odds: { h: 1.5, a: 2.8 }, box: [row('1', 'BOS', 10), row('2', 'NY', i % 2 ? 2 : 10)] }));
const players = { 1: { name: 'A', pos: 'G' }, 2: { name: 'B', pos: 'F' } };
test('projection d’un joueur régulier', () => {
  const S = newState(players);
  games.forEach(g => learn(S, g));
  assert.ok(Math.abs(project(S, '1', null, 'pts').mean - 20) < 1);
  assert.equal(defFactor(S, 'LAL', 'G', 'pts'), 1);
  assert.equal(project(S, 'inconnu', 'NY', 'pts'), null);
});
test('vainqueur probable et cotes Betclic généreuses', () => {
  const g = { id: 'x', h: 'BOS', a: 'NY', odds: { by: 'DK', h: 1.9, a: 1.9 } };
  assert.equal(winner({ ...g, odds: null }), null);
  assert.deepEqual([winner(g).team, winner(g).o, winner(g).by], ['BOS', 1.9, 'DK']);
  const b = { ...g, betclic: { h: 1.85, a: 2.1, home: .5 } };
  assert.deepEqual([winner(b).o, winner(b).by], [1.85, 'Betclic']);
  assert.deepEqual([bargains(g), bargains(b).map(x => [x.team, x.o])], [[], [['NY', 2.1]]]);
  // le marché a bougé depuis la lecture de Betclic, ou son avis d'alors est inconnu : aucune bonne cote
  assert.deepEqual([bargains({ ...b, betclic: { ...b.betclic, home: .55 } }), bargains({ ...b, betclic: { h: 1.85, a: 2.1 } })], [[], []]);
  assert.equal(chanceNow({ ...b, betclic: { ...b.betclic, home: .55 } }, 'BOS'), .5);
});
test('les vainqueurs sont figés une seule fois, avant le premier match', () => {
  const start = Date.UTC(2026, 11, 2, 0), H = 36e5;
  const db = { games: [...games, { id: 'n', date: new Date(start).toISOString(), state: 'pre', counts: true, h: 'BOS', a: 'NY', odds: { by: 'DK', h: 1.25, a: 4 } }] };
  assert.equal(publish([], db, start - 13 * H), null);
  const e = publish([{ night: '2026-12-01', ticket: [] }], db, start - 5 * H);
  assert.deepEqual([e.night, e.wins.map(x => x.team), e.good], ['2026-12-01', ['BOS'], []]);
  assert.equal(publish([e], db, start - 4 * H), null);
  assert.equal(publish([], db, start + H), null);
});
test('règlement : passé, raté, en attente, annulé', () => {
  const G = new Map([['0', games[0]], ['w', { id: 'w', done: false }]]), at = (id, g, t) => settle({ id, g, k: 'pts', t }, G, Date.UTC(2026, 11, 1), '2026-11-01').st;
  assert.deepEqual([at('1', '0', 20), at('1', '0', 21), at('1', 'w', 1), at('9', '0', 1), at('1', 'disparu', 1)], ['ok', 'ko', 'wait', 'void', 'void']);
  const w = team => settle({ team, g: '0', k: 'win', t: 1 }, G, 0, '2026-11-01');
  assert.deepEqual([w('BOS'), w('NY')], [{ st: 'ok', value: '20-12' }, { st: 'ko', value: '12-20' }]);
  const T = (...s) => settleTicket(s.map(st => ({ st })));
  assert.deepEqual([T('ok', 'ok'), T('ok', 'wait'), T('ko', 'wait'), T('ok', 'void'), T('void')], ['ok', 'wait', 'ko', 'ok', 'void']);
});
test('lignes et cotes du bookmaker', () => {
  assert.deepEqual([need(4.5), need(4), need(.5)], [5, 5, 1]);
  assert.equal(implied(1), null);
  assert.equal(blend(.7, null), .7);
  assert.ok(Math.abs(blend(.7, .6) - .62) < 1e-9 && implied(1.5) < 1 / 1.5);
  assert.deepEqual([verdict(1.1), verdict(1.02), verdict(.9)], ['good', 'edge', 'bad']);
});
test('ticket équipes : les deux victoires les plus probables, bilan rejoué', () => {
  assert.deepEqual(teamTicket([{ team: 'A', p: .6 }, { team: 'B', p: .8 }, { team: 'C', p: .7 }]).map(x => x.team), ['B', 'C']);
  const g = { ...games[0], odds: { h: 1.5, a: 2.8 } }, lost = { ...g, id: 'z', h: 'LAL', a: 'GS', hs: 10, as: 20, box: [] };
  assert.deepEqual(backtest({ players, games: [g, { ...g, id: 'y', h: 'LAL', a: 'GS' }] }).ticket, { n: 1, hit: 1, back: 2.25 });
  assert.deepEqual(backtest({ players, games: [g, lost] }).ticket, { n: 1, hit: 0, back: 0 });
});
