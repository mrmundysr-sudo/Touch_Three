// Theme loader: reads theme/theme.json, preloads art, and exposes it as CSS variables.
// Nothing in the game hard-codes a picture path - swap files in /theme and nothing breaks.
// Any slot that is missing or fails to load simply falls back to built-in vector art.

const BASE = 'theme/';
// custom-property URLs resolve against the stylesheet, so always hand CSS an absolute URL
const abs = (rel) => new URL(rel, document.baseURI).href;

const FALLBACK = {
  name: 'Built-in',
  colors: { bg: '#1a0f12', panel: '#2b1722', panel2: '#3a2030', accent: '#ffcf33', accent2: '#ff5ea8', text: '#fff6e8', muted: '#c9b3b8', good: '#3ddc84', bad: '#ff5a5f', table: '#4a2a18' },
  images: {},
  avatars: [
    { id: 'a1', name: 'Max', color: '#2f6fe4' }, { id: 'a2', name: 'Zoe', color: '#b04bd6' },
    { id: 'a3', name: 'Biscuit', color: '#e0a13a' }, { id: 'a4', name: 'Leo', color: '#d6403a' }, { id: 'a5', name: 'Ruby', color: '#1fa58f' },
  ],
  cards: { palette: { 1: '#e53935', 2: '#fb8c00', 3: '#1e88e5', 4: '#d81b60', 5: '#8e44ad', 6: '#43a047', 7: '#f2b01e', 8: '#00897b', 9: '#3949ab', 10: '#8d6e63', 11: '#aeb92f', 12: '#00b8d4' }, darkText: ['11'], faces: {} },
  audio: { sfx: {}, voices: {} },
};

function loadImage(url) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res(true);
    im.onerror = () => res(false);
    im.src = url;
  });
}

export const Theme = {
  data: FALLBACK,
  ok: {}, // image key -> loaded?
  avatarOk: {},
  faceOk: {},

  async load() {
    let d = null;
    try {
      const r = await fetch(BASE + 'theme.json', { cache: 'no-cache' });
      if (r.ok) d = await r.json();
    } catch (e) { /* use fallback */ }
    this.data = mergeDeep(structuredClone(FALLBACK), d || {});
    const root = document.documentElement;
    for (const [k, v] of Object.entries(this.data.colors)) root.style.setProperty('--' + k, v);
    const jobs = [];
    for (const [key, spec] of Object.entries(this.data.images)) {
      jobs.push(loadImage(BASE + spec.src).then((ok) => {
        this.ok[key] = ok;
        root.style.setProperty('--art-' + key, ok ? `url("${abs(BASE + spec.src)}")` : 'none');
        if (spec.fallback) root.style.setProperty('--fb-' + key, spec.fallback);
        if (spec.position) root.style.setProperty('--pos-' + key, spec.position);
        if (spec.fit) root.style.setProperty('--fit-' + key, spec.fit);
        document.documentElement.classList.toggle('no-' + key, !ok);
      }));
    }
    this.data.avatars.forEach((a, i) => {
      if (!a.src) { this.avatarOk[i] = false; return; }
      jobs.push(loadImage(BASE + a.src).then((ok) => { this.avatarOk[i] = ok; }));
    });
    for (const [n, src] of Object.entries(this.data.cards.faces || {})) {
      jobs.push(loadImage(BASE + src).then((ok) => { this.faceOk[n] = ok; }));
    }
    await Promise.all(jobs);
    this.data.cards.faceHasNumber = !!this.data.cards.faceHasNumber;
    return this;
  },

  url(rel) { return BASE + rel; },
  cardColor(n) { return this.data.cards.palette[n] || '#888'; },
  cardDark(n) { return (this.data.cards.darkText || []).map(String).includes(String(n)); },
  faceUrl(n) { return this.faceOk[n] ? abs(BASE + this.data.cards.faces[n]) : null; },
  avatar(i) {
    const list = this.data.avatars;
    const a = list[i % list.length];
    return { ...a, index: i % list.length, hasImage: !!this.avatarOk[i % list.length], url: a.src ? BASE + a.src : null };
  },
  avatarCount() { return this.data.avatars.length; },
};

function mergeDeep(a, b) {
  for (const k of Object.keys(b)) {
    if (k.startsWith('_')) continue;
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) mergeDeep(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}
