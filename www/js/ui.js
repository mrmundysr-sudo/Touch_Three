// Small DOM toolkit + reusable visual components (cards, avatars, modals, toasts).
import { Theme } from './theme.js';
import { LINKS } from './engine.js';
import { Audio, haptic } from './audio.js';

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const $ = (s, r = document) => r.querySelector(s);

/** Tap helper: plays the click sound + haptic. */
export function tap(el, fn, sound = 'click') {
  el.addEventListener('click', (e) => { Audio.unlock(); if (sound) Audio.play(sound); haptic('light'); fn(e); });
  return el;
}

// ---------------------------------------------------------------- cards
export function numberStyle(n) {
  return { '--c': Theme.cardColor(n) };
}

export function cardEl(value, o = {}) {
  const el = h('div', { class: 'card' });
  if (o.w) el.style.setProperty('--w', o.w + 'px');
  if (o.back || value == null) { el.classList.add('back'); return el; }
  el.dataset.v = value;
  el.style.setProperty('--c', Theme.cardColor(value));
  if (value === 7) el.classList.add('seven');
  if (Theme.cardDark(value)) el.classList.add('dark');
  const face = h('div', { class: 'face' });
  const url = Theme.faceUrl(value);
  el.append(face);
  if (url) { el.classList.add('art'); face.style.setProperty('--face', `url("${url}")`); }
  if (!url || !Theme.data.cards.faceHasNumber) {
    el.append(h('span', { class: 'cn tl' }, value), h('span', { class: 'cn tr' }, value));
    if (!url) face.append(h('span', { class: 'num' }, value));
    const [a, b] = LINKS[value];
    el.append(h('span', { class: 'lk l', style: { background: Theme.cardColor(a) } }, a), h('span', { class: 'lk r', style: { background: Theme.cardColor(b) } }, b));
  }
  return el;
}

export function tchip(value, extra = '') {
  return h('span', { class: 'tchip' + (Theme.cardDark(value) ? ' dark' : '') + extra, style: { '--c': Theme.cardColor(value) } }, value);
}

// ---------------------------------------------------------------- avatars
export function avatarEl(av, size = 40, cls = '') {
  const el = h('div', { class: 'avatar ' + cls });
  el.style.setProperty('--s', size + 'px');
  el.style.setProperty('--ac', av.color || '#666');
  if (av.hasImage && av.url) {
    el.classList.add('img');
    el.style.backgroundImage = `url("${av.url}")`;
    const c = av.crop || {};
    if (c.zoom) el.style.setProperty('--zoom', c.zoom);
    if (c.x) el.style.setProperty('--ax', c.x);
    if (c.y) el.style.setProperty('--ay', c.y);
  } else {
    el.classList.add('mono');
    el.textContent = (av.name || '?').trim().charAt(0).toUpperCase();
  }
  return el;
}
export function youAvatar(name, size = 34) {
  return avatarEl({ name: name || 'You', color: '#ff8a3d' }, size);
}

// ---------------------------------------------------------------- modal / toast
const modalLayer = () => document.getElementById('layer-modal');
export function modal({ title, body, buttons = [], dismiss = true, cls = '', onClose = null }) {
  const layer = modalLayer();
  const back = h('div', { class: 'mback' });
  const box = h('div', { class: 'modal ' + cls });
  if (title) box.append(h('h3', null, title));
  if (typeof body === 'string') box.append(h('p', { html: body })); else if (body) box.append(body);
  const close = () => { back.remove(); };
  if (buttons.length) {
    const wrap = h('div', { class: 'btns' });
    for (const b of buttons) wrap.append(tap(h('button', { class: 'btn ' + (b.cls || 'ghost') }, b.label), () => { if (b.close !== false) close(); if (!b.keep && onClose) onClose(); if (b.onClick) b.onClick(); }));
    box.append(wrap);
  }
  back.append(box);
  if (dismiss) back.addEventListener('click', (e) => { if (e.target === back) { close(); if (onClose) onClose(); } });
  layer.append(back);
  return { close, el: box, back };
}
export function closeModals() { modalLayer().innerHTML = ''; }
export function modalOpen() { return modalLayer().children.length > 0; }

export function toast(msg, cls = '') {
  const t = h('div', { class: 'toast ' + cls }, msg);
  document.getElementById('layer-toast').append(t);
  setTimeout(() => t.remove(), 2500);
}

export function toggle(on, fn) {
  const el = h('button', { class: 'sw' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(!!on) });
  el.addEventListener('click', () => { Audio.unlock(); const v = !el.classList.contains('on'); el.classList.toggle('on', v); el.setAttribute('aria-checked', String(v)); Audio.play('select'); haptic('light'); fn(v); });
  return el;
}
export function segmented(options, value, fn, cls = '') {
  const el = h('div', { class: 'seg ' + cls });
  options.forEach((o) => {
    const b = h('button', { class: o.value === value ? 'on' : '', disabled: o.disabled }, o.label);
    b.addEventListener('click', () => { if (o.disabled) return; Audio.unlock(); Audio.play('select'); haptic('light'); [...el.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); fn(o.value); });
    el.append(b);
  });
  return el;
}

// ---------------------------------------------------------------- flight animation
export function reducedMotion(store) { return store.s.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches; }

/** animate a clone of `el` from its current rect to `to` (DOMRect); resolves when finished */
export function flyTo(el, to, { dur = 480, fade = false, scaleEnd = null, delay = 0, easing = 'cubic-bezier(.3,.7,.2,1)' } = {}) {
  const r = el.getBoundingClientRect();
  const clone = el.cloneNode(true);
  clone.classList.remove('flip', 'glow', 'shake', 'pick');
  Object.assign(clone.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 60, pointerEvents: 'none', transform: 'none', inset: 'auto' });
  clone.style.setProperty('--w', r.width + 'px');
  document.body.append(clone);
  const dx = to.left + to.width / 2 - (r.left + r.width / 2);
  const dy = to.top + to.height / 2 - (r.top + r.height / 2);
  const sc = scaleEnd != null ? scaleEnd : to.width / r.width;
  const anim = clone.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(${sc})`, opacity: fade ? 0 : 1 }], { duration: dur, delay, easing, fill: 'forwards' });
  return anim.finished.catch(() => {}).then(() => clone.remove());
}

/** animate `el` (already in place) as if it flew in from `fromRect` */
export function flyFrom(el, fromRect, { dur = 420, easing = 'cubic-bezier(.2,.8,.2,1.05)' } = {}) {
  const r = el.getBoundingClientRect();
  if (!r.width) return Promise.resolve();
  const dx = fromRect.left + fromRect.width / 2 - (r.left + r.width / 2);
  const dy = fromRect.top + fromRect.height / 2 - (r.top + r.height / 2);
  const sc = fromRect.width / r.width;
  return el.animate([{ transform: `translate(${dx}px,${dy}px) scale(${sc})` }, { transform: 'none' }], { duration: dur, easing }).finished.catch(() => {});
}
