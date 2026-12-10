import assert from 'node:assert/strict';
import { measureMotion } from '../../qa/reduced-motion.mjs';

export async function checkDashboard(page, capture, { name, audit }) {
  const count = page.getByRole('status');
  const metric = name => page.getByRole('article')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .locator('p');
  async function checkPortfolio(visible, active, review, area) {
    const observed = {
      count: await count.textContent(),
      active: await metric('В активной работе').textContent(),
      review: await metric('На согласовании').textContent(),
      area: await metric('Площадь портфеля').textContent(),
    };
    const formattedArea = new Intl.NumberFormat('ru-RU').format(area);
    assert.deepEqual(observed, {
      count: `Показано ${visible} из 6`, active: String(active), review: String(review), area: `${formattedArea} м²`,
    });
    return observed;
  }
  const initial = await checkPortfolio(6, 3, 1, 1379);
  const firstFrame = await page.evaluate(() => Object.fromEntries(
    Object.entries({ kpis: '.metrics', registry_title: '#projects-title', table_header: 'thead' }).map(([key, selector]) => {
      const { left, top, right, bottom } = document.querySelector(selector).getBoundingClientRect();
      return [key, { left, top, right, bottom,
        in_viewport: left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight }];
    })
  ));
  assert.ok(Object.values(firstFrame).every(element => element.in_viewport),
    `The first screen must show the KPIs, registry title and table header: ${JSON.stringify(firstFrame)}`);

  const sort = page.getByRole('button', { name: 'Срок', exact: true });
  const firstDate = page.locator('tbody time').first();
  const firstBefore = await firstDate.getAttribute('datetime');
  assert.equal(firstBefore, '2026-11-07');
  await sort.click();
  const sorting = {
    direction: await page.locator('th[aria-sort]').getAttribute('aria-sort'),
    first_before: firstBefore,
    first_after: await firstDate.getAttribute('datetime'),
  };
  assert.equal(sorting.direction, 'descending');
  assert.equal(sorting.first_after, '2026-12-22');

  const period = page.getByLabel('Срок', { exact: true });
  const status = page.getByLabel('Статус', { exact: true });
  await period.selectOption('2026-12');
  const dates = await page.locator('tbody time').evaluateAll(times => times.map(time => time.dateTime));
  assert.deepEqual(dates, ['2026-12-22', '2026-12-16', '2026-12-11']);
  const periodFilter = { period: await period.inputValue(), dates, ...await checkPortfolio(3, 3, 1, 656) };
  await status.selectOption('design');
  const rows = await page.locator('tbody tr').count();
  assert.equal(rows, 2);
  const statusFilter = { status: await status.inputValue(), rows, ...await checkPortfolio(2, 2, 0, 560) };

  await sort.focus();
  await page.keyboard.press('Tab');
  const opener = page.getByRole('button', { name: /Садовый корпус/ });
  const tabReached = await opener.evaluate(element => element === document.activeElement);
  assert.ok(tabReached);
  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog', { name: 'Садовый корпус' });
  await drawer.waitFor();
  const drawerTitle = await drawer.getByRole('heading', { name: 'Садовый корпус' }).textContent();
  assert.match(await drawer.textContent(), /320 м²/);
  const drawerMotion = await measureMotion(drawer);
  assert.equal(drawerMotion.active_animations, 0,
    'The open drawer must suppress motion under the reduced-motion preference');
  await capture?.(`${name}_drawer`);
  await audit('drawer_open');
  const drawerElement = await drawer.elementHandle();
  let drawerCloseMotion;
  try {
    await page.keyboard.press('Escape');
    drawerCloseMotion = await measureMotion(drawerElement);
  } finally {
    await drawerElement.dispose();
  }
  assert.equal(drawerCloseMotion.active_animations, 0,
    'Closing the drawer must suppress motion under the reduced-motion preference');
  await drawer.waitFor({ state: 'hidden' });
  const focusReturned = await opener.evaluate(element => element === document.activeElement);
  assert.ok(focusReturned);

  await period.selectOption('2026-11');
  const emptyTitle = page.getByRole('heading', { name: 'Проекты не найдены' });
  await emptyTitle.waitFor();
  const empty = { heading: await emptyTitle.textContent(), ...await checkPortfolio(0, 0, 0, 0) };
  if (name === 'mobile') await capture?.('mobile_empty');
  await audit('empty');
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  const reset = { period: await period.inputValue(), status: await status.inputValue(), ...await checkPortfolio(6, 3, 1, 1379) };
  assert.equal(reset.period, 'all');
  assert.equal(reset.status, 'all');

  await page.goto(new URL('?state=error', page.url()).href);
  const loadError = await page.getByRole('alert').textContent();
  assert.equal(loadError, 'Не удалось загрузить проекты');
  if (name === 'mobile') await capture?.('mobile_error');
  await audit('load_error');
  await page.getByRole('button', { name: 'Повторить' }).click();
  const recovered = { ...await checkPortfolio(6, 3, 1, 1379),
    focused_element: await page.evaluate(() => document.activeElement?.localName) };
  assert.equal(recovered.focused_element, 'h1');
  return {
    initial,
    first_frame: firstFrame,
    sorting,
    period_filter: periodFilter,
    status_filter: statusFilter,
    empty,
    reset,
    load_error: loadError,
    recovered,
    keyboard: { tab_reached_opener: tabReached, enter_opened: drawerTitle,
      escape_closed_dialog: true, focus_returned_to_opener: focusReturned },
    motion: { drawer: drawerMotion, drawer_close: drawerCloseMotion, drawer_keyboard_verified: true },
  };
}
