import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { publishRecording } from '../../../../qa/motion-scenes.mjs';
import { readBuild, snapshotDigest, startPreview } from '../../../../qa/preview.mjs';

const [build, output] = process.argv.slice(2);
assert.ok(build && output, 'Pass the headline build and evidence directory');
await mkdir(output, { recursive: true });
const bytes = await readBuild(build);
const preview = await startPreview(build, 0, bytes);
const result = { build_sha256: snapshotDigest(bytes), screenshots: {}, recordings: {}, cases: [] };
const browser = await chromium.launch();
try {
  for (const [width, height, touch] of [[1440, 900, false], [390, 844, true]]) {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      for (const variant of ['plain', 'split']) {
        const animate = variant === 'split' && reducedMotion === 'no-preference';
        const id = `${variant}-${width}-${reducedMotion}`;
        const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion,
          recordVideo: { dir: output } });
        const page = await context.newPage();
        const scripts = new Set();
        const errors = [];
        page.setDefaultTimeout(4500);
        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => {
          if (request.resourceType() === 'script') scripts.add(new URL(request.url()).pathname);
        });
        const video = page.video();
        const frame = async phase => {
          const key = `${id}-${phase}`;
          const path = join(output, `${key}.png`);
          await page.screenshot({ path });
          result.screenshots[key] = path;
          return key;
        };
        const input = touch ? 'tap' : 'Enter';
        const act = button => touch ? button.tap() : button.press('Enter');
        const actions = [];
        try {
          await page.goto(new URL(`?title=${variant}`, preview.url).href);
          const title = page.getByRole('heading', { name: 'Свет по пути', level: 1 });
          const cta = page.getByRole('link', { name: 'Найти ближайший маршрут' });
          await title.waitFor();
          const ctaBefore = await cta.boundingBox();
          assert.ok(ctaBefore.y + ctaBefore.height <= height);
          const start = await frame('before');
          await act(page.locator('#replay'));
          if (animate) {
            // The upstream effect moves aria-hidden fragments while the title retains its accessible name.
            await page.waitForFunction(() => document.querySelector('#hero').dataset.phase === 'accent' &&
              [...document.querySelectorAll('h1 [aria-hidden=true]')].some(fragment => Number(getComputedStyle(fragment).opacity) < 1));
            await title.waitFor();
            await frame('accent');
          }
          await page.locator('#hero[data-phase=after]').waitFor();
          await title.waitFor();
          const ctaAfter = await cta.boundingBox();
          assert.ok(Math.abs(ctaAfter.y - ctaBefore.y) < 2,
            `${id}: the CTA moved from ${ctaBefore.y} to ${ctaAfter.y}`);
          actions.push({ input, state: 'replay', before: start, after: await frame('after') });
          await act(page.locator('#reset'));
          await page.locator('#hero[data-phase=before]').waitFor();
          assert.equal(await title.locator('[aria-hidden=true]').count(), 0);
          assert.equal(await page.evaluate(() => document.activeElement.id), 'replay');
          actions.push({ input, state: 'reset', frame: await frame('reverse') });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          await act(cta);
          await page.waitForURL(url => url.hash === '#chapter-one');
          assert.equal(await page.evaluate(() => document.activeElement.id), 'chapter-one');
          actions.push({ input, state: 'anchor' });
          assert.equal([...scripts].some(path => /\/split-[^/]+\.js$/.test(path)), animate);
          assert.deepEqual(errors, []);
        } finally {
          await context.close();
        }
        result.cases.push({ width, height, reducedMotion, variant, scripts: [...scripts], animated: animate,
          recording: await publishRecording(video, result, output, `${id}-live`, actions) });
      }
    }
  }
  assert.equal(snapshotDigest(await readBuild(build)), result.build_sha256);
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
  await preview.close();
}
