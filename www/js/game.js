// The game screen: renders the table, runs turns (human input + computer players), animations & sound.
import { Game, mulberry32, SEVEN, LINKS } from './engine.js';
import { Brain } from './ai.js';
import { Theme } from './theme.js';
import { Store, recordGame } from './storage.js';
import { Audio, haptic } from './audio.js';
import { FX } from './fx.js';
import { h, sleep, tap, cardEl, tchip, avatarEl, youAvatar, modal, closeModals, toast, flyTo, flyFrom, reducedMotion } from './ui.js';

const TEAM_COLORS = ['#ffcf33', '#5ec8ff', '#ff5ea8'];
const SPEED = { slow: 1.5, normal: 1, fast: 0.55 };
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>';
const ICON_LOG = '<svg viewBox="0 0 24 24"><path d="M5 6h14M5 12h14M5 18h9"/></svg>';
const CHATTER_OK = ['Trio!', 'Got it!', 'Yes!', 'Easy!', 'Boom!'];
const CHATTER_BAD = ['Oh no!', 'Oops!', 'Aw…', 'Hmm…', 'So close!'];

export class GameScreen {
  constructor(root, nav) {
    this.root = root;
    this.nav = nav;
    this.tok = 0;
    this.picking = false;
    this.paused = false;
    window.addEventListener('resize', () => { if (this.g && this.root.classList.contains('on')) { this.layout(); this.render(); } });
  }

  // ------------------------------------------------------------------ setup
  start(cfg) {
    this.cfg = { ...cfg };
    const tok = ++this.tok;
    const seed = (Math.random() * 2 ** 32) >>> 0;
    const rng = mulberry32(seed);
    const n = cfg.players;
    this.g = new Game({ players: n, mode: cfg.mode, team: cfg.team, rng, first: Math.floor(rng() * n) });
    const g = this.g;
    document.body.classList.toggle('spicy', cfg.mode === 'spicy');

    // seats: 0 = human; avatars for the rest drawn without repeats
    const ids = [...Array(Theme.avatarCount()).keys()];
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    this.seats = [{ human: true, name: (Store.s.name || 'You').slice(0, 12), av: null }];
    for (let s = 1; s < n; s++) this.seats.push({ human: false, ...Theme.avatar(ids[(s - 1) % ids.length]), brainSeed: seed + s });
    this.brains = this.seats.map((st, s) => (st.human ? null : new Brain(s, cfg.level, rng)));
    this.mem = new Brain(0, 'hard', rng); // what the human has seen (memory aid)
    this.history = [];
    this.stat = { myTrios: 0 };
    this.myTeam = g.teamOf(0);
    g.on((e) => this.onEvent(e));

    this.build();
    this.layout();
    this.render();
    this.run(tok);
  }

  stop() { this.tok++; this.picking = false; this.pickRes = null; this.paused = false; FX.clear(); closeModals(); }

  onEvent(e) {
    this.brains.forEach((b) => b && b.observe(e, this.g));
    this.mem.observe(e, this.g);
    if (e.t === 'trio' && this.g.teamOf(e.seat) === this.myTeam) this.stat.myTrios++;
  }

  // ------------------------------------------------------------------ DOM
  build() {
    const r = this.root;
    r.innerHTML = '';
    r.append(h('div', { class: 'bg table' }));
    const el = this.el = {};
    el.top = h('div', { class: 'g-top' });
    el.opps = h('div', { class: 'opps' });
    el.tray = h('div', { class: 'tray' });
    el.mid = h('div', { class: 'mid' });
    el.status = h('div', { class: 'status' });
    el.center = h('div', { class: 'center' }, el.tray, el.status, el.mid);
    el.meRow = h('div', { class: 'me-row' });
    el.hand = h('div', { class: 'hand' });
    el.me = h('div', { class: 'me' }, el.meRow, el.hand);
    r.append(h('div', { class: 'g' }, el.top, el.opps, el.center, el.me));
    // delegated input
    r.addEventListener('click', (e) => this.onClick(e));
  }

  layout() {
    const W = this.root.clientWidth, H = this.root.clientHeight;
    const clamp = (a, v, b) => Math.max(a, Math.min(b, v));
    const opp = this.g.n - 1;
    this.root.style.setProperty('--hw', clamp(40, Math.min(W * 0.16, H * 0.078), 64) + 'px');
    this.root.style.setProperty('--tw', clamp(40, Math.min(W * 0.15, H * 0.085), 62) + 'px');
    this.root.style.setProperty('--mw', clamp(30, Math.min(W * 0.115, H * 0.06), 50) + 'px');
    this.el.opps.style.setProperty('--oc', opp >= 5 ? 3 : 2);
  }

  teamColor(seat) { return this.g.team ? TEAM_COLORS[this.g.teamOf(seat) % 3] : null; }
  name(seat) { return seat === 0 ? this.seats[0].name : this.seats[seat].name; }
  isMine(seat) { return this.g.teamOf(seat) === this.myTeam; }

  render() {
    if (!this.g) return;
    this.renderTop();
    this.renderOpps();
    this.renderCenter();
    this.renderMe();
  }

  renderTop() {
    const g = this.g, t = this.el.top;
    t.innerHTML = '';
    const p = g.progress(this.myTeam);
    const pips = h('div', { class: 'pips' });
    for (let i = 0; i < p.need; i++) pips.append(h('i', { class: 'pip' + (i < p.have ? ' on' : '') }));
    const goalTxt = g.mode === 'simple' ? 'Any 3 trios' : '2 linked trios';
    t.append(
      tap(h('button', { class: 'icon-btn', 'aria-label': 'Pause', html: ICON_PAUSE }), () => this.pause()),
      h('div', { class: 'goal' }, g.team ? h('span', { class: 'md' }, 'TEAM') : null, h('span', null, goalTxt), pips, h('span', { class: 'md' }, 'or 7★')),
      tap(h('button', { class: 'icon-btn', 'aria-label': 'Recent turns', html: ICON_LOG }), () => this.showHistory()),
    );
  }

  trioChips(team, newVal) {
    const wrap = h('div', { class: 'tchips' });
    const list = this.g.trios[team];
    if (!list.length) wrap.append(h('span', { class: 'none' }, 'no trios'));
    list.forEach((t) => wrap.append(tchip(t.value, t.value === newVal ? ' new' : '')));
    return wrap;
  }

  renderOpps() {
    const g = this.g, box = this.el.opps;
    box.innerHTML = '';
    const live = this.picking;
    for (let s = 1; s < g.n; s++) {
      const st = this.seats[s];
      const team = g.teamOf(s);
      const av = avatarEl(st, 44);
      const tc = this.teamColor(s);
      if (tc) { av.classList.add('ring'); av.style.setProperty('--tc', tc); }
      const nameEl = h('div', { class: 'opp-name' }, st.name, g.team && g.partnerOf(0) === s ? h('span', { class: 'tag' }, 'Partner') : null);
      const tile = h('div', { class: 'opp' + (g.current === s && !g.over ? ' turn' : '') + (g.team && this.isMine(s) ? ' team-mine' : '') + (g.avail(s) <= 0 ? ' empty' : '') + (live && g.avail(s) > 0 ? ' live' : ''), 'data-seat': s },
        h('div', { class: 'opp-head' }, av, h('div', { class: 'opp-info' }, nameEl, this.trioChips(team))));
      const chips = h('div', { class: 'hchips' });
      const hand = g.hands[s];
      hand.forEach((c, i) => {
        const out = i < g.lo[s] || i >= hand.length - g.hi[s];
        const kv = Store.s.memoryAid ? this.mem.known.get(c.id) : null;
        const ch = h('div', { class: 'chip' + (out ? ' out' : '') + (kv != null && !out ? ' known' + (Theme.cardDark(kv) ? ' dark' : '') : ''), 'data-i': i }, kv != null && !out ? kv : null);
        if (kv != null) ch.style.setProperty('--c', Theme.cardColor(kv));
        chips.append(ch);
      });
      const wrap = h('div', { class: 'hwrap' }, chips);
      wrap.append(h('div', { class: 'hz lo', 'data-act': 'hand', 'data-seat': s, 'data-side': 'low' }), h('div', { class: 'hz hi', 'data-act': 'hand', 'data-seat': s, 'data-side': 'high' }));
      tile.append(wrap, h('div', { class: 'hcap' }, h('span', null, '◀ LOWEST'), h('span', null, 'HIGHEST ▶')));
      if (live && g.avail(s) > 0) this.markPick(chips, s);
      box.append(tile);
    }
  }

  markPick(chips, s) {
    const g = this.g, kids = [...chips.children];
    const lo = kids[g.lo[s]], hi = kids[kids.length - 1 - g.hi[s]];
    if (lo) lo.classList.add('pick');
    if (hi) hi.classList.add('pick');
  }

  fromLabel(entry) {
    return entry.action.kind === 'mid' ? 'Middle' : (entry.action.seat === 0 ? 'Yours' : this.name(entry.action.seat));
  }

  renderCenter() {
    const g = this.g;
    // tray
    const tray = this.el.tray;
    tray.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const e = g.turn.revealed[i];
      const slot = h('div', { class: 'tslot', 'data-k': i }, e ? null : String(i + 1));
      if (e) {
        const c = cardEl(e.card.value);
        c.dataset.k = i;
        if (g.turn.status === 'mismatch' && (i === g.turn.revealed.length - 1)) c.classList.add('shake');
        if (g.turn.status === 'trio') c.classList.add('glow');
        slot.append(c, h('span', { class: 'from' }, this.fromLabel(e)));
        slot.style.borderColor = 'transparent'; slot.style.background = 'none';
      }
      tray.append(slot);
    }
    // middle
    const mid = this.el.mid;
    mid.innerHTML = '';
    const cells = g.mid.length;
    if (cells) {
      const perRow = Math.ceil(cells / 2);
      for (let r = 0; r < 2; r++) {
        const row = h('div', { class: 'mrow' });
        for (let i = r * perRow; i < Math.min(cells, (r + 1) * perRow); i++) {
          const m = g.mid[i];
          const cell = h('div', { class: 'mcell' + (m.card && !m.revealed && this.picking ? ' live' : '') + (!m.card ? ' gone' : ''), 'data-act': 'mid', 'data-slot': i });
          if (m.card) {
            const c = cardEl(null, { back: true });
            if (m.revealed) { c.classList.add('ghost'); }
            cell.append(c);
            const kv = Store.s.memoryAid && !m.revealed ? this.mem.known.get(m.card.id) : null;
            if (kv != null) cell.append(h('span', { class: 'kv' + (Theme.cardDark(kv) ? ' dark' : ''), style: { '--c': Theme.cardColor(kv) } }, kv));
          }
          row.append(cell);
        }
        mid.append(row);
      }
    }
    mid.style.display = cells ? '' : 'none';
    this.renderStatus();
  }

  setStatus(text, you = false) { this.statusText = text; this.statusYou = you; this.renderStatus(); }
  renderStatus() {
    const s = this.el.status;
    s.textContent = this.statusText || '';
    s.classList.toggle('you', !!this.statusYou);
    s.style.visibility = this.statusText ? 'visible' : 'hidden';
  }

  renderMe() {
    const g = this.g;
    const row = this.el.meRow;
    row.innerHTML = '';
    const av = youAvatar(this.seats[0].name, 32);
    const tc = this.teamColor(0);
    if (tc) { av.classList.add('ring'); av.style.setProperty('--tc', tc); }
    const turn = g.current === 0 && !g.over;
    row.append(av, h('div', { class: 'opp-info' }, h('div', { class: 'me-name opp-name' }, this.seats[0].name, turn ? h('span', { class: 'tag' }, 'Your turn') : null, g.team ? h('span', { class: 'tag', style: { background: '#fff' } }, 'Team') : null), this.trioChips(this.myTeam)));
    // hand
    const hand = this.el.hand;
    hand.innerHTML = '';
    hand.classList.toggle('live', this.picking && g.avail(0) > 0);
    const cards = g.hands[0];
    const n = cards.length;
    const hw = parseFloat(getComputedStyle(this.root).getPropertyValue('--hw')) || 60;
    const cw = hand.clientWidth || this.root.clientWidth - 20;
    const step = n > 1 ? Math.min(hw * 0.82, (cw - hw) / (n - 1)) : 0;
    const x0 = (cw - (step * (n - 1) + hw)) / 2;
    const loI = g.lo[0], hiI = n - 1 - g.hi[0];
    cards.forEach((c, i) => {
      const out = i < g.lo[0] || i > hiI;
      const el = cardEl(c.value);
      el.style.left = x0 + i * step + 'px';
      el.style.zIndex = i;
      el.dataset.i = i;
      const isEnd = !out && (i === loI || i === hiI);
      el.classList.toggle('end', isEnd && this.picking);
      if (out) el.classList.add('out');
      else if (!isEnd && this.picking) el.classList.add('locked');
      if (out) el.dataset.out = '1';
      hand.append(el);
    });
    if (this.picking && n && g.avail(0) > 0) {
      const lo = hand.children[loI], hi = hand.children[hiI];
      const lab = (t, el) => h('span', { class: 'lab', style: { left: el.offsetLeft + 'px' } }, t);
      if (loI !== hiI) { hand.append(lab('LOW', lo)); const l2 = lab('HIGH', hi); l2.style.left = hi.offsetLeft + hw - 30 + 'px'; hand.append(l2); }
    }
    if (!n) hand.append(h('div', { class: 'status', style: { margin: '30px auto 0', position: 'static', width: 'fit-content' } }, 'No cards left — use the others!'));
  }

  // ------------------------------------------------------------------ input
  onClick(e) {
    if (!this.picking) { const c = e.target.closest('.hand .card'); if (c && !this.g.over && this.g.current !== 0) toast('Wait for your turn'); return; }
    const t = e.target.closest('[data-act], .hand .card');
    if (!t) return;
    const g = this.g;
    Audio.unlock();
    if (t.dataset.act === 'hand') {
      const seat = +t.dataset.seat;
      if (g.avail(seat) <= 0) return;
      this.pick({ kind: 'hand', seat, side: g.avail(seat) === 1 ? 'low' : t.dataset.side });
    } else if (t.dataset.act === 'mid') {
      const slot = +t.dataset.slot;
      const m = g.mid[slot];
      if (m && m.card && !m.revealed) this.pick({ kind: 'mid', slot });
    } else if (t.classList.contains('card')) {
      const i = +t.dataset.i, n = g.hands[0].length;
      if (t.dataset.out) return;
      const loI = g.lo[0], hiI = n - 1 - g.hi[0];
      if (i === loI) this.pick({ kind: 'hand', seat: 0, side: 'low' });
      else if (i === hiI) this.pick({ kind: 'hand', seat: 0, side: 'high' });
      else { haptic('error'); t.classList.add('shake'); setTimeout(() => t.classList.remove('shake'), 500); toast('Only your lowest or highest card can be revealed'); }
    }
  }

  pick(action) {
    if (!this.picking || !this.pickRes) return;
    const ok = this.g.actions().some((a) => a.kind === action.kind && a.seat === action.seat && a.side === action.side && a.slot === action.slot);
    if (!ok) return;
    this.picking = false;
    const res = this.pickRes; this.pickRes = null;
    res(action);
  }

  waitPick() {
    this.picking = true;
    this.render();
    return new Promise((res) => { this.pickRes = res; });
  }

  // ------------------------------------------------------------------ flow
  get T() { return SPEED[Store.s.speed] || 1; }
  get anim() { return !reducedMotion(Store); }

  async run(tok) {
    const g = this.g;
    await sleep(350);
    if (tok !== this.tok) return;
    await this.swapPhase(tok, true);
    if (tok !== this.tok) return;
    toast(g.current === 0 ? 'You go first!' : `${this.name(g.current)} goes first`);
    while (!g.over && tok === this.tok) {
      const seat = g.current;
      this.render();
      if (seat === 0) await this.humanTurn(tok); else await this.aiTurn(seat, tok);
      if (tok !== this.tok) return;
      if (g.over) break;
      await this.swapPhase(tok, false);
    }
    if (tok === this.tok && g.over) await this.endGame(tok);
  }

  needText(who) {
    const t = this.g.turn;
    if (t.target == null) return null;
    const need = 3 - t.revealed.length;
    return `${who} needs ${need} more ${t.target}${need > 1 ? '’s' : ''}`;
  }

  async humanTurn(tok) {
    const g = this.g;
    Audio.play('turn'); haptic('medium');
    this.setStatus(g.avail(0) ? 'Your turn! Reveal a lowest or highest card, or flip a middle card' : 'Your turn! Reveal from the others', true);
    for (;;) {
      const action = await this.waitPick();
      if (tok !== this.tok) return;
      this.render();
      const r = await this.doReveal(action, tok);
      if (tok !== this.tok) return;
      if (!r.ok) continue;
      if (r.status !== 'continue') { await this.resolve(r, tok); return; }
      this.setStatus(`Find ${3 - g.turn.revealed.length} more ${g.turn.target}${3 - g.turn.revealed.length > 1 ? '’s' : ''}!`, true);
    }
  }

  async aiTurn(seat, tok) {
    const g = this.g, b = this.brains[seat];
    b.startTurn();
    this.setStatus(`${this.name(seat)} is thinking…`);
    this.render();
    await sleep(500 * this.T);
    if (tok !== this.tok) return;
    for (;;) {
      await this.gate();
      if (tok !== this.tok) return;
      const a = b.choose(g);
      const r = await this.doReveal(a, tok);
      if (tok !== this.tok) return;
      if (!r.ok) { toast('Skipped'); g.finish(); return; }
      if (r.status !== 'continue') { await this.resolve(r, tok); return; }
      this.setStatus(this.needText(this.name(seat)));
      await sleep(520 * this.T);
      if (tok !== this.tok) return;
    }
  }

  srcEl(action) {
    const g = this.g;
    if (action.kind === 'mid') return this.el.mid.querySelector(`[data-slot="${action.slot}"]`);
    const idx = g.handIndex(action);
    if (action.seat === 0) return this.el.hand.querySelector(`.card[data-i="${idx}"]`);
    return this.el.opps.querySelector(`.opp[data-seat="${action.seat}"] .chip[data-i="${idx}"]`);
  }

  async gate() { while (this.paused) await sleep(120); }

  async doReveal(action, tok) {
    await this.gate();
    const g = this.g;
    const src = this.srcEl(action);
    const from = src ? src.getBoundingClientRect() : null;
    const r = g.reveal(action);
    if (!r.ok) return r;
    Audio.play('flip');
    Audio.play('note_' + r.card.value, { delay: 0.06 });
    haptic('light');
    this.render();
    const slot = this.el.tray.querySelector(`.tslot[data-k="${r.index}"] .card`);
    if (slot) {
      slot.classList.add('flip');
      if (from && this.anim) await flyFrom(slot, from, { dur: 380 * Math.max(0.6, this.T) });
    }
    if (r.status === 'continue') await sleep(220 * this.T);
    return r;
  }

  holdFor(ms) {
    return new Promise((res) => {
      const t0 = performance.now();
      const done = () => { clearTimeout(tm); this.root.removeEventListener('pointerdown', skip, true); res(); };
      const skip = () => { if (performance.now() - t0 > 450) done(); };
      const tm = setTimeout(done, ms);
      this.root.addEventListener('pointerdown', skip, true);
    });
  }

  banner(text, cls) {
    const b = h('div', { class: 'banner ' + cls }, text);
    this.el.tray.append(b);
    setTimeout(() => b.remove(), 1400);
  }

  chatter(seat, ok) {
    const tile = this.el.opps.querySelector(`.opp[data-seat="${seat}"]`);
    if (!tile) return;
    const list = ok ? CHATTER_OK : CHATTER_BAD;
    const s = h('div', { class: 'speech' }, list[Math.floor(Math.random() * list.length)]);
    tile.append(s);
    setTimeout(() => s.remove(), 1500);
  }

  async resolve(r, tok) {
    await this.gate();
    const g = this.g;
    const seat = g.current;
    const entries = g.turn.revealed.slice();
    const isAI = seat !== 0;
    const voice = isAI ? this.seats[seat].voice : null;
    if (r.status === 'mismatch') {
      Audio.play('mismatch'); haptic('error');
      if (isAI && Math.random() < 0.6) { Audio.voice(voice, 'ohno', 0.8); this.chatter(seat, false); }
      this.setStatus(seat === 0 ? 'Not a match — remember those cards!' : 'Not a match — remember those cards!');
      this.banner('Not a match!', 'bad');
      await this.holdFor(1700 * this.T);
      await this.gate();
      if (tok !== this.tok) return;
      // fly cards back to where they came from
      if (this.anim) {
        const fl = [];
        this.el.tray.querySelectorAll('.tslot .card').forEach((c, i) => {
          const e = entries[i];
          if (!e) return;
          const dst = this.srcEl(e.action);
          if (dst) fl.push(flyTo(c, dst.getBoundingClientRect(), { dur: 380 * Math.max(0.6, this.T), delay: i * 60 }));
          c.style.visibility = 'hidden';
        });
        await Promise.all(fl);
      }
      g.finish();
      this.history.push({ seat, entries, ok: false });
    } else if (r.status === 'trio') {
      const value = g.turn.target;
      const seven = value === SEVEN;
      Audio.play(seven ? 'seven' : 'trio'); haptic('success');
      if (isAI) { Audio.voice(voice, 'yes', 0.85); this.chatter(seat, true); }
      this.setStatus(seat === 0 ? `Trio of ${value}s — yours!` : `${this.name(seat)} found the trio of ${value}s!`, seat === 0);
      this.banner(seven ? '7 TRIO!' : 'TRIO!', 'good');
      const rect = this.el.tray.getBoundingClientRect();
      FX.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, { n: seven ? 90 : 50, gold: seven, power: seven ? 10 : 7 });
      await this.holdFor((seven ? 1900 : 1400) * this.T);
      await this.gate();
      if (tok !== this.tok) return;
      if (this.anim) {
        const dstEl = seat === 0 ? this.el.meRow : this.el.opps.querySelector(`.opp[data-seat="${seat}"] .tchips`);
        const fl = [];
        this.el.tray.querySelectorAll('.tslot .card').forEach((c, i) => {
          if (dstEl) fl.push(flyTo(c, dstEl.getBoundingClientRect(), { dur: 520 * Math.max(0.6, this.T), delay: i * 70, fade: true, scaleEnd: 0.25 }));
          c.style.visibility = 'hidden';
        });
        await Promise.all(fl);
      }
      const res = g.finish();
      this.history.push({ seat, entries, ok: true, value });
      this.lastNew = value;
      this.render();
      if (res.win) return;
    }
    this.render();
    await sleep(120);
  }

  // ------------------------------------------------------------------ team swaps
  async swapPhase(tok, initial) {
    const g = this.g;
    if (!g.team) return;
    while (g.swapsPending() && tok === this.tok) {
      const t = g.pendingSwaps[0];
      const [a, b] = g.seatsOfTeam(t);
      if (t === this.myTeam) await this.humanSwap(tok, initial);
      else {
        const ca = this.brains[a].chooseSwap(g), cb = this.brains[b].chooseSwap(g);
        const did = ca != null && cb != null;
        g.swap(t, did ? ca : null, did ? cb : null);
        if (did) { Audio.play('swap'); toast(`${this.name(a)} & ${this.name(b)} swapped a card`); }
        await sleep(350 * this.T);
      }
    }
    this.render();
  }

  async humanSwap(tok, initial) {
    const g = this.g;
    const partner = g.partnerOf(0);
    const pb = this.brains[partner];
    let chosen = null;
    await new Promise((resolve) => {
      const grid = h('div', { class: 'swap-hand' });
      g.hands[0].forEach((c) => {
        const el = cardEl(c.value);
        el.addEventListener('click', () => { Audio.play('select'); haptic('light'); chosen = c.id; [...grid.children].forEach((k) => k.classList.remove('sel')); el.classList.add('sel'); go.disabled = false; });
        grid.append(el);
      });
      const go = tap(h('button', { class: 'btn', disabled: true }, 'Swap this card'), () => { m.close(); resolve('swap'); });
      const skip = tap(h('button', { class: 'btn ghost sm' }, 'Keep my cards'), () => { m.close(); resolve('skip'); });
      const intro = initial ? `Sort your hand, then secretly pass <b>one card</b> to your partner <b>${this.name(partner)}</b> — and get one back.` : `Your opponents scored! You and <b>${this.name(partner)}</b> may swap one card.`;
      const m = modal({ title: initial ? 'Swap with partner' : 'Swap?', body: h('div', null, h('p', { html: intro }), grid, h('div', { class: 'btns' }, go, skip)), dismiss: false });
    }).then(async (what) => {
      if (what === 'swap' && chosen != null) {
        const pc = pb.chooseSwap(g);
        if (pc == null) { g.swap(this.myTeam, null, null); toast(`${this.name(partner)} kept their cards`); return; }
        const gotCard = g.hands[partner].find((c) => c.id === pc);
        g.swap(this.myTeam, chosen, pc);
        Audio.play('swap'); haptic('medium');
        await new Promise((res) => {
          const m2 = modal({ title: 'You received', body: h('div', { style: { display: 'grid', placeItems: 'center', margin: '8px 0 6px' } }, cardEl(gotCard.value, { w: 90 })), buttons: [{ label: 'Nice!', cls: '', onClick: res }], dismiss: false });
        });
      } else g.swap(this.myTeam, null, null);
    });
    this.render();
  }

  // ------------------------------------------------------------------ menus
  pause() {
    if (!this.g || this.g.over || this.pauseOpen) return;
    this.pauseOpen = true;
    this.paused = true;
    const resume = () => { this.pauseOpen = false; this.paused = false; };
    // buttons marked `keep` leave the game paused and hand control to another view
    const away = (fn) => () => { this.pauseOpen = false; fn(); };
    const again = () => this.pause();
    modal({ title: 'Paused', body: null, dismiss: true, onClose: resume, buttons: [
      { label: 'Resume', cls: '' },
      { label: 'How to play', cls: 'alt', keep: true, onClick: away(() => this.nav.howto(again)) },
      { label: 'Settings', cls: 'alt', keep: true, onClick: away(() => this.nav.settings(again)) },
      { label: 'Restart game', cls: 'ghost', keep: true, onClick: away(() => this.confirm('Restart this game?', () => { this.paused = false; this.start(this.cfg); }, again)) },
      { label: 'Quit to menu', cls: 'ghost', keep: true, onClick: away(() => this.confirm('Quit this game?', () => { this.paused = false; this.stop(); this.nav.go('title'); }, again)) },
    ] });
  }

  confirm(text, yes, no) {
    modal({ title: 'Are you sure?', body: text, dismiss: false, buttons: [
      { label: 'Yes', cls: 'pink', keep: true, onClick: yes },
      { label: 'No', cls: 'ghost', keep: true, onClick: () => { if (no) no(); else this.paused = false; } }] });
  }

  showHistory() {
    const box = h('div', { class: 'hist' });
    const items = this.history.slice(-14).reverse();
    if (!items.length) box.append(h('p', null, 'Nothing yet — reveals will be listed here.'));
    for (const it of items) {
      const st = this.seats[it.seat];
      const who = it.seat === 0 ? youAvatar(this.seats[0].name, 28) : avatarEl(st, 28);
      const vals = h('span', { class: 'n' }, it.entries.map((e) => tchip(e.card.value)));
      box.append(h('div', { class: 'h' }, who, h('span', null, this.name(it.seat)), vals, h('span', { class: it.ok ? 'ok' : 'x' }, it.ok ? '✓' : '✗')));
    }
    modal({ title: 'Recent turns', body: box, buttons: [{ label: 'Close', cls: '' }] });
  }

  // ------------------------------------------------------------------ end
  async endGame(tok) {
    const g = this.g;
    const won = g.winner === this.myTeam;
    this.setStatus(null);
    await sleep(500 * this.T);
    if (tok !== this.tok) return;
    const other = g.trios.reduce((s, t, i) => s + (i === this.myTeam ? 0 : t.length), 0);
    const unlocked = recordGame({ won, myTrios: g.trios[this.myTeam].length, otherTrios: other, mode: g.mode, team: g.team, level: this.cfg.level, reason: g.winReason });
    Audio.play(won ? 'victory' : 'defeat'); haptic(won ? 'success' : 'error');
    const winSeats = g.seatsOfTeam(g.winner);
    const winNames = winSeats.map((s) => this.name(s));
    const title = won ? (g.team ? 'Your team wins!' : 'You win!') : (g.team ? 'They win this one' : `${winNames[0]} wins!`);
    const why = { seven: 'the golden 7 trio', three: 'three trios', connected: 'two connected trios' }[g.winReason];
    const sheet = h('div', { class: 'end-sheet' },
      h('h2', null, title),
      h('div', { class: 'why' }, (won ? 'You collected ' : winNames.join(' & ') + ' collected ') + why + '!'),
      h('div', { class: 'end-trios' }, g.trios[g.winner].map((t) => tchip(t.value))),
      h('div', { class: 'end-btns' },
        tap(h('button', { class: 'btn alt sm' }, 'Menu'), () => { this.stop(); this.nav.go('title'); }),
        tap(h('button', { class: 'btn' }, 'Play again'), () => { this.start(this.cfg); })));
    const end = h('div', { style: { position: 'absolute', inset: 0, zIndex: 40, animation: 'fade .5s' } }, h('div', { class: 'bg ' + (won ? 'win' : 'loss') }), sheet);
    this.root.append(end);
    if (won) { FX.rain(3200); setTimeout(() => FX.burst(innerWidth / 2, innerHeight * 0.4, { n: 80, power: 11 }), 250); }
    unlocked.forEach((a, i) => setTimeout(() => { toast(`${a.icon} Achievement: ${a.name}`, 'ach'); Audio.play('match'); }, 900 + i * 2600));
  }
}
