// Smoke test: loads the game in headless Chrome and reports console
// errors across the title page and every staged page, then plays the
// game live (start, move, gather, eat, build menu, build a campfire,
// pause) and reports console errors for that too. Must report zero.
// Usage: node tests/smoke.mjs
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// playwright-core lives in the shared tools dir (not in the repo).
const require = createRequire('/home/hatch/workspace/makefun/tools/pwtest/');
const { chromium } = require('playwright-core');

const root = fileURLToPath(new URL('../', import.meta.url));
const gameDir = join(root, 'game');
const CDP_PORT = 9342;
const CHROME = '/opt/meta-chromium/chrome';
const DOMAINS_FILE = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';

const errors = [];
let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  if (!ok) failures++;
}

async function waitForJson(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

// Walk (click-to-walk) until the player is within `dist` of (x, y).
// Clicks in stages toward the target, since a far target can sit
// outside the current viewport.
async function walkTo(page, x, y, dist, timeoutMs) {
  const t0 = Date.now();
  let lastClick = 0;
  while (Date.now() - t0 < (timeoutMs || 20000)) {
    const s = await page.evaluate(() => {
      const st = window.__emberfall.state();
      return { px: st.player.x, py: st.player.y };
    });
    const d = Math.hypot(x - s.px, y - s.py);
    if (d < (dist || 55)) return true;
    if (Date.now() - lastClick > 2500) {
      const camX = Math.max(0, Math.min(2200 - 1280, s.px - 640));
      const camY = Math.max(0, Math.min(1600 - 720, s.py - 360));
      // Player's screen position, then a point 300 px toward the target.
      const psx = s.px - camX;
      const psy = s.py - camY;
      const dx = x - s.px;
      const dy = y - s.py;
      const len = Math.hypot(dx, dy) || 1;
      const step = Math.min(300, len);
      const cx = Math.max(20, Math.min(1260, psx + (dx / len) * step));
      const cy = Math.max(20, Math.min(700, psy + (dy / len) * step));
      await page.mouse.click(cx, cy);
      lastClick = Date.now();
    }
    await page.waitForTimeout(400);
  }
  return false;
}

async function main() {
  const shots = JSON.parse(await readFile(join(root, 'shots.json'), 'utf8')).shots;
  const sha = createHash('sha256').update(await readFile(DOMAINS_FILE)).digest('hex');
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--disable-extensions',
    '--allow-file-access-from-files',
    '--user-data-dir=/home/hatch/workspace/makefun/tools/chrome-profiles/emberfall-smoke',
    '--hatch-webgl-allowed-domains-file=' + DOMAINS_FILE,
    '--hatch-webgl-allowed-domains-sha256=' + sha,
    '--remote-debugging-port=' + CDP_PORT,
    '--remote-debugging-address=127.0.0.1',
    'about:blank',
  ], { stdio: 'ignore' });
  try {
    const up = await waitForJson('http://127.0.0.1:' + CDP_PORT + '/json/version');
    if (!up) throw new Error('Chrome did not come up on port ' + CDP_PORT);
    const browser = await chromium.connectOverCDP('http://127.0.0.1:' + CDP_PORT);
    const ctx = browser.contexts()[0] || (await browser.newContext());

    // 1. Staged pages + title page: zero console errors.
    const pages = [{ name: 'title', query: '' }, ...shots.map((s) => ({ name: s.name, query: s.query }))];
    for (const p of pages) {
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('console', (m) => {
        if (m.type() === 'error') pageErrors.push(m.text());
      });
      page.on('pageerror', (e) => pageErrors.push(String(e)));
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto('file://' + gameDir + '/index.html' + p.query, { waitUntil: 'load' });
      await page.waitForTimeout(p.query ? 1500 : 1200);
      check('page ' + p.name + ' loads with zero console errors', pageErrors.length === 0, pageErrors.join(' | '));
      errors.push(...pageErrors);
      await page.close();
    }

    // 2. Live play-through on the real game.
    const page = await ctx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push('live: ' + m.text());
    });
    page.on('pageerror', (e) => errors.push('live pageerror: ' + String(e)));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('file://' + gameDir + '/index.html', { waitUntil: 'load' });
    await page.waitForTimeout(800);
    check('live: title screen shows', (await page.evaluate(() => window.__emberfall.screen())) === 'title');

    // Start the game.
    await page.mouse.click(270, 498);
    await page.waitForTimeout(500);
    check('live: clicking Start begins play', (await page.evaluate(() => window.__emberfall.screen())) === 'playing');

    // Move with the keyboard.
    const x0 = await page.evaluate(() => window.__emberfall.state().player.x);
    await page.keyboard.down('d');
    await page.waitForTimeout(900);
    await page.keyboard.up('d');
    const x1 = await page.evaluate(() => window.__emberfall.state().player.x);
    check('live: holding D moves Ash right', x1 > x0 + 50, 'x ' + Math.round(x0) + ' -> ' + Math.round(x1));

    // Gather wood from the nearest tree.
    const tree = await page.evaluate(() => {
      const st = window.__emberfall.state();
      let best = null;
      let bd = Infinity;
      for (const n of st.nodes) {
        if (n.kind !== 'tree') continue;
        const d = Math.hypot(n.x - st.player.x, n.y - st.player.y);
        if (d < bd) {
          bd = d;
          best = n;
        }
      }
      return { x: best.x, y: best.y };
    });
    check('live: walked to a tree', await walkTo(page, tree.x, tree.y, 60));
    await page.keyboard.down('e');
    await page.waitForTimeout(2500);
    await page.keyboard.up('e');
    const wood = await page.evaluate(() => window.__emberfall.state().inv.wood);
    check('live: gathering yields wood', wood >= 2, 'wood=' + wood);

    // Gather berries from the nearest bush, then eat one.
    const bush = await page.evaluate(() => {
      const st = window.__emberfall.state();
      let best = null;
      let bd = Infinity;
      for (const n of st.nodes) {
        if (n.kind !== 'bush') continue;
        const d = Math.hypot(n.x - st.player.x, n.y - st.player.y);
        if (d < bd) {
          bd = d;
          best = n;
        }
      }
      return { x: best.x, y: best.y };
    });
    check('live: walked to a berry bush', await walkTo(page, bush.x, bush.y, 60));
    await page.keyboard.down('e');
    await page.waitForTimeout(1800);
    await page.keyboard.up('e');
    const berries = await page.evaluate(() => window.__emberfall.state().inv.berries);
    check('live: gathering yields berries', berries >= 3, 'berries=' + berries);
    const hungerBefore = await page.evaluate(() => window.__emberfall.state().player.hunger);
    await page.keyboard.press('f');
    await page.waitForTimeout(300);
    const afterEat = await page.evaluate(() => ({
      berries: window.__emberfall.state().inv.berries,
      hunger: window.__emberfall.state().player.hunger,
    }));
    check('live: F eats a berry', afterEat.berries === berries - 1 && afterEat.hunger > hungerBefore, JSON.stringify(afterEat));

    // Gather stone, then open the build menu and raise a campfire.
    const rock = await page.evaluate(() => {
      const st = window.__emberfall.state();
      let best = null;
      let bd = Infinity;
      for (const n of st.nodes) {
        if (n.kind !== 'rock') continue;
        const d = Math.hypot(n.x - st.player.x, n.y - st.player.y);
        if (d < bd) {
          bd = d;
          best = n;
        }
      }
      return { x: best.x, y: best.y };
    });
    check('live: walked to a rock', await walkTo(page, rock.x, rock.y, 60));
    await page.keyboard.down('e');
    await page.waitForTimeout(2500);
    await page.keyboard.up('e');
    const stone = await page.evaluate(() => window.__emberfall.state().inv.stone);
    check('live: gathering yields stone', stone >= 2, 'stone=' + stone);

    // Walk back near camp, open the build menu, build the campfire.
    check('live: walked back to camp', await walkTo(page, 1100, 840, 60, 25000));
    await page.keyboard.press('b');
    await page.waitForTimeout(300);
    check('live: B opens the build menu', await page.evaluate(() => window.__emberfall.state().buildMenuOpen));
    await page.keyboard.press('1');
    await page.waitForTimeout(300);
    const built = await page.evaluate(() => window.__emberfall.state().buildings.map((b) => b.kind));
    check('live: pressing 1 builds a campfire', built.includes('campfire'), built.join(','));

    // Pause and resume.
    await page.keyboard.press('p');
    await page.waitForTimeout(300);
    check('live: P pauses', (await page.evaluate(() => window.__emberfall.screen())) === 'paused');
    await page.keyboard.press('p');
    await page.waitForTimeout(300);
    check('live: P resumes', (await page.evaluate(() => window.__emberfall.screen())) === 'playing');

    await page.close();
    await browser.close();
  } finally {
    chrome.kill();
  }

  console.log('TOTAL console errors: ' + errors.length);
  for (const e of errors) console.log('  ERROR: ' + e);
  if (errors.length) failures++;
  console.log(failures === 0 ? 'SMOKE OK' : 'SMOKE FAILED (' + failures + ' failures)');
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
