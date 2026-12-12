import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { readBuild, snapshotDigest, startPreview } from '../../qa/preview.mjs';

const output = process.argv[2];
assert.ok(output, 'Pass an evidence directory');
await mkdir(output, { recursive: true });
const site = fileURLToPath(new URL('./site/', import.meta.url));
const snapshot = await readBuild(site);
const preview = await startPreview(site, 0, snapshot);
const browser = await chromium.launch();
const checks = [];
try {
  for (const [width, height, touch] of [[1440, 900, false], [390, 844, true], [320, 740, true]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' });
    const external = [];
    try {
      await context.route('**/*', route => {
        const request = route.request();
        if (new URL(request.url()).origin === preview.url && request.method() === 'GET') return route.continue();
        external.push(request.url());
        return route.abort();
      });
      for (const scenario of ['available', 'conflict']) {
        const page = await context.newPage();
        const button = name => page.getByRole('button', { name, exact: true });
        const click = target => touch ? target.tap() : target.press('Enter');
        const pick = target => touch ? target.tap() : target.press('Space');
        const screenshot = state => page.screenshot({ path: join(output, `${width}-${scenario}-${state}.png`) });
        const layout = async () => {
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
          assert.deepEqual(a11y.violations.map(violation => violation.id), []);
        };
        try {
          await page.goto(new URL(`?scenario=${scenario}`, preview.url).href);
          const day = page.getByLabel('День', { exact: true });
          const original = page.getByRole('radio', { name: /^10:30/ });
          await day.selectOption('18');
          await pick(original);
          assert.equal(await original.isChecked(), true);
          await click(button('Проверить бронь'));
          assert.equal(await page.locator('#review-time').innerText(), '10:30');
          assert.equal(await page.locator('#review-day').innerText(), 'Пятница, 18 декабря');
          assert.equal(await page.locator('#done').isVisible(), false);
          await layout();
          await screenshot('review');
          await click(button('Изменить время'));
          assert.equal(await day.inputValue(), '18');
          assert.equal(await original.isChecked(), true);
          assert.equal(await original.evaluate(element => element === document.activeElement), true);
          await click(button('Проверить бронь'));
          await click(button('Подтвердить бронь'));
          if (scenario === 'conflict') {
            const notice = page.locator('#notice');
            assert.match(await notice.innerText(), /10:30 уже занято/);
            assert.equal(await notice.evaluate(element => element === document.activeElement), true);
            assert.equal(await day.inputValue(), '18');
            assert.equal(await original.isDisabled(), true);
            assert.equal(await original.isChecked(), false);
            assert.equal(await page.locator('#done').isVisible(), false);
            await layout();
            await screenshot('conflict');
            await pick(page.getByRole('radio', { name: '12:00' }));
            await click(button('Проверить бронь'));
            assert.equal(await page.locator('#review-time').innerText(), '12:00');
            assert.equal(await page.locator('#review-day').innerText(), 'Пятница, 18 декабря');
            assert.match(await page.locator('#review dl').innerText(), /45 минут[\s\S]*Учебная улица, 4/);
            await click(button('Подтвердить бронь'));
          }
          const time = scenario === 'conflict' ? '12:00' : '10:30';
          assert.equal(await page.locator('#receipt').innerText(), `Пятница, 18 декабря, ${time} МСК.`);
          assert.equal(await page.evaluate(() => document.activeElement.id), 'done-title');
          await layout();
          await screenshot('done');
          checks.push({ width, height, scenario, input: touch ? 'tap' : 'keyboard', time, status: 'PASS' });
        } finally {
          await page.close();
        }
      }
      assert.deepEqual(external, [], 'Demo requests must stay read-only and local');
    } finally {
      await context.close();
    }
  }
  assert.equal(snapshotDigest(await readBuild(site)), snapshotDigest(snapshot));
  console.log(JSON.stringify({ build_sha256: snapshotDigest(snapshot), checks }, null, 2));
} finally {
  await browser.close();
  await preview.close();
}
