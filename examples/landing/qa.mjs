import assert from 'node:assert/strict';

async function reachPrimaryWithKeyboard(page) {
  const primary = page.locator('#primary-cta');
  const focusableCount = await page.locator('a[href], button, input, [tabindex]:not([tabindex="-1"])').count();
  for (let step = 0; step < focusableCount; step += 1) {
    await page.keyboard.press('Tab');
    if (await primary.evaluate(node => node === document.activeElement)) return;
  }
  throw new Error('Primary action was not reachable with Tab');
}

export async function checkLanding(page, capture) {
  await reachPrimaryWithKeyboard(page);
  const outline = await page.locator('#primary-cta').evaluate(node => getComputedStyle(node).outlineStyle);
  assert.notEqual(outline, 'none', 'Keyboard focus must be visible');
  await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, '#contact', 'Primary action must reach the contact form');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'contact-title',
    'Focus must land on the contact section');

  const email = page.getByLabel('Email', { exact: true });
  const button = page.locator('.contact-form').getByRole('button');
  await email.fill('incorrect-email');
  await button.click();
  const error = page.locator('#email-error');
  assert.match(await error.textContent(), /Укажите email/);
  assert.equal(await email.getAttribute('aria-invalid'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'contact-email');
  await capture?.('mobile_error');

  await email.fill('pilot@example.invalid');
  await button.click();
  assert.equal(await page.getByRole('status').textContent(), 'Демо-заявка принята.');
  assert.equal(await error.textContent(), '');
  await capture?.('mobile_success');
}
