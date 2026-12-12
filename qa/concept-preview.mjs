import assert from 'node:assert/strict';
import { join } from 'node:path';
import { inspectConceptFrame } from './concept-spec.mjs';

export async function inspectConceptPreviews(browser, result, output, viewports, frames) {
  const reference = [];
  for (const [viewport, width, height] of viewports) {
    const check = { viewport, width, height, status: 'FAIL', concepts: {} };
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [];
    try {
      const origin = new URL(result.preview_url).origin;
      await context.route('**/*', route => {
        const request = route.request();
        if (new URL(request.url()).origin === origin && ['GET', 'HEAD'].includes(request.method())) return route.continue();
        errors.push('External or non-read request');
        return route.abort();
      });
      if (frames) await context.tracing.start({ screenshots: true, snapshots: true });
      for (const variant of ['a', 'b']) {
        // A separate page per frame keeps navigations and teardown outside its capture.
        const page = await context.newPage();
        page.setDefaultTimeout(4000);
        const url = new URL(`${variant}.html`, result.preview_url).href;
        const fonts = [];
        page.on('pageerror', error => errors.push(error.message));
        if (frames) {
          (check.font_requests ??= {})[variant] = fonts;
          page.on('response', response => {
            if (response.request().resourceType() === 'font') {
              fonts.push({ url: response.url(), status: response.status() });
              if (response.status() >= 400) errors.push(`Font HTTP ${response.status()}: ${response.url()}`);
            }
          });
          page.on('requestfailed', request => {
            if (request.resourceType() === 'font') {
              const error = request.failure()?.errorText;
              fonts.push({ url: request.url(), error });
              errors.push(`Font request failed: ${request.url()} ${error}`);
            }
          });
          page.on('framenavigated', frame => {
            if (frame === page.mainFrame() && frame.url() !== url) errors.push(`Unexpected navigation: ${frame.url()}`);
          });
        }
        const response = await page.goto(url);
        assert.ok(response?.ok(), `Missing ${variant}.html`);
        await page.evaluate(() => document.fonts.ready);
        const content = [];
        for (const selector of ['h1', '[data-primary-action]']) {
          const element = page.locator(selector);
          await element.waitFor({ state: 'visible' });
          const box = await element.boundingBox();
          assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1,
            `${variant}: ${selector} must fit inside the first frame`);
          content.push((await element.innerText()).replace(/\s+/g, ' ').trim());
        }
        assert.ok(content.every(Boolean), `${variant}: headline and CTA require text`);
        if (!reference.length) reference.push(...content);
        assert.deepEqual(content, reference, 'Use the same headline and CTA in both variants and viewports');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${variant}: horizontal overflow`);
        const evidence = frames && await inspectConceptFrame(page, frames[`${variant}-${viewport}`]);
        assert.deepEqual(errors, [], 'Browser errors during concept capture');
        const key = `concept-${variant}-${viewport}`;
        const image = join(output, `${key}.png`);
        await page.screenshot({ path: image, animations: 'disabled' });
        result.screenshots[key] = image;
        check.concepts[variant] = { frame: key, headline: content[0], action: content[1], ...evidence };
        assert.deepEqual(errors, [], 'Browser errors during concept capture');
        await page.close();
      }
      assert.deepEqual(errors, [], 'Browser errors during concept capture');
      check.status = 'PASS';
    } catch (error) {
      check.error = error.message;
    } finally {
      try {
        if (frames) {
          const path = check.status === 'FAIL' && join(output, `concept-${viewport}-trace.zip`);
          await context.tracing.stop(path ? { path } : undefined);
          if (path) check.trace = path;
        }
      } finally {
        await context.close();
      }
      result.checks.push(check);
    }
  }
}
