// Touch Three - rules engine (pure logic, no DOM). Used by the UI and by the node test-suite.
//
// 36 cards: three each of 1..12. Reveal the LOWEST or HIGHEST card of any hand (yours included)
// or any card in the middle. Match three of a kind to win a trio. Simple mode: 3 trios.
// Spicy mode: two "connected" trios. Holding the 7 trio always wins. Team mode (4 or 6 players)
// pairs opposite seats, deals everything out, and lets partners swap cards.

export const NUMBERS = 12;
export const SEVEN = 7;

// Each number is connected to two others (shown in the bottom corners of a card in spicy mode).
// The rule sheet only fixes 2<->5 and 2<->9; the rest forms one 12-cycle containing those links.
export const LINKS = {
  1: [10, 6], 2: [5, 9], 3: [4, 11], 4: [12, 3], 5: [8, 2], 6: [1, 8],
  7: [11, 10], 8: [6, 5], 9: [2, 12], 10: [7, 1], 11: [3, 7], 12: [9, 4],
};

export const DEAL = { 3: { hand: 9, mid: 9 }, 4: { hand: 7, mid: 8 }, 5: { hand: 6, mid: 6 }, 6: { hand: 5, mid: 6 } };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function connected(a, b) {
  return LINKS[a] && LINKS[a].includes(b);
}

export class Game {
  /**
   * @param {{players:number, mode:'simple'|'spicy', team:boolean, rng?:()=>number, seed?:number, first?:number}} o
   */
  constructor(o) {
    this.n = o.players;
    if (this.n < 3 || this.n > 6) throw new Error('3-6 players');
    this.mode = o.mode === 'spicy' ? 'spicy' : 'simple';
    this.team = !!o.team;
    if (this.team && this.n !== 4 && this.n !== 6) throw new Error('team needs 4 or 6');
    this.rng = o.rng || (o.seed != null ? mulberry32(o.seed) : Math.random);
    this.teamCount = this.team ? this.n / 2 : this.n;
    this.listeners = [];
    this.over = false;
    this.winner = null; // team index
    this.winReason = null;
    this.turnCount = 0;
    this.turn = { revealed: [], target: null, status: 'idle' };
    this.trios = Array.from({ length: this.teamCount }, () => []);
    this.pendingSwaps = []; // team ids still allowed to swap
    this.deal();
    this.current = o.first != null ? o.first : Math.floor(this.rng() * this.n);
    this.startSwap = this.team;
    if (this.team) this.pendingSwaps = Array.from({ length: this.teamCount }, (_, i) => i);
  }

  // ---- setup ---------------------------------------------------------------
  deal() {
    const deck = [];
    let id = 0;
    for (let v = 1; v <= NUMBERS; v++) for (let k = 0; k < 3; k++) deck.push({ id: id++, value: v });
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const per = this.team ? 36 / this.n : DEAL[this.n].hand;
    this.hands = [];
    for (let s = 0; s < this.n; s++) this.hands.push(deck.splice(0, per).sort(cmp));
    this.mid = deck.map((c) => ({ card: c, revealed: false })); // empty in team mode
    this.lo = new Array(this.n).fill(0);
    this.hi = new Array(this.n).fill(0);
  }

  // ---- queries -------------------------------------------------------------
  teamOf(seat) { return this.team ? seat % (this.n / 2) : seat; }
  partnerOf(seat) { return this.team ? (seat + this.n / 2) % this.n : -1; }
  seatsOfTeam(t) { return this.team ? [t, t + this.n / 2] : [t]; }
  avail(s) { return this.hands[s].length - this.lo[s] - this.hi[s]; }
  midLeft() { return this.mid.filter((m) => m.card).length; }

  /** every legal reveal for the current player */
  actions() {
    if (this.over || this.turn.status === 'mismatch' || this.turn.status === 'trio') return [];
    const out = [];
    for (let s = 0; s < this.n; s++) {
      const a = this.avail(s);
      if (a <= 0) continue;
      out.push({ kind: 'hand', seat: s, side: 'low', single: a === 1 });
      if (a > 1) out.push({ kind: 'hand', seat: s, side: 'high', single: false });
    }
    this.mid.forEach((m, i) => { if (m.card && !m.revealed) out.push({ kind: 'mid', slot: i }); });
    return out;
  }

  cardAt(action) {
    if (action.kind === 'mid') {
      const m = this.mid[action.slot];
      return m && m.card && !m.revealed ? m.card : null;
    }
    const s = action.seat;
    if (this.avail(s) <= 0) return null;
    const idx = action.side === 'high' ? this.hands[s].length - 1 - this.hi[s] : this.lo[s];
    return this.hands[s][idx];
  }

  /** index of the card (in hands[seat]) that an action would reveal */
  handIndex(action) {
    return action.side === 'high' ? this.hands[action.seat].length - 1 - this.hi[action.seat] : this.lo[action.seat];
  }

  hasSeven(team) { return this.trios[team].some((t) => t.value === SEVEN); }

  checkWin(team) {
    const vals = this.trios[team].map((t) => t.value);
    if (vals.includes(SEVEN)) return 'seven';
    if (this.mode === 'simple') return vals.length >= 3 ? 'three' : null;
    for (let i = 0; i < vals.length; i++) for (let j = i + 1; j < vals.length; j++) if (connected(vals[i], vals[j])) return 'connected';
    return null;
  }

  /** For HUD: how close is a team to winning? */
  progress(team) {
    const vals = this.trios[team].map((t) => t.value);
    if (this.mode === 'simple') return { have: Math.min(vals.length, 3), need: 3 };
    let best = vals.length ? 1 : 0;
    for (let i = 0; i < vals.length; i++) for (let j = i + 1; j < vals.length; j++) if (connected(vals[i], vals[j])) best = 2;
    return { have: best, need: 2 };
  }

  on(fn) { this.listeners.push(fn); }
  emit(e) { e.turn = this.turnCount; for (const f of this.listeners) f(e, this); }

  // ---- play -----------------------------------------------------------------
  /** Reveal a card. Returns {ok, status:'continue'|'mismatch'|'trio', card, action} */
  reveal(action) {
    if (this.over || this.pendingSwaps.length) return { ok: false, reason: 'busy' };
    if (this.turn.status === 'mismatch' || this.turn.status === 'trio') return { ok: false, reason: 'resolving' };
    const card = this.cardAt(action);
    if (!card) return { ok: false, reason: 'illegal' };
    if (action.kind === 'hand') {
      if (action.side === 'high') this.hi[action.seat]++; else this.lo[action.seat]++;
    } else this.mid[action.slot].revealed = true;
    const entry = { card, action: { ...action }, by: this.current };
    this.turn.revealed.push(entry);
    let status = 'continue';
    if (this.turn.target == null) this.turn.target = card.value;
    else if (card.value !== this.turn.target) status = 'mismatch';
    else if (this.turn.revealed.length === 3) status = 'trio';
    this.turn.status = status === 'continue' ? 'open' : status;
    this.emit({ t: 'reveal', seat: this.current, action: entry.action, card: { ...card }, status });
    return { ok: true, status, card, action: entry.action, index: this.turn.revealed.length - 1 };
  }

  /** Apply the outcome of a finished turn (return cards / award trio) and pass the turn on. */
  finish() {
    const st = this.turn.status;
    const seat = this.current;
    let result = { type: st, seat };
    if (st === 'mismatch') {
      this.emit({ t: 'mismatch', seat, cards: this.turn.revealed.map((r) => ({ ...r.card })) });
    } else if (st === 'trio') {
      const cards = this.turn.revealed.map((r) => r.card);
      const ids = new Set(cards.map((c) => c.id));
      for (let s = 0; s < this.n; s++) {
        if (this.lo[s] + this.hi[s] > 0) this.hands[s] = this.hands[s].filter((c) => !ids.has(c.id));
      }
      this.mid.forEach((m) => { if (m.card && ids.has(m.card.id)) m.card = null; });
      const team = this.teamOf(seat);
      const trio = { value: this.turn.target, cards: cards.map((c) => ({ ...c })), by: seat };
      this.trios[team].push(trio);
      result = { type: 'trio', seat, team, value: trio.value, trio };
      const why = this.checkWin(team);
      this.emit({ t: 'trio', seat, team, value: trio.value, ids: [...ids] });
      if (why) {
        this.over = true;
        this.winner = team;
        this.winReason = why;
        result.win = { team, reason: why };
        this.emit({ t: 'win', team, reason: why });
      } else if (this.team) {
        this.pendingSwaps = Array.from({ length: this.teamCount }, (_, i) => i).filter((i) => i !== team);
        this.startSwap = false;
      }
    }
    this.lo.fill(0);
    this.hi.fill(0);
    this.mid.forEach((m) => { m.revealed = false; });
    this.turn = { revealed: [], target: null, status: 'idle' };
    if (!this.over) { this.current = (this.current + 1) % this.n; this.turnCount++; }
    return result;
  }

  // ---- team swaps -------------------------------------------------------------
  swapsPending() { return this.pendingSwaps.length > 0; }

  /** partners swap one card each (cardIdA from seat a's hand, cardIdB from partner b's hand). Either may be null = no swap. */
  swap(team, cardIdA, cardIdB) {
    const [a, b] = this.seatsOfTeam(team);
    this.pendingSwaps = this.pendingSwaps.filter((t) => t !== team);
    if (this.pendingSwaps.length === 0) this.startSwap = false;
    if (cardIdA == null || cardIdB == null) {
      this.emit({ t: 'swap', team, a, b, did: false });
      return { did: false };
    }
    const ia = this.hands[a].findIndex((c) => c.id === cardIdA);
    const ib = this.hands[b].findIndex((c) => c.id === cardIdB);
    if (ia < 0 || ib < 0) return { did: false };
    const ca = this.hands[a][ia];
    const cb = this.hands[b][ib];
    this.hands[a][ia] = cb;
    this.hands[b][ib] = ca;
    this.hands[a].sort(cmp);
    this.hands[b].sort(cmp);
    this.emit({ t: 'swap', team, a, b, did: true, ids: [ca.id, cb.id] });
    return { did: true, gaveA: ca, gaveB: cb };
  }
}

export function cmp(x, y) { return x.value - y.value || x.id - y.id; }
