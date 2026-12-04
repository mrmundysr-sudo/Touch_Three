// Proves the "replace art without breaking the app" promise: all art/audio (or the whole theme.json) is missing.
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:8080/';
const OUT = process.argv[3] || null;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  let bad = 0;
  for (const mode of ['no-media', 'no-theme-json']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|404/.test(m.text())) errs.push(m.text()); });
    await p.route('**/theme/**', (r) => {
      const u = r.request().url();
      if (mode === 'no-theme-json' ? /theme\.json/.test(u) : /\/theme\/(img|audio)\//.test(u)) return r.fulfill({ status: 404, body: 'nope' });
      return r.continue();
    });
    await p.addInitScript(() => localStorage.setItem('touchthree.v1', JSON.stringify({ settings: { seenTutorial: true, speed: 'fast', reduceMotion: true } })));
    await p.goto(BASE); await p.waitForSelector('#s-title.on'); await p.waitForTimeout(800);
    if (OUT) await p.screenshot({ path: `${OUT}/fb_${mode}_title.png` });
    await p.evaluate(() => window.__touchthree.nav.startGame({ players: 4, mode: 'spicy', team: false, level: 'normal' }));
    await p.waitForTimeout(2500);
    for (let i = 0; i < 12; i++) { await p.waitForTimeout(500); await p.evaluate(() => { const g = window.__touchthree.game; if (g.picking) { const a = g.g.actions(); g.pick(a[0]); } }); }
    if (OUT) await p.screenshot({ path: `${OUT}/fb_${mode}_game.png` });
    const alive = await p.evaluate(() => !!document.querySelector('.hand .card') && !window.__touchthree.game.g.over || window.__touchthree.game.g.over);
    console.log(`${errs.length || !alive ? 'FAIL' : 'PASS'} fallback ${mode}`, errs.slice(0, 3).join(' | '));
    if (errs.length || !alive) bad++;
    await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
