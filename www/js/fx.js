// Confetti + sparkle bursts on a full-screen canvas.
const COLORS = ['#ffcf33', '#ff5ea8', '#5ec8ff', '#7dff9b', '#ff8a3d', '#b78bff', '#ffffff'];
let cv, cx, parts = [], running = false, W = 0, H = 0, dpr = 1;

function setup() {
  cv = document.getElementById('fx');
  cx = cv.getContext('2d');
  const r = () => { dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  r(); window.addEventListener('resize', r);
}

function loop(t) {
  cx.clearRect(0, 0, W, H);
  for (const p of parts) {
    p.vy += p.g; p.x += p.vx; p.y += p.vy; p.vx *= p.drag; p.rot += p.vr; p.life--;
    const a = Math.max(0, Math.min(1, p.life / 25));
    cx.save(); cx.globalAlpha = a; cx.translate(p.x, p.y); cx.rotate(p.rot); cx.fillStyle = p.c;
    if (p.star) { star(p.s); } else cx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.6);
    cx.restore();
  }
  parts = parts.filter((p) => p.life > 0 && p.y < H + 40);
  if (parts.length) requestAnimationFrame(loop); else { running = false; cx.clearRect(0, 0, W, H); }
}
function star(s) {
  cx.beginPath();
  for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.22 : s * 0.62; const a = i * Math.PI / 4; cx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  cx.closePath(); cx.fill();
}
function kick() { if (!cv) setup(); if (!running) { running = true; requestAnimationFrame(loop); } }

export const FX = {
  burst(x, y, { n = 40, gold = false, power = 7 } = {}) {
    kick();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (0.3 + Math.random()) * power;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, g: 0.18, drag: 0.985, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, s: 6 + Math.random() * 8, c: gold ? ['#ffe27a', '#ffcf33', '#fff6c0', '#ffb300'][i % 4] : COLORS[i % COLORS.length], life: 50 + Math.random() * 40, star: Math.random() < 0.35 });
    }
  },
  rain(ms = 2600) {
    kick();
    const end = performance.now() + ms;
    const drop = () => {
      if (performance.now() > end) return;
      for (let i = 0; i < 6; i++) parts.push({ x: Math.random() * W, y: -10, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, g: 0.03, drag: 0.995, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, s: 6 + Math.random() * 8, c: COLORS[(Math.random() * COLORS.length) | 0], life: 200, star: Math.random() < 0.25 });
      kick(); setTimeout(drop, 60);
    };
    drop();
  },
  clear() { parts = []; },
};
