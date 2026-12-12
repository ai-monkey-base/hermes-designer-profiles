import assert from 'node:assert/strict';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';

export const reviewViewports = [
  ['desktop', 1440, 900],
  ['tablet', 834, 1112],
  ['mobile', 390, 844],
  ['narrow', 320, 740],
];

export async function auditReviewState(page, state) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false, `Horizontal overflow in ${state}`);
  const report = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const violations = report.violations.map(rule => rule.id);
  assert.deepEqual(violations, [], `Accessibility violations in ${state}`);
  return { horizontal_overflow: overflow, axe: { violations, incomplete: report.incomplete.map(rule => rule.id) } };
}

export async function captureReviewCoverage(browser, result, output) {
  const site = new URL(result.preview_url);
  const coverage = {};
  for (const [name, width, height] of reviewViewports) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [];
    try {
      await context.route('**/*', route => {
        const request = route.request();
        if (new URL(request.url()).origin === site.origin && ['GET', 'HEAD'].includes(request.method())) return route.continue();
        errors.push('Unexpected request during review coverage');
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      page.on('pageerror', error => errors.push(error.message));
      const response = await page.goto(site.href);
      assert.ok(response?.ok(), `Review opening unavailable on ${name}`);
      await page.evaluate(() => document.fonts.ready);
      const audit = await auditReviewState(page, `${name} opening`);
      const frame = `review-${name}-opening`;
      const file = join(output, `${frame}.png`);
      await page.screenshot({ path: file, animations: 'disabled' });
      assert.deepEqual(errors, [], `Browser errors on the ${name} opening`);
      result.screenshots[frame] = file;
      coverage[name] = { width, height, frame, ...audit };
    } finally {
      await context.close();
    }
  }
  return coverage;
}

export function verifyReviewCoverage(coverage, screenshots) {
  for (const [name, width, height] of reviewViewports) {
    const check = coverage?.[name];
    assert.ok(check && check.width === width && check.height === height, `Missing review viewport ${name}`);
    assert.equal(check.horizontal_overflow, false, `Missing passing layout on ${name}`);
    assert.deepEqual(check.axe?.violations, [], `Missing passing axe audit on ${name}`);
    assert.ok(check.frame === `review-${name}-opening` && Object.hasOwn(screenshots, check.frame),
      `Missing review opening frame on ${name}`);
  }
}
