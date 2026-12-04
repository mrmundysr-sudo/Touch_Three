// Menu screens: title, new-game setup, how-to-play, settings, stats.
import { Theme } from './theme.js';
import { Store, ACHIEVEMENTS } from './storage.js';
import { Audio, haptic } from './audio.js';
import { DEAL } from './engine.js';
import { h, tap, cardEl, segmented, toggle, modal, toast, tchip } from './ui.js';

export const VERSION = '1.0.0';

const BACK = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';

function header(title, onBack) {
  return h('div', { class: 'page-h' }, tap(h('button', { class: 'icon-btn', 'aria-label': 'Back', html: BACK }), onBack), h('h2', null, title));
}

// ------------------------------------------------------------------ title
export function buildTitle(root, nav) {
  root.innerHTML = '';
  const musicBtn = h('button', { class: 'icon-btn', 'aria-label': 'Music' }, Store.s.music ? '🎵' : '🔇');
  musicBtn.addEventListener('click', () => { Audio.unlock(); Store.s.music = !Store.s.music; Store.save(); musicBtn.textContent = Store.s.music ? '🎵' : '🔇'; Audio.music(Store.s.music); haptic('light'); });
  const sfxBtn = h('button', { class: 'icon-btn', 'aria-label': 'Sound effects' }, Store.s.sfx ? '🔊' : '🔈');
  sfxBtn.addEventListener('click', () => { Audio.unlock(); Store.s.sfx = !Store.s.sfx; Store.save(); sfxBtn.textContent = Store.s.sfx ? '🔊' : '🔈'; Audio.play('select'); haptic('light'); });
  root.append(
    h('div', { class: 'bg title' }),
    h('div', { class: 't-top' }, musicBtn, sfxBtn),
    h('div', { style: { zIndex: 2, display: 'flex', justifyContent: 'center', width: '100%' } }, h('div', { class: 'logo', role: 'img', 'aria-label': 'Touch Three' }, h('div', { class: 'logo-fb' }, 'TOUCH', h('br'), 'THREE'))),
    h('div', { class: 't-menu' },
      tap(h('button', { class: 'btn main' }, 'PLAY'), () => nav.play(), 'select'),
      h('div', { class: 't-row' },
        tap(h('button', { class: 'btn alt sm' }, 'How to play'), () => nav.howto()),
        tap(h('button', { class: 'btn alt sm' }, 'Stats'), () => nav.go('stats'))),
      tap(h('button', { class: 'btn ghost sm' }, '⚙  Settings'), () => nav.settings()),
      h('div', { class: 'ver' }, `Touch Three v${VERSION}`)));
  document.documentElement.classList.toggle('no-logo', !Theme.ok.logo);
}

// ------------------------------------------------------------------ setup
export function buildSetup(root, nav) {
  root.innerHTML = '';
  const cfg = { players: Store.setup.players, mode: Store.setup.mode, team: Store.setup.team, level: Store.s.level };
  const body = h('div', { class: 'page-b' });
  const sum = h('div', { class: 'deal-sum' });
  const teamRow = h('div');
  const pc = h('div', { class: 'pcount' });
  const refresh = () => {
    [...pc.children].forEach((b) => b.classList.toggle('on', +b.dataset.n === cfg.players));
    const can = cfg.players === 4 || cfg.players === 6;
    if (!can) cfg.team = false;
    const per = cfg.team ? 36 / cfg.players : DEAL[cfg.players].hand;
    sum.textContent = cfg.team ? `${cfg.players / 2} teams of 2 • ${per} cards each • partners sit opposite` : `${per} cards each • ${DEAL[cfg.players].mid} in the middle`;
    teamRow.innerHTML = '';
    const sw = toggle(cfg.team, (v) => { cfg.team = v; refresh(); });
    if (!can) { sw.style.opacity = 0.35; sw.style.pointerEvents = 'none'; }
    teamRow.append(h('div', { class: 'row' }, h('div', null, h('div', { class: 't' }, 'Team play'), h('div', { class: 'd' }, can ? 'You and the player opposite share trios and swap cards.' : 'Needs exactly 4 or 6 players.')), sw));
  };
  [3, 4, 5, 6].forEach((n) => pc.append(tap(h('button', { 'data-n': n }, n), () => { cfg.players = n; refresh(); }, 'select')));

  const modeCards = h('div');
  const modeDefs = [
    { v: 'simple', ic: '🌟', t: 'Simple', d: 'Be first to collect any 3 trios.' },
    { v: 'spicy', ic: '🌶️', t: 'Spicy', d: 'Collect 2 connected trios — the links are on the card corners.' },
  ];
  const drawModes = () => {
    modeCards.innerHTML = '';
    modeDefs.forEach((m) => modeCards.append(tap(h('button', { class: 'mode-card' + (cfg.mode === m.v ? ' on' : '') }, h('div', { class: 'ic' }, m.ic), h('div', null, h('b', null, m.t), h('span', null, m.d))), () => { cfg.mode = m.v; drawModes(); }, 'select')));
  };
  drawModes();

  body.append(
    h('div', { class: 'panel' }, h('h3', null, 'Players'), pc, h('div', { style: { height: '8px' } }), sum, teamRow),
    h('div', { class: 'panel' }, h('h3', null, 'Game mode'), modeCards, h('p', { style: { margin: '4px 2px 0', fontSize: '13px', color: 'var(--muted)', fontWeight: 700 } }, '✨ The golden 7 trio wins instantly in any mode.')),
    h('div', { class: 'panel' }, h('h3', null, 'Computer players'), segmented([{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }], cfg.level, (v) => { cfg.level = v; })),
    h('div', { style: { height: '78px' } }));
  refresh();
  root.append(h('div', { class: 'bg title dim' }), header('New game', () => nav.go('title')), body,
    h('div', { style: { position: 'absolute', left: 0, right: 0, bottom: 'var(--sb)', padding: '0 24px 8px', zIndex: 5 } },
      tap(h('button', { class: 'btn block' }, 'DEAL ME IN'), () => {
        Store.setup.players = cfg.players; Store.setup.mode = cfg.mode; Store.setup.team = cfg.team; Store.s.level = cfg.level; Store.save();
        nav.startGame({ ...cfg });
      }, 'select')));
}

// ------------------------------------------------------------------ how to play
export function buildHowTo(root, onDone, { first = false } = {}) {
  root.innerHTML = '';
  const row = (...c) => h('div', { class: 'how-art' }, c);
  const lab = (el, t) => h('div', null, el, h('div', { class: 'lab' }, t));
  const C = (v, w = 64) => cardEl(v, { w });
  const pages = [
    { t: 'Find the trio!', art: row(C(5), C(5), C(5)), p: ['Three is the magic number. The deck has <b>36 cards</b>: three each of 1–12.', 'Each player holds a secret, sorted hand. The rest wait face-down in the middle. Be the first to collect <b>trios</b> — three of the same number.'] },
    { t: 'Your turn', art: row(lab(C(1), 'lowest'), lab(C(12), 'highest'), lab(cardEl(null, { back: true, w: 64 }), 'middle')), p: ['Reveal cards one at a time. You can reveal the <b>LOWEST or HIGHEST</b> card from any hand — yours too — or <b>any card from the middle</b>.', 'Tap an opponent’s <b>◀ LOWEST</b> / <b>HIGHEST ▶</b> side, tap a middle card, or tap the end card of your own hand.'] },
    { t: 'Match or miss', art: row(lab(C(6), 'first'), lab(C(3), 'different!'), h('span', { style: { fontSize: '30px', alignSelf: 'center' } }, '➜'), lab(C(11), ''), lab(C(11), ''), lab(C(11), 'trio!')), p: ['Every card you reveal must match the first one.', 'If one doesn’t, everything goes back where it came from and your turn ends — but now everybody has seen those cards. <b>Remember them!</b>', 'Match all three and you keep the trio.'] },
    { t: 'How to win', art: row(lab(row(C(2, 46), C(2, 46), C(2, 46)), 'any 3 trios'), lab(cardEl(7, { w: 54 }), 'golden 7 trio\nwins at once')), p: ['<b>Simple:</b> collect any three trios.', '<b>Spicy:</b> collect two <b>connected</b> trios. The numbers in a card’s bottom corners show what it connects to — a 2 links to 5 and 9.', 'The <b>7 trio</b> beats everything, any time!'] },
    { t: 'Team play', art: row(lab(C(4, 50), 'you'), lab(C(9, 50), 'partner'), h('span', { style: { alignSelf: 'center', fontSize: '28px' } }, '⇄')), p: ['With <b>4 or 6 players</b> you can play in teams of two sitting opposite.', 'Every card is dealt out. At the start — and each time the other team scores — you and your partner secretly <b>swap one card</b>.', 'Partners share trios, so team up to win!'] },
    { t: 'Pro tips', art: row(...[2, 2, 5].map((v) => cardEl(v, { w: 44 })), h('span', { style: { alignSelf: 'center', fontSize: '26px', margin: '0 6px' } }, '🧠')), p: ['Hands are sorted, so a revealed low card tells you everything above it is at least that high.', 'The little coloured numbers on opponents’ cards are the ones <b>you’ve seen</b> (memory aid — switch it off in Settings for a real challenge).', 'Ask for your <b>own</b> low/high only when you must — it tells the table what you hold.'] },
  ];
  let i = 0;
  const wrap = h('div', { class: 'how' });
  const pg = h('div', { class: 'how-pages' });
  pages.forEach((p, k) => pg.append(h('div', { class: 'how-page' + (k === 0 ? ' on' : '') }, h('h3', null, p.t), p.art, p.p.map((t) => h('p', { html: t })))));
  const dots = h('div', { class: 'dots' }, pages.map((_, k) => h('i', { class: k === 0 ? 'on' : '' })));
  const back = tap(h('button', { class: 'btn alt sm', style: { visibility: 'hidden' } }, 'Back'), () => go(i - 1));
  const next = tap(h('button', { class: 'btn sm' }, 'Next'), () => (i === pages.length - 1 ? onDone() : go(i + 1)), 'select');
  function go(k) {
    i = Math.max(0, Math.min(pages.length - 1, k));
    [...pg.children].forEach((c, n) => c.classList.toggle('on', n === i));
    [...dots.children].forEach((c, n) => c.classList.toggle('on', n === i));
    back.style.visibility = i === 0 ? 'hidden' : 'visible';
    next.textContent = i === pages.length - 1 ? (first ? "Let's play!" : 'Done') : 'Next';
  }
  wrap.append(pg, h('div', { class: 'how-nav' }, back, dots, next));
  root.append(h('div', { class: 'bg title dim' }), header('How to play', onDone), wrap);
  // swipe
  let x0 = null;
  pg.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  pg.addEventListener('touchend', (e) => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1)); x0 = null; }, { passive: true });
}

// ------------------------------------------------------------------ settings
export function buildSettings(root, onBack) {
  root.innerHTML = '';
  const S = Store.s;
  const save = () => Store.save();
  const row = (t, d, ctl) => h('div', { class: 'row' }, h('div', null, h('div', { class: 't' }, t), d ? h('div', { class: 'd' }, d) : null), ctl);
  const name = h('input', { class: 'txt', maxlength: 12, value: S.name, placeholder: 'Your name', autocomplete: 'off', autocapitalize: 'words' });
  name.addEventListener('input', () => { S.name = name.value.trim() || 'You'; save(); });
  const body = h('div', { class: 'page-b' },
    h('div', { class: 'panel' }, h('h3', null, 'Player'), h('div', { class: 'lbl' }, 'Your name'), name),
    h('div', { class: 'panel' }, h('h3', null, 'Sound'),
      row('Sound effects', null, toggle(S.sfx, (v) => { S.sfx = v; save(); })),
      row('Music', null, toggle(S.music, (v) => { S.music = v; save(); Audio.music(v); })),
      row('Vibration', 'Haptic feedback on reveals', toggle(S.haptics, (v) => { S.haptics = v; save(); haptic('medium'); }))),
    h('div', { class: 'panel' }, h('h3', null, 'Gameplay'),
      h('div', { class: 'lbl' }, 'Computer players'),
      segmented([{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }, { value: 'hard', label: 'Hard' }], S.level, (v) => { S.level = v; save(); }),
      h('div', { style: { height: '12px' } }),
      h('div', { class: 'lbl' }, 'Game speed'),
      segmented([{ value: 'slow', label: 'Relaxed' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }], S.speed, (v) => { S.speed = v; save(); }),
      row('Memory aid', 'Show the cards you have already seen on the table', toggle(S.memoryAid, (v) => { S.memoryAid = v; save(); })),
      row('Reduce motion', 'Fewer flying-card animations', toggle(S.reduceMotion, (v) => { S.reduceMotion = v; document.body.classList.toggle('reduce', v); save(); }))),
    h('div', { class: 'panel' }, h('h3', null, 'About'),
      h('p', { style: { margin: '2px 0 10px', fontSize: '14px', fontWeight: 700, color: 'var(--muted)', lineHeight: 1.4 } }, `Touch Three v${VERSION}. A find-the-trio card game for 3–6 players. Your progress is stored on this device only; the game collects no data.`),
      tap(h('button', { class: 'btn ghost sm block' }, 'Reset stats & achievements'), () => modal({ title: 'Reset stats?', body: 'This clears your games, wins and achievements.', buttons: [{ label: 'Reset', cls: 'pink', onClick: () => { Store.resetStats(); toast('Stats reset'); } }, { label: 'Cancel' }] }))));
  root.append(h('div', { class: 'bg title dim' }), header('Settings', onBack), body);
}

// ------------------------------------------------------------------ stats
export function buildStats(root, nav) {
  root.innerHTML = '';
  const st = Store.stats;
  const pct = st.played ? Math.round((st.won / st.played) * 100) : 0;
  const cell = (b, s) => h('div', { class: 'stat' }, h('b', null, b), h('span', null, s));
  const lv = (k) => { const [p, w] = st.byLevel[k] || [0, 0]; return `${w}/${p}`; };
  const body = h('div', { class: 'page-b' },
    h('div', { class: 'panel' }, h('h3', null, 'Your record'), h('div', { class: 'stat-grid' },
      cell(st.played, 'Games'), cell(st.won, 'Wins'), cell(pct + '%', 'Win rate'), cell(st.trios, 'Trios'), cell(st.streak, 'Streak'), cell(st.bestStreak, 'Best streak'), cell(st.sevens, '7 wins'), cell(st.spicyWins, 'Spicy wins'))),
    h('div', { class: 'panel' }, h('h3', null, 'Wins by difficulty'), h('div', { class: 'stat-grid', style: { gridTemplateColumns: '1fr 1fr 1fr' } }, cell(lv('easy'), 'Easy'), cell(lv('normal'), 'Normal'), cell(lv('hard'), 'Hard'))),
    h('div', { class: 'panel' }, h('h3', null, 'Achievements'), ACHIEVEMENTS.map((a) => h('div', { class: 'ach' + (Store.ach[a.id] ? '' : ' lock') }, h('div', { class: 'i' }, a.icon), h('div', null, h('b', null, a.name), h('div', null, a.desc))))));
  root.append(h('div', { class: 'bg title dim' }), header('Stats', () => nav.go('title')), body);
}
