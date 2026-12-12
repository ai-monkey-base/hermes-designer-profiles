import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { buildDigest, readBuild, snapshotDigest, startPreview } from '../../../qa/preview.mjs';
import { readMotionSpec } from '../../../qa/motion-scenes.mjs';
import { swipeTouch } from '../../../qa/touch-input.mjs';

const [build, evidenceDir, motionSpec] = process.argv.slice(2);
assert.ok(build, 'Pass the Vite build directory');
assert.equal(Boolean(evidenceDir), Boolean(motionSpec), 'Pass both an evidence directory and a motion spec for the layout retest');
const scenes = motionSpec ? await readMotionSpec(motionSpec) : [];
const snapshot = await readBuild(build);
const build_sha256 = snapshotDigest(snapshot);
const preview = await startPreview(build, 0, snapshot);
const browser = await chromium.launch();
const caption = page => page.locator('h1, [data-primary-action], .pilot-chapters h2').allTextContents();
const state = page => page.locator('#atlas').evaluate(atlas => ({
  scrollDriver: atlas.dataset.scrollDriver ?? 'native',
  timeline: atlas.dataset.engine ?? 'native',
  spacers: atlas.querySelectorAll(':scope > .pin-spacer').length,
  y: scrollY,
}));
const errors = [];
const reports = [];
const chapterClearance = [];
const openingFrames = [];
const variants = [
  { engine: 'native', driver: 'native' },
  { engine: 'gsap', driver: 'native' },
  { engine: 'gsap', driver: 'lenis' },
];

async function waitMotion(page, driver, timeline) {
  await page.waitForFunction(({ driver, timeline }) => {
    const atlas = document.querySelector('#atlas');
    const activeScroll = atlas.dataset.scrollDriver ?? 'native';
    const activeTimeline = atlas.dataset.engine ?? 'native';
    return atlas.hasAttribute('data-runtime-ready') && activeScroll === driver && activeTimeline === timeline &&
      atlas.querySelectorAll(':scope > .pin-spacer').length === (timeline === 'gsap' ? 1 : 0);
  }, { driver, timeline });
}

function settledPosition(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    let previous = scrollY;
    let steady = 0;
    let remaining = 240;
    const sample = () => {
      steady = scrollY === previous ? steady + 1 : 0;
      previous = scrollY;
      if (steady >= 8) resolve(scrollY);
      else if (--remaining === 0) reject(new Error('Scroll did not settle'));
      else requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }));
}

function chapterBounds(page) {
  return page.evaluate(() => {
    const bounds = selector => {
      const { top, right, bottom, left } = document.querySelector(selector).getBoundingClientRect();
      return { top, right, bottom, left };
    };
    return {
      chapter: document.querySelector('#rail').dataset.chapter,
      rail: bounds('#rail'),
      title: bounds('#chapter-two h2'),
      duration: bounds('#chapter-two .eyebrow'),
      viewport: { width: innerWidth, height: innerHeight },
      y: scrollY,
    };
  });
}

try {
  if (evidenceDir) {
    await mkdir(evidenceDir, { recursive: true });
    for (const [width, height, hasTouch] of [[1440, 900, false], [390, 844, true]]) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch, reducedMotion: 'no-preference' });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(preview.url);
      await page.evaluate(() => document.fonts.ready);
      await waitMotion(page, 'native', 'native');
      assert.deepEqual(await page.evaluate(() => [location.hash, scrollY]), ['', 0],
        'The first frame must precede the anchor jump');
      const cta = page.getByRole('link', { name: 'Найти ближайший маршрут' });
      const box = await cta.boundingBox();
      assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height,
        'The CTA must be completely in the opening viewport');
      const viewport = hasTouch ? 'mobile' : 'desktop';
      const png = `${viewport}-start-cta.png`;
      const bytes = await page.screenshot({ path: join(evidenceDir, png) });
      openingFrames.push({ viewport, width, height, cta: box, png, sha256: createHash('sha256').update(bytes).digest('hex') });
      for (const scene of scenes) {
        await page.goto(new URL(scene.path, preview.url).href);
        const params = new URL(scene.path, preview.url).searchParams;
        const driver = !hasTouch && params.get('scroll') === 'lenis' ? 'lenis' : 'native';
        const engine = params.get('engine');
        await waitMotion(page, driver, engine);
        await settledPosition(page);
        assert.equal((await chapterBounds(page)).chapter, 'one');
        const input = async ({ action, mobileAction }) => {
          const gesture = hasTouch ? mobileAction : action;
          if (hasTouch) await swipeTouch(page, gesture);
          else {
            await page.mouse.move(width / 2, height / 2);
            await page.mouse.wheel(0, gesture.dy);
          }
          return gesture;
        };
        const forward = await input(scene);
        await page.waitForFunction(() => document.querySelector('#rail').dataset.chapter === 'two');
        await settledPosition(page);
        const measured = await chapterBounds(page);
        assert.equal(measured.chapter, 'two');
        for (const key of ['title', 'duration']) {
          const box = measured[key];
          assert.ok(box.top >= measured.rail.bottom + 8 && box.bottom <= height && box.left >= 0 && box.right <= width,
            `${scene.id} ${width}×${height}: ${key} is not entirely in the viewport below the rail: ${JSON.stringify(measured)}`);
        }
        const png = `${scene.id}-${hasTouch ? 'mobile' : 'desktop'}-settled-after.png`;
        await page.screenshot({ path: join(evidenceDir, png) });
        const reverse = await input(scene.followUp[0]);
        await page.waitForFunction(() => document.querySelector('#rail').dataset.chapter === 'one');
        await settledPosition(page);
        const reversed = await chapterBounds(page);
        assert.equal(reversed.chapter, 'one');
        chapterClearance.push({ id: scene.id, engine, driver, input: forward.type, png, ...measured,
          forward, reversal: { action: reverse, chapter: reversed.chapter, scrollY: reversed.y } });
      }
      await context.close();
    }
  }
  let content;
  for (const { driver, engine } of variants) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error.message));
    const scripts = new Set();
    page.on('request', request => {
      if (request.resourceType() === 'script') scripts.add(new URL(request.url()).pathname);
    });
    await page.goto(new URL(`?engine=${engine}&scroll=${driver}`, preview.url).href);
    await waitMotion(page, driver, engine);
    const libraryChunks = [...scripts].filter(path => /\/(?:gsap|ScrollTrigger|smooth-scroll)-/.test(path));
    assert.equal(libraryChunks.some(path => /\/(?:gsap|ScrollTrigger)-/.test(path)), engine === 'gsap',
      'GSAP must only be requested by GSAP branches');
    assert.equal(libraryChunks.some(path => /\/smooth-scroll-/.test(path)), driver === 'lenis',
      'Lenis must only be requested by the Lenis branch');
    content ??= await caption(page);
    assert.deepEqual(await caption(page), content, 'Both versions must use the same headline, CTA and chapter titles');

    const notes = page.locator('#route-notes');
    await notes.locator('summary').click();
    const list = notes.getByRole('list', { name: 'Список остановок' });
    await list.scrollIntoViewIfNeeded();
    const beforeNested = (await state(page)).y;
    await list.hover();
    await page.mouse.wheel(0, 76);
    await page.waitForFunction(() => document.querySelector('.route-notes-list').scrollTop > 30);
    assert.equal((await state(page)).y, beforeNested, 'The nested list must scroll without moving the document');
    await notes.locator('summary').press('Enter');
    await page.locator('[data-primary-action]').press('Enter');
    await page.waitForFunction(() => location.hash === '#chapter-one' && document.activeElement?.id === 'chapter-one');
    await settledPosition(page);
    const navigation = await page.evaluate(() => ({ hash: location.hash, activeElement: document.activeElement?.id }));
    assert.deepEqual(navigation, { hash: '#chapter-one', activeElement: 'chapter-one' });
    const anchor = { ...await state(page), input: 'Enter', ...navigation };
    await page.keyboard.press('PageDown');
    await page.waitForFunction(y => scrollY > y + 100, anchor.y).catch(async error => {
      throw new Error(`${driver}: PageDown after anchor ${anchor.y}, got ${(await state(page)).y}`, { cause: error });
    });
    const pageDown = await settledPosition(page);

    const other = await context.newPage();
    await other.goto(preview.url);
    await other.bringToFront();
    const cdp = await context.newCDPSession(page);
    try {
      await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
      await cdp.send('Page.setWebLifecycleState', { state: 'active' });
      await page.bringToFront();
      await other.close();
    } finally {
      await cdp.detach();
    }
    await waitMotion(page, driver, engine);
    assert.equal(await page.evaluate(() => location.hash), '#chapter-one');
    await page.mouse.move(1100, 400);
    const beforeReverse = await settledPosition(page);
    await page.mouse.wheel(0, -250);
    await page.waitForFunction(y => scrollY < y - 70, beforeReverse).catch(async error => {
      throw new Error(`${driver}: reverse wheel after activation from ${beforeReverse}, got ${(await state(page)).y}`, { cause: error });
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await waitMotion(page, 'native', 'native');
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('lenis')), false);
    const reduced = await state(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await waitMotion(page, driver, engine);
    const remount = await state(page);
    reports.push({ engine, driver, library_chunks: libraryChunks, anchor, pageDown, beforeReverse,
      resumed_after_frozen_page: true, nested_document_unchanged: true, reduced, remount });
    await context.close();
  }
  const standalone = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  standalone.on('pageerror', error => errors.push(error.message));
  const loaded = [];
  standalone.on('request', request => loaded.push(new URL(request.url()).pathname));
  await standalone.goto(new URL('?scroll=lenis', preview.url).href);
  await waitMotion(standalone, 'lenis', 'native');
  await standalone.mouse.move(1200, 500);
  await standalone.mouse.wheel(0, 270);
  await standalone.waitForFunction(() => scrollY > 200);
  assert.ok(!loaded.some(path => /\/(?:gsap|ScrollTrigger)-[^/]+\.js$/.test(path)), 'Standalone Lenis must not load GSAP');
  await standalone.emulateMedia({ reducedMotion: 'reduce' });
  await waitMotion(standalone, 'native', 'native');
  reports.push({ driver: 'lenis-standalone', ticker: 'autoRaf', loadedGsap: false, reduced: await state(standalone) });
  await standalone.close();
  assert.deepEqual(errors, []);
  assert.equal(await buildDigest(build), build_sha256);
  console.log(JSON.stringify({ build_path: build, build_sha256, same_content: true, reports,
    opening_frames: openingFrames, chapter_clearance: chapterClearance }, null, 2));
} finally {
  await browser.close();
  await preview.close();
}
