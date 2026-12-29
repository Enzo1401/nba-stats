import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../public/stats.js';
import { cdf, atLeast, newState, learn, project, defFactor, offers, best, playable, marketHome, ticketOf, publish, settle, settleTicket, need, blend, implied, verdict } from '../public/model.js';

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
  const g = { id: 'x', h: 'BOS', a: 'NY', date: '2026-12-02T00:00Z', odds: { h: 1.5, a: 2.8 }, props: [['1', 'pts', 15, 1.3], ['1', 'pts', 30, 3], ['2', 'pts', 10, 1.5]] };
  const all = offers(S, g, [{ id: '1', team: 'BOS' }]);
  assert.deepEqual(all.map(x => [x.id ?? x.team, x.t]), [['BOS', 1], ['NY', 1], ['1', 15], ['1', 30]]); // le joueur 2 est indisponible
  assert.ok(all[2].p > .75 && all[3].p < .35 && Math.abs(all[2].value - all[2].p * 1.3) < 1e-9);
  assert.deepEqual(best([...all, { ...all[2], value: 9 }], ['', .7, 1]).map(x => [x.id, x.value]), [['1', 9]]);
});
test('un ticket prend un seul pari par match', () => {
  const x = (g, id, value) => ({ g: { id: g }, id, min: 30, p: .7, o: 1.4, value });
  assert.deepEqual(ticketOf([x('a', 1, 1), x('a', 2, 1.1), x('b', 3, .9)]).map(x => x.id), [2, 3]);
  // ni palier trop facile, ni remplaçant : introuvables chez les bookmakers français
  assert.deepEqual([{ k: 'pts', o: 1.2, min: 30 }, { k: 'pts', o: 1.4, min: 20 }, { k: 'pts', o: 1.4, min: 30 }, { k: 'win', o: 1.2 }].map(playable), [false, false, true, true]);
});
test('les paris sont figés une seule fois, avant le premier match', () => {
  const start = Date.UTC(2026, 11, 2, 0), H = 36e5, date = new Date(start).toISOString();
  const pre = { date, state: 'pre', counts: true, odds: { h: 1.25, a: 4 }, props: [['1', 'pts', 15, 1.3]] };
  const db = { players, injuries: {}, games: [...games, { ...pre, id: 'n', h: 'BOS', a: 'NY' }, { ...pre, id: 'm', h: 'LAL', a: 'GS', props: [] }] };
  const L = build(db);
  assert.equal(publish([], db, L, start - 13 * H), null);
  const e = publish([], db, L, start - 5 * H);
  assert.equal(e.night, '2026-12-01');
  assert.equal(e.ticket.length, 2);
  assert.ok(e.levels[0].some(x => x.id === '1' && x.o === 1.3));
  assert.equal(publish([e], db, L, start - 4 * H), null);
  assert.equal(publish([], db, L, start + H), null);
  const hurt = { ...db, injuries: { 1: { team: 'BOS', out: false } } };
  assert.equal(publish([], hurt, build(hurt), start - 5 * H), null); // le joueur, puis son équipe, sortent du ticket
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
