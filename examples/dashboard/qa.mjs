import assert from 'node:assert/strict';

export async function checkDashboard(page, capture) {
  const count = page.getByRole('status');
  const metric = name => page.getByRole('article')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .locator('p');
  async function checkMetrics(active, review, area) {
    assert.equal(await metric('В активной работе').textContent(), String(active));
    assert.equal(await metric('На согласовании').textContent(), String(review));
    const formattedArea = new Intl.NumberFormat('ru-RU').format(area);
    assert.equal(await metric('Площадь портфеля').textContent(), `${formattedArea} м²`);
  }
  assert.equal(await count.textContent(), 'Показано 6 из 6');
  await checkMetrics(3, 1, 1379);

  const sort = page.getByRole('button', { name: 'Срок', exact: true });
  const firstDate = page.locator('tbody time').first();
  assert.equal(await firstDate.getAttribute('datetime'), '2026-11-07');
  await sort.click();
  assert.equal(await page.locator('th[aria-sort]').getAttribute('aria-sort'), 'descending');
  assert.equal(await firstDate.getAttribute('datetime'), '2026-12-22');

  await page.getByLabel('Срок', { exact: true }).selectOption('2026-12');
  assert.equal(await count.textContent(), 'Показано 3 из 6');
  assert.deepEqual(await page.locator('tbody time').evaluateAll(times => times.map(time => time.dateTime)),
    ['2026-12-22', '2026-12-16', '2026-12-11']);
  await checkMetrics(3, 1, 656);
  await page.getByLabel('Статус', { exact: true }).selectOption('design');
  assert.equal(await count.textContent(), 'Показано 2 из 6');
  await checkMetrics(2, 0, 560);
  assert.equal(await page.locator('tbody tr').count(), 2);

  await sort.focus();
  await page.keyboard.press('Tab');
  const opener = page.getByRole('button', { name: /Садовый корпус/ });
  assert.ok(await opener.evaluate(element => element === document.activeElement));
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog', { name: 'Садовый корпус' });
  await drawer.waitFor();
  assert.match(await drawer.textContent(), /320 м²/);
  await capture?.('mobile_drawer');
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });
  assert.ok(await opener.evaluate(element => element === document.activeElement));

  await page.getByLabel('Срок', { exact: true }).selectOption('2026-11');
  await page.getByRole('heading', { name: 'Проекты не найдены' }).waitFor();
  await checkMetrics(0, 0, 0);
  await capture?.('mobile_empty');
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  assert.equal(await count.textContent(), 'Показано 6 из 6');
  await checkMetrics(3, 1, 1379);

  await page.goto(new URL('?state=error', page.url()).href);
  assert.equal(await page.getByRole('alert').textContent(), 'Не удалось загрузить проекты');
  await capture?.('mobile_error');
  await page.getByRole('button', { name: 'Повторить' }).click();
  assert.equal(await count.textContent(), 'Показано 6 из 6');
  await checkMetrics(3, 1, 1379);
  assert.ok(await page.locator('h1').evaluate(element => element === document.activeElement));
}
