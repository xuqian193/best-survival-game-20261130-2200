// Screenshot driver: launches headless Chrome over CDP, loads each
// staged frame from shots.json at 1280x720 over file:// (with
// --allow-file-access-from-files so the ES modules load) and saves a
// JPEG into screenshots/. Usage: node shoot.mjs
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// playwright-core lives in the shared tools dir (not in the repo).
const require = createRequire('/home/hatch/workspace/makefun/tools/pwtest/');
const { chromium } = require('playwright-core');

const root = fileURLToPath(new URL('.', import.meta.url));
const gameDir = join(root, 'game');
const shotsDir = join(root, 'screenshots');
const CDP_PORT = 9341;
const CHROME = '/opt/meta-chromium/chrome';
const DOMAINS_FILE = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';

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

async function main() {
  const shots = JSON.parse(await readFile(join(root, 'shots.json'), 'utf8')).shots;
  await mkdir(shotsDir, { recursive: true });
  const sha = createHash('sha256').update(await readFile(DOMAINS_FILE)).digest('hex');
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--disable-extensions',
    '--allow-file-access-from-files',
    '--user-data-dir=/home/hatch/workspace/makefun/tools/chrome-profiles/emberfall',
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
    for (const shot of shots) {
      const page = ctx.pages()[0] || (await ctx.newPage());
      const errors = [];
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto('file://' + gameDir + '/index.html' + shot.query, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 60000 });
      await page.waitForTimeout(400);
      const out = join(shotsDir, shot.name + '.jpg');
      let quality = 88;
      let buf = await page.screenshot({ type: 'jpeg', quality });
      while (buf.length > 256 * 1024 && quality > 55) {
        quality -= 8;
        buf = await page.screenshot({ type: 'jpeg', quality });
      }
      await writeFile(out, buf);
      console.log(shot.name + '.jpg  ' + buf.length + ' bytes  quality=' + quality + '  consoleErrors=' + errors.length);
      if (errors.length) for (const e of errors) console.log('  ERROR: ' + e);
      await page.close();
    }
    await browser.close();
  } finally {
    chrome.kill();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
