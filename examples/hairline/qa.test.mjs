import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { launch, playwright } from '../../profiles/visual-designer/skills/hairline-create/look.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const examples = fileURLToPath(new URL('.', import.meta.url));
const skill = join(root, 'profiles', 'visual-designer', 'skills', 'hairline-create');
const run = promisify(execFile);

test('Hairline Adopt rebuilds the two parts of the supplied SVG and behaves offline', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'studio-hairline-adopt-'));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve(root, process.env.PLAYWRIGHT_BROWSERS_PATH || '.studio/browsers');
  const env = { ...process.env, HAIRLINE_LOOK_CACHE: root };
  await run(process.execPath, [join(skill, 'read.mjs'), join(examples, 'studio-mark.svg')], { cwd, env });
  const reading = await readFile(join(cwd, 'hairline-studio-mark-source.txt'), 'utf8');
  assert.match(reading, /#1\s+rect\b/);
  assert.match(reading, /#2\s+circle\b/);
  const sourcePng = await readFile(join(cwd, 'hairline-studio-mark-source.png'));
  assert.equal(sourcePng.subarray(1, 4).toString(), 'PNG');

  await run(process.execPath, [join(skill, 'build.mjs'), join(examples, 'adopted-tile.js')], { cwd, env });
  const html = join(cwd, 'hairline-adopted-tile.html');
  await run(process.execPath, [join(skill, 'validate.mjs'), html], { cwd, env });

  let launchOptions;
  await launch({ chromium: { launch: async options => { launchOptions = options; } } });
  assert.deepEqual(launchOptions, { headless: true });

  const browser = await launch(playwright(root));
  try {
    for (const [width, reducedMotion] of [[900, 'no-preference'], [320, 'reduce']]) {
      const page = await browser.newPage({ viewport: { width, height: 600 }, reducedMotion, offline: true });
      const external = [];
      const errors = [];
      page.on('request', request => { if (/^https?:/i.test(request.url())) external.push(request.url()); });
      page.on('pageerror', error => errors.push(error.message));
      const url = pathToFileURL(html).href;
      await page.goto(reducedMotion === 'reduce' ? `${url}?play=1` : url);
      const stage = page.getByRole('img', { name: /rounded tile.*offset circular badge/i });
      await stage.waitFor();
      const base = stage.locator('[data-part="tile"] .sil');
      const badge = stage.locator('[data-part="badge"] .sil');
      assert.equal(await base.count(), 1);
      assert.equal(await badge.count(), 1);
      assert.equal(await page.locator('#read').textContent(), 'rest');
      const rest = await badge.getAttribute('d');
      assert.ok(rest);
      const slider = page.getByRole('slider', { name: 'intensity' });
      const intensity = Number(await slider.inputValue());
      await slider.press('ArrowRight');
      assert.ok(Number(await slider.inputValue()) > intensity);
      if (reducedMotion === 'reduce') {
        assert.ok(await page.evaluate(() => HL.reducedMotion()));
        assert.equal(await page.locator('#read').textContent(), 'rest');
        assert.equal(await badge.getAttribute('d'), rest);
      } else {
        const bounds = await badge.boundingBox();
        await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        await page.waitForFunction(initial => document.querySelector('[data-part="badge"] .sil').getAttribute('d') !== initial, rest);
        assert.equal(await page.locator('#read').textContent(), 'badge raised');
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(external, []);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
