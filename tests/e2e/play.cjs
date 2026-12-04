// Full-game smoke test in a real browser: a bot plays the human seat to the end of several configurations.
// usage: NODE_PATH=<playwright> node tests/e2e/play.cjs [baseUrl] [screenshotDir]
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:8080/';
const OUT = process.argv[3] || null;
const CONFIGS = [
  { players: 3, mode: 'simple', team: false }, { players: 4, mode: 'spicy', team: false },
  { players: 4, mode: 'simple', team: true }, { players: 6, mode: 'spicy', team: true }, { players: 6, mode: 'simple', team: false }, { players: 5, mode: 'simple', team: false },
];
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  let failed = 0;
  for (const cfg of CONFIGS) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    const errs = [];
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
    await p.addInitScript(() => localStorage.setItem('touchthree.v1', JSON.stringify({ settings: { seenTutorial: true, speed: 'fast', reduceMotion: true } })));
    await p.goto(BASE);
    await p.waitForSelector('#s-title.on');
    await p.evaluate((c) => { window.__touchthree.nav.startGame({ ...c, level: 'normal' }); }, cfg);
    const t0 = Date.now();
    let ended = false, moves = 0;
    while (Date.now() - t0 < 150000) {
      await p.waitForTimeout(250);
      // swap dialogs
      const skip = await p.$('.modal .btn.ghost:has-text("Keep my cards")');
      if (skip) { await skip.click(); continue; }
      const nice = await p.$('.modal .btn:has-text("Nice!")');
      if (nice) { await nice.click(); continue; }
      ended = await p.evaluate(() => window.__touchthree.game.g.over);
      if (ended) break;
      // bot plays the human seat with a hard brain, through the real UI entry point
      const did = await p.evaluate(() => {
        const gs = window.__touchthree.game;
        if (!gs.picking) return false;
        if (!gs.__bot) { gs.__bot = true; gs.__brain = new (gs.brains.find(Boolean).constructor)(0, 'hard'); gs.g.on((e) => gs.__brain.observe(e, gs.g)); }
        const a = gs.__brain.choose(gs.g);
        gs.pick(a);
        return true;
      });
      if (did) moves++;
    }
    await p.waitForTimeout(1200);
    const endUi = await p.$('.end-sheet');
    if (OUT && endUi) await p.screenshot({ path: `${OUT}/end_${cfg.players}_${cfg.mode}_${cfg.team ? 'team' : 'solo'}.png` });
    const ok = ended && !!endUi && errs.length === 0;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(cfg)} moves=${moves} ended=${ended} endUi=${!!endUi} errors=${errs.length}`, errs.slice(0, 3).join(' | '));
    if (!ok) failed++;
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
