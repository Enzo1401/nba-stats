import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../public/stats.js';
import { cdf, atLeast, newState, learn, project, defFactor, picks, backtest, marketHome, ticketOf, publish, settle, settleTicket } from '../public/model.js';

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
test('projection et choix d’un joueur régulier', () => {
  const S = newState(players);
  games.forEach(g => learn(S, g));
  assert.ok(Math.abs(project(S, '1', null, 'pts').mean - 20) < 1);
  assert.equal(defFactor(S, 'LAL', 'G', 'pts'), 1);
  assert.equal(project(S, 'inconnu', 'NY', 'pts'), null);
  const list = picks(S, { h: 'BOS', a: 'NY' }, [{ id: '1', team: 'BOS' }], .8, ['pts']);
  assert.equal(list.length, 1);
  assert.ok(list[0].t >= 14 && list[0].t <= 20 && list[0].p >= .8);
});
test('le bilan n’utilise pas les résultats futurs', () => {
  const a = backtest({ players, games }, 10);
  // Changer le dernier match ne modifie que son résultat, jamais les paris proposés ce soir-là.
  const b = backtest({ players, games: [...games.slice(0, -1), { ...games.at(-1), box: [row('1', 'BOS', 0), row('2', 'NY', 0)] }] }, 10);
  const bet = r => r.tickets.at(-1).legs.map(x => [x.id, x.k, x.t, x.p]);
  assert.ok(bet(a).length > 0);
  assert.deepEqual(bet(a), bet(b));
  assert.ok(b.levels[.8].n === a.levels[.8].n && b.levels[.8].hit <= a.levels[.8].hit);
});
test('un ticket prend un seul pari par match', () => {
  assert.deepEqual(ticketOf([{ g: { id: 'a' } }, { g: { id: 'a' } }, { g: { id: 'b' } }]).map(x => x.g.id), ['a', 'b']);
});
test('les paris sont figés une seule fois, avant le premier match', () => {
  const start = Date.UTC(2026, 11, 2, 0), H = 36e5;
  const db = { players, injuries: {}, games: [...games, { id: 'n', date: new Date(start).toISOString(), state: 'pre', counts: true, h: 'BOS', a: 'NY' }] };
  const L = build(db);
  assert.equal(publish([], db, L, start - 13 * H), null);
  const e = publish([], db, L, start - 5 * H);
  assert.equal(e.night, '2026-12-01');
  assert.equal(e.levels[.8][0].id, '1');
  assert.equal(publish([e], db, L, start - 4 * H), null);
  assert.equal(publish([], db, L, start + H), null);
  const hurt = { ...db, injuries: { 1: { team: 'BOS', out: false } } };
  assert.ok(!publish([], hurt, build(hurt), start - 5 * H).levels[.8].some(x => x.id === '1'));
});
test('règlement : passé, raté, en attente, annulé', () => {
  const G = new Map([['0', games[0]], ['w', { id: 'w', done: false }]]), at = (id, g, t) => settle({ id, g, k: 'pts', t }, G, Date.UTC(2026, 11, 1), '2026-11-01').st;
  assert.deepEqual([at('1', '0', 20), at('1', '0', 21), at('1', 'w', 1), at('9', '0', 1), at('1', 'disparu', 1)], ['ok', 'ko', 'wait', 'void', 'void']);
  const T = (...s) => settleTicket(s.map(st => ({ st })));
  assert.deepEqual([T('ok', 'ok'), T('ok', 'wait'), T('ko', 'wait'), T('ok', 'void'), T('void')], ['ok', 'wait', 'ko', 'ok', 'void']);
});
