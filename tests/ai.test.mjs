import assert from 'node:assert/strict';
import { Game, mulberry32 } from '../www/js/engine.js';
import { Brain } from '../www/js/ai.js';

function play(players, mode, team, levels, seed) {
  const rng = mulberry32(seed);
  const g = new Game({ players, mode, team, rng });
  const brains = Array.from({ length: players }, (_, s) => new Brain(s, levels[s % levels.length], rng));
  g.on((e) => brains.forEach((b) => b.observe(e, g)));
  let guard = 0, turns = 0;
  const swapAll = () => {
    while (g.pendingSwaps.length) {
      const t = g.pendingSwaps[0];
      const [a, b] = g.seatsOfTeam(t);
      const ca = brains[a].chooseSwap(g), cb = brains[b].chooseSwap(g);
      g.swap(t, ca != null && cb != null ? ca : null, ca != null && cb != null ? cb : null);
    }
  };
  swapAll();
  while (!g.over) {
    if (++guard > 5000) throw new Error('runaway game');
    const b = brains[g.current];
    b.startTurn();
    for (let i = 0; i < 4; i++) {
      const a = b.choose(g);
      assert.ok(a, 'ai must always have an action');
      const r = g.reveal(a);
      assert.ok(r.ok, 'ai picked illegal action ' + JSON.stringify(a));
      if (r.status !== 'continue') break;
    }
    g.finish(); turns++;
    swapAll();
    // invariants
    const cards = g.hands.reduce((s, h) => s + h.length, 0) + g.midLeft() + g.trios.reduce((s, t) => s + t.length * 3, 0);
    assert.equal(cards, 36);
  }
  return { winner: g.winner, turns, reason: g.winReason };
}

let games = 0;
for (const players of [3, 4, 5, 6]) for (const mode of ['simple', 'spicy']) for (const team of players % 2 === 0 ? [false, true] : [false]) {
  const t = [];
  for (let s = 1; s <= 120; s++) { t.push(play(players, mode, team, ['normal'], s * 7919 + players).turns); games++; }
  console.log(`${players}p ${mode}${team ? ' team' : ''}: avg ${(t.reduce((a, b) => a + b) / t.length).toFixed(1)} turns, max ${Math.max(...t)}`);
}

// skill ordering: hard (seat 0) vs easy field, 3 players
let w = { hard: 0, easy: 0 };
for (let s = 1; s <= 400; s++) {
  const r = play(3, 'simple', false, ['hard', 'easy', 'easy'], s * 31);
  r.winner === 0 ? w.hard++ : w.easy++;
}
console.log('hard vs 2 easy, hard wins', w.hard, 'of 400 (random baseline ~133)');
assert.ok(w.hard > 150, 'hard AI should beat easy AI');
console.log(`ai: ${games} full games completed with all invariants intact`);
