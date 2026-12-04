// Audio: WebAudio sfx + looping music, all from theme.json. Missing files are silently skipped.
import { Theme } from './theme.js';
import { Store } from './storage.js';

let ctx = null, master = null, musicGain = null, musicSrc = null, musicBuf = null, musicWanted = false;
const bufs = new Map();   // url -> AudioBuffer | null
const loading = new Map();

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.32; musicGain.connect(ctx.destination);
  return ctx;
}

async function getBuf(url) {
  if (bufs.has(url)) return bufs.get(url);
  if (loading.has(url)) return loading.get(url);
  const p = (async () => {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status);
      const ab = await r.arrayBuffer();
      const b = await new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej));
      bufs.set(url, b); return b;
    } catch (e) { bufs.set(url, null); return null; }
  })();
  loading.set(url, p);
  return p;
}

function sfxUrl(name) {
  const a = Theme.data.audio || {};
  if (name.startsWith('note_')) return a.note ? Theme.url(a.note.replace('{n}', name.slice(5))) : null;
  const rel = a.sfx && a.sfx[name];
  return rel ? Theme.url(rel) : null;
}

export const Audio = {
  /** call from a user gesture (first tap) */
  unlock() {
    const c = ensure();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    if (musicWanted) this.music(true);
  },
  async preload() {
    if (!ensure()) return;
    const a = Theme.data.audio || {};
    const urls = [];
    for (const n of Object.keys(a.sfx || {})) urls.push(sfxUrl(n));
    for (let i = 1; i <= 12; i++) urls.push(sfxUrl('note_' + i));
    await Promise.all(urls.filter(Boolean).map(getBuf));
  },
  play(name, { vol = 1, rate = 1, delay = 0 } = {}) {
    if (!Store.s.sfx) return;
    const url = sfxUrl(name);
    this._play(url, vol, rate, delay);
  },
  voice(who, kind, vol = 1) {
    if (!Store.s.sfx || !who) return;
    const v = (Theme.data.audio.voices || {})[who];
    if (v && v[kind]) this._play(Theme.url(v[kind]), vol, 1, 0);
  },
  async _play(url, vol, rate, delay) {
    if (!url || !ensure() || ctx.state !== 'running') { if (ctx && ctx.state === 'suspended') ctx.resume(); if (!ctx || ctx.state !== 'running') return; }
    const b = await getBuf(url);
    if (!b) return;
    const s = ctx.createBufferSource();
    s.buffer = b; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(g); g.connect(master);
    s.start(ctx.currentTime + delay);
  },
  async music(on) {
    musicWanted = on && Store.s.music;
    if (!ensure()) return;
    if (!musicWanted) { if (musicSrc) { try { musicSrc.stop(); } catch (e) {} musicSrc = null; } return; }
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch (e) { /* needs a gesture */ } }
    if (ctx.state !== 'running' || musicSrc) return;
    const rel = Theme.data.audio.music;
    if (!rel) return;
    if (!musicBuf) musicBuf = await getBuf(Theme.url(rel));
    if (!musicBuf || musicSrc || !musicWanted) return;
    musicSrc = ctx.createBufferSource();
    musicSrc.buffer = musicBuf; musicSrc.loop = true;
    musicSrc.connect(musicGain);
    musicSrc.start();
  },
  duck(on) { if (musicGain && ctx) musicGain.gain.setTargetAtTime(on ? 0.12 : 0.32, ctx.currentTime, 0.2); },
  suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); },
  resume() { if (ctx && ctx.state === 'suspended') ctx.resume().then(() => { if (musicWanted) this.music(true); }); },
};

export function haptic(kind = 'light') {
  if (!Store.s.haptics) return;
  const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
  try {
    if (H) {
      if (kind === 'success') H.notification({ type: 'SUCCESS' });
      else if (kind === 'error') H.notification({ type: 'ERROR' });
      else if (kind === 'heavy') H.impact({ style: 'HEAVY' });
      else if (kind === 'medium') H.impact({ style: 'MEDIUM' });
      else H.impact({ style: 'LIGHT' });
    } else if (navigator.vibrate) {
      navigator.vibrate(kind === 'success' ? [30, 40, 60] : kind === 'error' ? [60, 40, 60] : kind === 'heavy' ? 40 : 12);
    }
  } catch (e) { /* ignore */ }
}
