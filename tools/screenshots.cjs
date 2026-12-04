// Generates store screenshots (iPhone 6.9" 1290x2796 and Android phone 1080x1920) into store/screenshots.
// usage: CHROMIUM_PATH=... node tools/screenshots.cjs [http://localhost:8080/]
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.argv[2] || 'http://localhost:8080/';
const SIZES = { ios: { w: 430, h: 932, s: 3 }, android: { w: 360, h: 640, s: 3 } };
const bot = `(() => { const gs = window.__touchthree.game; if (!gs.__brain) { gs.__brain = new (gs.brains.find(Boolean).constructor)(0, 'hard'); gs.g.on((e) => gs.__brain.observe(e, gs.g)); }
  if (gs.picking) { gs.pick(gs.__brain.choose(gs.g)); return true; } return false; })()`;

async function session(b, size, cfg, scenes, outDir, prefix) {
  const ctx = await b.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.s, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await p.addInitScript(() => localStorage.setItem('touchthree.v1', JSON.stringify({ settings: { seenTutorial: true, speed: 'normal', name: 'Sam' } })));
  await p.goto(BASE); await p.waitForSelector('#s-title.on'); await p.waitForTimeout(1500);
  if (scenes.title) await p.screenshot({ path: `${outDir}/${prefix}_1_title.png` });
  await p.evaluate((c) => window.__touchthree.nav.startGame(c), cfg);
  const want = new Set(scenes.game);
  const t0 = Date.now();
  while (want.size && Date.now() - t0 < 120000) {
    await p.waitForTimeout(200);
    const st = await p.evaluate(() => { const gs = window.__touchthree.game; return { over: gs.g.over, status: gs.g.turn.status, picking: gs.picking, rev: gs.g.turn.revealed.length, trios: gs.g.trios.flat().length, turn: gs.g.turnCount, mismatch: gs.g.turn.status === 'mismatch', swap: !!document.querySelector('.swap-hand') }; });
    const shot = async (n) => { await p.screenshot({ path: `${outDir}/${prefix}_${n}.png` }); want.delete(n); };
    if (want.has('swap') && st.swap) { await shot('swap'); await p.click('.modal .btn.ghost'); continue; }
    if (st.swap) { await p.click('.modal .btn.ghost'); continue; }
    const nice = await p.$('.modal .btn:has-text("Nice!")'); if (nice) { await nice.click(); continue; }
    if (want.has('trio') && st.status === 'trio') { await p.waitForTimeout(500); await shot('trio'); continue; }
    if (want.has('mismatch') && st.mismatch && st.turn > 1) { await p.waitForTimeout(400); await shot('mismatch'); continue; }
    if (want.has('play') && st.picking && st.trios >= 1 && st.rev === 0) { await shot('play'); }
    if (st.over) { if (want.has('end')) { await p.waitForTimeout(2200); await shot('end'); } break; }
    await p.evaluate(bot);
  }
  await ctx.close();
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  for (const [plat, size] of Object.entries(SIZES)) {
    const dir = `store/screenshots/${plat}`; fs.mkdirSync(dir, { recursive: true });
    await session(b, size, { players: 4, mode: 'simple', team: false, level: 'normal' }, { title: true, game: ['play', 'trio', 'mismatch', 'end'] }, dir, '1');
    await session(b, size, { players: 4, mode: 'spicy', team: true, level: 'normal' }, { game: ['swap', 'play'] }, dir, '2');
    console.log('done', plat);
  }
  await b.close();
})();
