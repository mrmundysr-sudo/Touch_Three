// Touch Three - computer players.
// A Brain only ever uses information a real player at the table would have: its own hand,
// the cards it saw revealed (and may forget), hand sizes, and the fact that hands are sorted.

import { NUMBERS } from './engine.js';

export const LEVELS = {
  easy:   { forget: 0.22, random: 0.30, swap: 0.5 },
  normal: { forget: 0.05, random: 0.06, swap: 0.65 },
  hard:   { forget: 0.0,  random: 0.0,  swap: 0.8 },
};

export class Brain {
  constructor(seat, level, rng) {
    this.seat = seat;
    this.level = LEVELS[level] ? level : 'normal';
    this.p = LEVELS[this.level];
    this.rng = rng || Math.random;
    this.known = new Map(); // card id -> value, as seen face-up by everyone
  }

  /** feed every public game event */
  observe(e, game) {
    if (e.t === 'reveal') this.known.set(e.card.id, e.card.value);
    else if (e.t === 'trio') for (const id of e.ids) this.known.delete(id);
    else if (e.t === 'swap' && e.did) {
      // everyone but the two swappers loses track of those two hands
      if (this.seat !== e.a && this.seat !== e.b) {
        for (const s of [e.a, e.b]) for (const c of game.hands[s]) this.known.delete(c.id);
      } else {
        // swappers know exactly what moved, and forget nothing else
      }
    }
  }

  startTurn() {
    if (this.p.forget > 0) for (const k of [...this.known.keys()]) if (this.rng() < this.p.forget) this.known.delete(k);
  }

  // ----- knowledge helpers -----
  val(game, seat, card) {
    if (!card) return null;
    if (seat === this.seat) return card.value;
    const v = this.known.get(card.id);
    return v == null ? null : v;
  }

  /** copies of each number that nobody I know of has located yet */
  unseen(game) {
    const seen = new Array(NUMBERS + 1).fill(0);
    for (let t = 0; t < game.teamCount; t++) for (const tr of game.trios[t]) seen[tr.value] = 3;
    for (let s = 0; s < game.n; s++) for (const c of game.hands[s]) {
      const v = this.val(game, s, c);
      if (v != null) seen[v]++;
    }
    for (const m of game.mid) if (m.card) { const v = this.val(game, -1, m.card); if (v != null) seen[v]++; }
    return seen.map((x) => Math.max(0, 3 - x));
  }

  /** is it possible that the (unknown) card at hands[seat][idx] has value x ? uses sort order */
  plausible(game, seat, idx, x) {
    const h = game.hands[seat];
    let lb = 1, ub = NUMBERS;
    for (let j = idx - 1; j >= 0; j--) { const v = this.known.get(h[j].id); if (v != null) { lb = v; break; } }
    for (let j = idx + 1; j < h.length; j++) { const v = this.known.get(h[j].id); if (v != null) { ub = v; break; } }
    return x >= lb && x <= ub;
  }

  actionValue(game, a) {
    if (a.kind === 'mid') return this.val(game, -1, game.mid[a.slot].card);
    return this.val(game, a.seat, game.cardAt(a));
  }

  /** P(unknown card behind action a has value x) for every x */
  dist(game, a, u) {
    const w = new Array(NUMBERS + 1).fill(0);
    let tot = 0;
    for (let x = 1; x <= NUMBERS; x++) {
      if (u[x] <= 0) continue;
      if (a.kind === 'hand' && !this.plausible(game, a.seat, game.handIndex(a), x)) continue;
      w[x] = u[x];
      tot += u[x];
    }
    if (tot > 0) for (let x = 1; x <= NUMBERS; x++) w[x] /= tot;
    return w;
  }

  /** known same-number cards that can be reached right now this turn (counting runs from the ends) */
  reachable(game, x) {
    const ids = new Set();
    for (let s = 0; s < game.n; s++) {
      const h = game.hands[s];
      for (let i = game.lo[s]; i < h.length - game.hi[s]; i++) {
        if (this.val(game, s, h[i]) === x) ids.add(h[i].id); else break;
      }
      for (let i = h.length - 1 - game.hi[s]; i >= game.lo[s]; i--) {
        if (this.val(game, s, h[i]) === x) ids.add(h[i].id); else break;
      }
    }
    for (const m of game.mid) if (m.card && !m.revealed && this.val(game, -1, m.card) === x) ids.add(m.card.id);
    return ids.size;
  }

  // ----- decision -----
  choose(game) {
    const acts = game.actions();
    if (!acts.length) return null;
    if (this.p.random > 0 && this.rng() < this.p.random) return acts[Math.floor(this.rng() * acts.length)];
    const u = this.unseen(game);
    const target = game.turn.target;
    const vals = acts.map((a) => this.actionValue(game, a));
    const pick = (arr) => arr[Math.floor(this.rng() * arr.length)];

    if (target != null) {
      // 1) a known match
      const matches = acts.filter((a, i) => vals[i] === target);
      if (matches.length) return pick(matches);
      // 2) best gamble among unknown cards
      let best = -1, bestP = -1;
      acts.forEach((a, i) => {
        if (vals[i] != null) return;
        const p = this.dist(game, a, u)[target] + (a.kind === 'mid' ? 0.0005 : 0);
        if (p > bestP) { bestP = p; best = i; }
      });
      if (best >= 0) return acts[best];
      // 3) nothing can match: end the turn leaking as little as possible
      const safe = acts.filter((a) => !(a.kind === 'hand' && a.seat === this.seat));
      return pick(safe.length ? safe : acts);
    }

    // ---- first reveal of the turn ----
    // guaranteed trio?
    for (let x = 1; x <= NUMBERS; x++) {
      if (u[x] === 0 && this.reachable(game, x) >= 3) {
        const a = acts.filter((aa, i) => vals[i] === x);
        if (a.length) return pick(a);
      }
    }
    const unk = [];
    acts.forEach((a, i) => { if (vals[i] == null) unk.push(a); });
    const unknownLeft = Math.max(1, unk.length);
    let best = null, bestScore = -1;
    for (const a of unk) {
      const d = this.dist(game, a, u);
      let score = 0;
      for (let x = 1; x <= NUMBERS; x++) {
        if (d[x] === 0) continue;
        const K = this.reachable(game, x);
        const rest = u[x] - 1; // copies still unlocated after this one
        let r;
        if (K >= 2) r = 1;
        else if (K === 1) r = Math.min(1, Math.max(0, rest + 0) / unknownLeft) ;
        else r = (Math.max(0, rest) / unknownLeft) * (Math.max(0, rest - 1) / unknownLeft);
        score += d[x] * r;
      }
      score += a.kind === 'mid' ? 0.002 : 0; // revealing the middle leaks nothing about anyone's hand
      score += this.rng() * 0.0015;
      if (score > bestScore) { bestScore = score; best = a; }
    }
    if (best) return best;
    // everything is known: start with the least revealing known card
    const nonOwn = acts.filter((a) => !(a.kind === 'hand' && a.seat === this.seat));
    return pick(nonOwn.length ? nonOwn : acts);
  }

  // ----- team swaps -----
  /** which of my cards do I hand to my partner (or null to skip) */
  chooseSwap(game) {
    if (this.rng() > this.p.swap) return null;
    const h = game.hands[this.seat];
    if (!h.length) return null;
    const count = {};
    for (const c of h) count[c.value] = (count[c.value] || 0) + 1;
    const singles = h.filter((c) => count[c.value] === 1);
    const pool = singles.length ? singles : h.filter((c) => count[c.value] < 3);
    const choice = (pool.length ? pool : h)[Math.floor(this.rng() * (pool.length ? pool : h).length)];
    return choice.id;
  }
}

/** Which numbers do I hold as a pair? (used by the UI to hint partner-swap picks) */
export function pairs(hand) {
  const c = {};
  for (const x of hand) c[x.value] = (c[x.value] || 0) + 1;
  return Object.keys(c).filter((k) => c[k] >= 2).map(Number);
}
