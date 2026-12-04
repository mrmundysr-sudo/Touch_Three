// Touch Three - boot + navigation.
import { Theme } from './theme.js';
import { Store } from './storage.js';
import { Audio } from './audio.js';
import { GameScreen } from './game.js';
import { buildTitle, buildSetup, buildHowTo, buildSettings, buildStats } from './screens.js';
import { h, closeModals, modalOpen } from './ui.js';

const screensEl = document.getElementById('screens');
const els = {};
for (const id of ['title', 'setup', 'stats', 'game']) {
  els[id] = h('section', { class: 'screen', id: 's-' + id });
  screensEl.append(els[id]);
}
let current = null;
let overlay = null; // full-screen how-to / settings opened over the game

const nav = {
  go(name) {
    closeOverlay();
    if (name === 'title') { buildTitle(els.title, nav); document.body.classList.remove('spicy'); }
    if (name === 'setup') buildSetup(els.setup, nav);
    if (name === 'stats') buildStats(els.stats, nav);
    for (const [k, el] of Object.entries(els)) el.classList.toggle('on', k === name);
    current = name;
    Audio.music(true);
  },
  play() {
    if (!Store.s.seenTutorial) {
      Store.s.seenTutorial = true; Store.save();
      showOverlay((el, done) => buildHowTo(el, done, { first: true }), () => nav.go('setup'));
    } else nav.go('setup');
  },
  startGame(cfg) {
    nav.go('game');
    game.start(cfg);
  },
  howto(after) {
    if (current === 'game' || after) showOverlay((el, done) => buildHowTo(el, done), after);
    else showOverlay((el, done) => buildHowTo(el, done), () => nav.go('title'));
  },
  settings(after) {
    if (current === 'game' || after) showOverlay((el, done) => buildSettings(el, done), after);
    else showOverlay((el, done) => buildSettings(el, done), () => nav.go('title'));
  },
};

function closeOverlay() { if (overlay) { overlay.remove(); overlay = null; } }
function showOverlay(build, then) {
  closeOverlay();
  const el = h('section', { class: 'screen on', style: { zIndex: 55 } });
  document.getElementById('app').append(el);
  overlay = el;
  build(el, () => { closeOverlay(); if (then) then(); });
}

const game = new GameScreen(els.game, nav);

async function boot() {
  await Theme.load();
  document.body.classList.toggle('reduce', !!Store.s.reduceMotion);
  buildTitle(els.title, nav);
  nav.go('title');
  Audio.preload();
  document.getElementById('boot').classList.add('off');
  setTimeout(() => document.getElementById('boot').remove(), 600);
}

// first touch unlocks audio (browser + iOS requirement)
window.addEventListener('pointerdown', () => { Audio.unlock(); Audio.music(true); }, { once: true, capture: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) Audio.suspend(); else Audio.resume(); });
document.addEventListener('contextmenu', (e) => e.preventDefault());

// native niceties (no-ops in a plain browser)
const Cap = window.Capacitor;
if (Cap && Cap.Plugins) {
  const { App, StatusBar } = Cap.Plugins;
  if (App) {
    App.addListener('appStateChange', (s) => { if (s.isActive) Audio.resume(); else { Audio.suspend(); if (current === 'game') game.pause(); } });
    App.addListener('backButton', () => {
      if (modalOpen()) { closeModals(); game.paused = false; game.pauseOpen = false; return; }
      if (overlay) { closeOverlay(); if (current === 'game') game.pause(); return; }
      if (current === 'game') game.pause();
      else if (current !== 'title') nav.go('title');
      else App.exitApp();
    });
  }
  if (StatusBar) { try { StatusBar.setStyle({ style: 'DARK' }); } catch (e) { /* ignore */ } }
}

window.__touchthree = { nav, game, Theme, Store }; // handy for debugging / automated tests
boot();
