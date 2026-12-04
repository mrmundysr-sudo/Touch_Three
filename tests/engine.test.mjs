import assert from 'node:assert/strict';
import { Game, LINKS, connected, DEAL } from '../www/js/engine.js';

let n = 0;
const t = (name, fn) => { fn(); n++; };

t('deal sizes match the rule sheet', () => {
  for (const p of [3, 4, 5, 6]) {
    const g = new Game({ players: p, mode: 'simple', team: false, seed: p });
    assert.equal(g.hands.length, p);
    g.hands.forEach((h) => assert.equal(h.length, DEAL[p].hand));
    assert.equal(g.mid.length, DEAL[p].mid);
    assert.equal(g.hands.reduce((a, h) => a + h.length, 0) + g.mid.length, 36);
    g.hands.forEach((h) => assert.deepEqual(h.map((c) => c.value), h.map((c) => c.value).sort((a, b) => a - b)));
  }
});

t('team deal is even with no middle', () => {
  for (const p of [4, 6]) {
    const g = new Game({ players: p, mode: 'simple', team: true, seed: 3 });
    g.hands.forEach((h) => assert.equal(h.length, 36 / p));
    assert.equal(g.mid.length, 0);
    assert.equal(g.teamCount, p / 2);
    assert.equal(g.teamOf(0), g.teamOf(p / 2));
    assert.equal(g.partnerOf(1), 1 + p / 2);
  }
  assert.throws(() => new Game({ players: 3, team: true }));
});

t('links: symmetric, two each, 2<->5 and 2<->9', () => {
  for (let a = 1; a <= 12; a++) {
    assert.equal(LINKS[a].length, 2);
    for (const b of LINKS[a]) assert.ok(LINKS[b].includes(a), `${a}-${b}`);
  }
  assert.ok(connected(2, 5) && connected(2, 9) && !connected(2, 3));
});

function rigged(players = 3, mode = 'simple', team = false) {
  const g = new Game({ players, mode, team, seed: 1, first: 0 });
  return g;
}
// make a given seat's hand = given values (ids unique), pulling real cards out of the pool
function setHands(g, spec) {
  const all = [...g.hands.flat(), ...g.mid.map((m) => m.card)].sort((a, b) => a.id - b.id);
  const pool = all.slice();
  const take = (v) => { const i = pool.findIndex((c) => c.value === v); return pool.splice(i, 1)[0]; };
  const hands = spec.map((vals) => vals.map(take).sort((a, b) => a.value - b.value || a.id - b.id));
  g.hands = hands;
  // anything left goes to the middle
  g.mid = pool.map((c) => ({ card: c, revealed: false }));
  g.lo.fill(0); g.hi.fill(0);
}

t('lowest / highest only; own hand too', () => {
  const g = rigged();
  setHands(g, [[1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 5, 6, 7, 8, 9]]);
  const acts = g.actions();
  const hand0 = acts.filter((a) => a.kind === 'hand' && a.seat === 0);
  assert.deepEqual(hand0.map((a) => a.side), ['low', 'high']);
  const r = g.reveal({ kind: 'hand', seat: 1, side: 'high' });
  assert.equal(r.card.value, 9);
  // next highest is now 8
  assert.equal(g.cardAt({ kind: 'hand', seat: 1, side: 'high' }).value, 8);
  assert.equal(g.cardAt({ kind: 'hand', seat: 1, side: 'low' }).value, 1);
});

t('mismatch returns cards and passes the turn', () => {
  const g = rigged();
  setHands(g, [[1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 5, 6, 7, 8, 9]]);
  g.reveal({ kind: 'hand', seat: 1, side: 'low' });
  const r = g.reveal({ kind: 'hand', seat: 2, side: 'high' });
  assert.equal(r.status, 'mismatch');
  assert.equal(g.actions().length, 0); // locked until finish
  const f = g.finish();
  assert.equal(f.type, 'mismatch');
  assert.equal(g.current, 1);
  assert.equal(g.avail(1), 9); assert.equal(g.avail(2), 9);
  assert.equal(g.hands[1].length, 9);
});

t('trio is removed from sources and awarded', () => {
  const g = rigged();
  setHands(g, [[2, 2, 5, 6, 7, 8, 9, 10, 11], [1, 3, 4, 5, 6, 8, 9, 10, 12], [1, 3, 4, 5, 6, 7, 9, 11, 12]]);
  // seat 0 turn: 2 (own low), 2 (own low again), 2 from the middle
  g.reveal({ kind: 'hand', seat: 0, side: 'low' });
  g.reveal({ kind: 'hand', seat: 0, side: 'low' });
  const slot = g.mid.findIndex((m) => m.card && m.card.value === 2);
  assert.ok(slot >= 0);
  const r = g.reveal({ kind: 'mid', slot });
  assert.equal(r.status, 'trio');
  const f = g.finish();
  assert.equal(f.type, 'trio'); assert.equal(f.value, 2);
  assert.equal(g.hands[0].length, 7);
  assert.equal(g.midLeft(), 8);
  assert.equal(g.trios[0].length, 1);
  assert.equal(g.current, 1);
});

t('seven trio wins immediately in both modes', () => {
  for (const mode of ['simple', 'spicy']) {
    const g = rigged(3, mode);
    setHands(g, [[7, 7, 7, 1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 8, 9, 10], [1, 2, 3, 4, 5, 6, 8, 9, 10]]);
    g.reveal({ kind: 'hand', seat: 0, side: 'low' }) ; // 1 (not seven)
    g.finish();
    // rebuild for clean test
    const h = rigged(3, mode);
    setHands(h, [[1, 2, 3, 4, 5, 6, 8, 9, 10], [7, 7, 7, 1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 8, 9, 10]]);
    h.lo.fill(0);
    // middle contains remaining 8..12 etc.; fabricate: seat1 holds 7,7,7 in the middle of its sorted hand -> reachable via mid? use mid
    const hh = rigged(3, mode);
    setHands(hh, [[1, 2, 3, 4, 5, 6, 8, 9, 10], [1, 2, 3, 4, 5, 6, 8, 9, 10], [1, 2, 3, 4, 5, 6, 8, 9, 10]]);
    assert.deepEqual(hh.mid.map((m) => m.card.value).sort((a, b) => a - b), [7, 7, 7, 11, 11, 11, 12, 12, 12]);
    for (const s of hh.mid.map((m, i) => (m.card.value === 7 ? i : -1)).filter((i) => i >= 0)) hh.reveal({ kind: 'mid', slot: s });
    const f = hh.finish();
    assert.equal(f.win.reason, 'seven');
    assert.ok(hh.over && hh.winner === 0);
  }
});

t('simple: three trios win; spicy: connected pair wins, unconnected does not', () => {
  const g = rigged(3, 'simple');
  g.trios[0].push({ value: 1 }, { value: 3 });
  g.trios[0].push({ value: 4 });
  assert.equal(g.checkWin(0), 'three');
  const s = rigged(3, 'spicy');
  s.trios[0].push({ value: 2 }, { value: 3 });
  assert.equal(s.checkWin(0), null);
  s.trios[0].push({ value: 9 });
  assert.equal(s.checkWin(0), 'connected');
  assert.equal(s.progress(0).have, 2);
  const s2 = rigged(3, 'spicy'); s2.trios[0].push({ value: 2 }, { value: 5 });
  assert.equal(s2.checkWin(0), 'connected');
});

t('team: partners share trios, win by team, swaps', () => {
  const g = new Game({ players: 4, mode: 'simple', team: true, seed: 5, first: 0 });
  assert.equal(g.pendingSwaps.length, 2);
  assert.equal(g.reveal(g.actions()[0] || { kind: 'mid', slot: 0 }).ok, false); // locked until swaps done
  const a = g.hands[0][0].id, b = g.hands[2][3].id;
  const r = g.swap(0, a, b);
  assert.ok(r.did);
  assert.ok(g.hands[0].some((c) => c.id === b) && g.hands[2].some((c) => c.id === a));
  g.hands.forEach((h) => assert.deepEqual(h.map((c) => c.value), h.map((c) => c.value).sort((x, y) => x - y)));
  g.swap(1, null, null);
  assert.equal(g.pendingSwaps.length, 0);
  assert.equal(g.teamOf(0), g.teamOf(2));
  g.trios[0].push({ value: 1 }, { value: 4 }, { value: 8 });
  assert.equal(g.checkWin(g.teamOf(2)), 'three');
});

t('after a trio in team mode the other teams may swap', () => {
  const g = new Game({ players: 4, mode: 'simple', team: true, seed: 5, first: 0 });
  g.swap(0, null, null); g.swap(1, null, null);
  // hand-rig: seat 0 holds three 4s
  const all = g.hands.flat();
  const fours = all.filter((c) => c.value === 4);
  g.hands = g.hands.map((h) => h.filter((c) => c.value !== 4));
  g.hands[0].push(...fours); g.hands[0].sort((a, b) => a.value - b.value || a.id - b.id);
  g.reveal({ kind: 'hand', seat: 0, side: 'low' }); // value could be 1..; ensure target is set by the lowest
  g.finish();
  g.current = 0;
  // direct: put 4s explicitly at the low end
  const gg = new Game({ players: 4, mode: 'simple', team: true, seed: 9, first: 0 });
  gg.swap(0, null, null); gg.swap(1, null, null);
  const four = [].concat(...gg.hands).filter((c) => c.value === 4);
  gg.hands = gg.hands.map((h) => h.filter((c) => c.value !== 4));
  gg.hands[0] = [...four, ...gg.hands[0].filter(() => true)].sort((a, b) => a.value - b.value || a.id - b.id);
  // shrink: lowest values might be <4; strip them to the middle of nowhere
  gg.hands[0] = gg.hands[0].filter((c) => c.value >= 4);
  gg.reveal({ kind: 'hand', seat: 0, side: 'low' });
  gg.reveal({ kind: 'hand', seat: 0, side: 'low' });
  const r3 = gg.reveal({ kind: 'hand', seat: 0, side: 'low' });
  assert.equal(r3.status, 'trio');
  const f = gg.finish();
  assert.equal(f.type, 'trio');
  assert.deepEqual(gg.pendingSwaps, [1]);
  assert.equal(gg.reveal({ kind: 'hand', seat: 1, side: 'low' }).ok, false);
});

console.log(`engine: ${n} tests passed`);
