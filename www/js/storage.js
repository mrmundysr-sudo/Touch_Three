// Settings, stats and achievements (localStorage; survives app restarts on both platforms).
const KEY = 'touchthree.v1';

const DEFAULTS = {
  settings: { sfx: true, music: true, haptics: true, speed: 'normal', level: 'normal', memoryAid: true, name: 'You', reduceMotion: false, seenTutorial: false },
  setup: { players: 4, mode: 'simple', team: false },
  stats: { played: 0, won: 0, trios: 0, sevens: 0, streak: 0, bestStreak: 0, spicyWins: 0, teamWins: 0, byLevel: { easy: [0, 0], normal: [0, 0], hard: [0, 0] } },
  achievements: {},
};

let state = null;

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    state = raw ? JSON.parse(raw) : {};
  } catch (e) { state = {}; }
  state = { settings: { ...DEFAULTS.settings, ...(state.settings || {}) }, setup: { ...DEFAULTS.setup, ...(state.setup || {}) },
    stats: { ...DEFAULTS.stats, ...(state.stats || {}), byLevel: { ...DEFAULTS.stats.byLevel, ...((state.stats || {}).byLevel || {}) } }, achievements: state.achievements || {} };
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }

export const Store = {
  get s() { if (!state) load(); return state.settings; },
  get setup() { if (!state) load(); return state.setup; },
  get stats() { if (!state) load(); return state.stats; },
  get ach() { if (!state) load(); return state.achievements; },
  save() { if (!state) load(); save(); },
  resetStats() { load(); state.stats = JSON.parse(JSON.stringify(DEFAULTS.stats)); state.achievements = {}; save(); },
};

export const ACHIEVEMENTS = [
  { id: 'first_win', icon: '🏆', name: 'First Win', desc: 'Win a game.' },
  { id: 'lucky_seven', icon: '🍀', name: 'Lucky Seven', desc: 'Win by collecting the 7 trio.' },
  { id: 'spice', icon: '🌶️', name: 'Spice Master', desc: 'Win a Spicy game.' },
  { id: 'team', icon: '🤝', name: 'Team Player', desc: 'Win a team game.' },
  { id: 'streak3', icon: '🔥', name: 'Hot Streak', desc: 'Win 3 games in a row.' },
  { id: 'hard', icon: '🧠', name: 'Big Brain', desc: 'Beat the Hard computer players.' },
  { id: 'shutout', icon: '🧹', name: 'Clean Sweep', desc: 'Win without anyone else scoring a trio.' },
  { id: 'trios50', icon: '🎴', name: 'Trio Collector', desc: 'Collect 50 trios in total.' },
  { id: 'played25', icon: '🎉', name: 'Regular', desc: 'Play 25 games.' },
];

/** record a finished game; returns newly unlocked achievements */
export function recordGame({ won, myTrios, otherTrios, mode, team, level, reason }) {
  const st = Store.stats;
  st.played++;
  st.trios += myTrios;
  if (won) { st.won++; st.streak++; st.bestStreak = Math.max(st.bestStreak, st.streak); if (mode === 'spicy') st.spicyWins++; if (team) st.teamWins++; if (reason === 'seven') st.sevens++; }
  else st.streak = 0;
  const bl = st.byLevel[level] || (st.byLevel[level] = [0, 0]);
  bl[0]++; if (won) bl[1]++;
  const unlocked = [];
  const grant = (id) => { if (!Store.ach[id]) { Store.ach[id] = Date.now(); unlocked.push(ACHIEVEMENTS.find((a) => a.id === id)); } };
  if (won) {
    grant('first_win');
    if (reason === 'seven') grant('lucky_seven');
    if (mode === 'spicy') grant('spice');
    if (team) grant('team');
    if (level === 'hard') grant('hard');
    if (otherTrios === 0) grant('shutout');
  }
  if (st.streak >= 3) grant('streak3');
  if (st.trios >= 50) grant('trios50');
  if (st.played >= 25) grant('played25');
  Store.save();
  return unlocked;
}
