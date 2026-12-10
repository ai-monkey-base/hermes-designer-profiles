import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readMotionSpec } from '../../../qa/motion-scenes.mjs';
import { readBuild, startPreview } from '../../../qa/preview.mjs';

const build = process.argv[2];
const evidence = process.argv[3];
assert.ok(build, 'Pass the Vite build directory');
if (evidence) await mkdir(evidence, { recursive: true });
const scenes = await readMotionSpec(fileURLToPath(new URL('./motion-scenes.json', import.meta.url)));
const preview = await startPreview(build, 0, await readBuild(build));
const browser = await chromium.launch();
const errors = [];
const readPin = page => page.locator('#rail').evaluate(rail => ({
  engine: rail.closest('#atlas').dataset.engine ?? 'native',
  spacers: rail.closest('#atlas').querySelectorAll(':scope > .pin-spacer').length,
  position: getComputedStyle(rail).position,
}));

async function ready(page, engine) {
  await page.waitForFunction(mode => document.querySelectorAll('#atlas > .pin-spacer').length === (mode === 'gsap' ? 1 : 0), engine);
}

try {
  for (const [width, height] of [[1440, 900], [390, 844], [320, 740]]) {
    const mobile = width < 600;
    for (const engine of ['native', 'gsap']) {
      const scene = scenes.find(item => item.id === `chapters-${engine}`);
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, reducedMotion: 'no-preference' });
      page.setDefaultTimeout(5000);
      page.on('pageerror', error => errors.push(error.message));
      const requested = new Set();
      page.on('request', request => requested.add(new URL(request.url()).pathname));
      await page.goto(new URL(scene.path, preview.url).href);
      await ready(page, engine);
      const engineChunks = [...requested].filter(url => /\/(?:gsap|ScrollTrigger)-[^/]+\.js$/.test(url));
      assert.equal(engineChunks.length, engine === 'gsap' ? 2 : 0, 'Only the opt-in variant should load the GSAP chunks');
      const cta = page.getByRole('link', { name: 'Найти ближайший маршрут' });
      const box = await cta.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height, 'The same primary action must fit the first view');
      await page.mouse.move(width * 0.75, height / 2);
      await page.mouse.wheel(0, scene.action.dy);
      await page.waitForFunction(() => document.querySelector('#rail').dataset.chapter === 'two');
      const active = await readPin(page);
      assert.equal(active.engine, engine);
      assert.equal(active.spacers, engine === 'gsap' ? 1 : 0);
      assert.equal(active.position, engine === 'gsap' ? 'fixed' : 'sticky');
      assert.ok(await page.locator('#chapter-two h2').evaluate(title => {
        const bounds = title.getBoundingClientRect();
        return bounds.top >= document.querySelector('#rail').getBoundingClientRect().bottom && bounds.bottom <= innerHeight;
      }), 'The middle evidence frame must show the chapter title below the rail');
      await page.keyboard.press('Home');
      await page.waitForFunction(() => scrollY === 0);
      await cta.press('Enter');
      await page.waitForFunction(() => location.hash === '#chapter-one' && document.activeElement?.id === 'chapter-one');
      assert.ok(await page.locator('#chapter-one h2').evaluate(title => title.getBoundingClientRect().top >= document.querySelector('#rail').getBoundingClientRect().bottom),
        'Chapter title must be visible below the rail at the keyboard destination');
      if (mobile) {
        const cdp = await page.context().newCDPSession(page);
        try {
          const x = Math.round(width * 0.75);
          const start = height - 90;
          const point = y => ({ x, y });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(start)] });
          for (const distance of [30, 65, 110, 150, 195, 240, 280, 320, 360]) {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(start - distance)] });
          }
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } finally {
          await cdp.detach();
        }
      } else {
        await page.mouse.move(width * 0.75, height / 2);
        await page.mouse.wheel(0, 580);
      }
      await page.waitForFunction(() => Number(document.querySelector('#rail').dataset.progress) > 0.27);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await ready(page, 'native');
      await page.waitForFunction(() => document.querySelector('#rail').dataset.phase === 'static');
      const reduced = await readPin(page);
      assert.deepEqual(reduced, { engine: 'native', spacers: 0, position: 'static' });
      assert.equal(await page.locator('.rail-point').evaluate(element => element.style.transform), '');
      assert.equal(await page.getByRole('heading', { level: 2 }).count(), 3);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await ready(page, engine);
      await page.waitForFunction(() => document.querySelector('#rail').dataset.phase !== 'static');
      const remount = await readPin(page);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.close();
      console.log(JSON.stringify({ width, height, input: mobile ? 'touch swipe' : 'wheel', active, reduced, remount }));
    }
  }
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const fallback = await browser.newPage({ viewport: { width, height }, javaScriptEnabled: false, reducedMotion: 'no-preference' });
    await fallback.goto(new URL('?engine=gsap', preview.url).href);
    assert.equal(await fallback.getByRole('heading', { level: 2 }).count(), 3);
    const rail = await readPin(fallback);
    assert.deepEqual(rail, { engine: 'native', spacers: 0, position: 'static' });
    const hidden = await fallback.locator('.rail-fill, .rail-point').evaluateAll(layers => layers.every(layer => getComputedStyle(layer).display === 'none'));
    assert.ok(hidden, 'The static fallback must hide both motion layers without JS');
    if (evidence) await fallback.screenshot({ path: join(evidence, `no-js-${width}-first.png`) });
    await fallback.getByRole('link', { name: 'Найти ближайший маршрут' }).press('Enter');
    assert.ok(fallback.url().endsWith('#chapter-one'));
    await fallback.locator('#chapter-two h2').scrollIntoViewIfNeeded();
    if (evidence) await fallback.screenshot({ path: join(evidence, `no-js-${width}-chapter-two.png`) });
    await fallback.close();
    console.log(JSON.stringify({ width, height, javascript: false, rail, hiddenMotionLayers: hidden, keyboardCta: true }));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await preview.close();
}
